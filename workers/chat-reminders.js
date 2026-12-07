import { isSupportedPushEndpoint } from '../functions/_lib/push-subscription.js'
import { sendWebPush } from './web-push.js'

const HORA_MS = 60 * 60 * 1000
const CLAIM_MS = 5 * 60 * 1000
const ETAPAS = { retoma: 1, promo: 2 }

async function leerEtapas(env) {
  const result = await env.DB.prepare(
    'SELECT id, delay_hours AS delayHours, title, body, url FROM assistant_push_reminder_stages ORDER BY id',
  ).all()
  return result.results.map((stage) => ({ ...stage, delayHours: Number(stage.delayHours) }))
}

async function claimReminder(env, conversationId, stageId, now) {
  const nowIso = new Date(now).toISOString()
  const lease = new Date(now + CLAIM_MS).toISOString()
  const result = await env.DB.prepare(`INSERT INTO assistant_push_stage_log
    (conversation_id, stage_id, claimed_until, sent_at)
    VALUES (?, ?, ?, NULL)
    ON CONFLICT(conversation_id, stage_id) DO UPDATE
      SET claimed_until = excluded.claimed_until
      WHERE assistant_push_stage_log.sent_at IS NULL
        AND (assistant_push_stage_log.claimed_until IS NULL OR assistant_push_stage_log.claimed_until < ?)`)
    .bind(conversationId, stageId, lease, nowIso).run()
  return result.meta.changes === 1
}

async function isStillDue(env, conversationId, stageId, delayHours, now) {
  const cutoff = new Date(now - delayHours * HORA_MS).toISOString()
  const conversation = await env.DB.prepare(`SELECT c.id, latest.created_at
    FROM assistant_conversations c
    JOIN assistant_messages latest ON latest.id = (
      SELECT m.id FROM assistant_messages m
      WHERE m.conversation_id = c.id
      ORDER BY m.created_at DESC, m.id DESC LIMIT 1
    )
    WHERE c.id = ? AND c.status = 'open' AND c.bot_enabled = 1
      AND c.requires_advisor = 0 AND latest.created_at <= ?`)
    .bind(conversationId, cutoff, stageId).first()
  if (!conversation) return false
  // Para la promo exigimos que el aviso de retoma ya se haya enviado
  // (el cliente aún no respondió después de él).
  if (stageId === ETAPAS.promo) {
    const previa = await env.DB.prepare(`SELECT 1 FROM assistant_push_stage_log
      WHERE conversation_id = ? AND stage_id = ? AND sent_at IS NOT NULL`)
      .bind(conversationId, ETAPAS.retoma).first()
    if (!previa) return false
  }
  return true
}

async function releaseReminder(env, conversationId, stageId) {
  await env.DB.prepare(`DELETE FROM assistant_push_stage_log
    WHERE conversation_id = ? AND stage_id = ? AND sent_at IS NULL`)
    .bind(conversationId, stageId).run()
}

async function completeReminder(env, conversationId, stageId, now) {
  await env.DB.prepare(`UPDATE assistant_push_stage_log
    SET sent_at = ?, claimed_until = NULL
    WHERE conversation_id = ? AND stage_id = ? AND sent_at IS NULL`)
    .bind(new Date(now).toISOString(), conversationId, stageId).run()
}

async function conversationsConSuscripcion(env) {
  const result = await env.DB.prepare(`SELECT DISTINCT conversation_id
    FROM assistant_push_subscriptions`)
    .all()
  return result.results.map((row) => row.conversation_id)
}

async function etapaPendiente(env, conversationId, stageId, nowIso) {
  const result = await env.DB.prepare(`SELECT 1 FROM assistant_push_stage_log
    WHERE conversation_id = ? AND stage_id = ?
      AND (sent_at IS NOT NULL OR claimed_until > ?)`)
    .bind(conversationId, stageId, nowIso).first()
  return !result
}

export async function processDueChatReminders(env, now = Date.now(), fetcher = fetch) {
  if (!env.DB) throw new Error('reminder_database_not_configured')
  const settings = await env.DB.prepare('SELECT enabled FROM assistant_reminder_settings WHERE id = 1').first()
  if (!settings?.enabled) return { sent: 0, skipped: 'disabled' }
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
    console.error('[chat-reminders] Web Push VAPID configuration is missing.')
    return { sent: 0, skipped: 'push_not_configured' }
  }

  const etapas = await leerEtapas(env)
  if (!etapas.length) return { sent: 0, skipped: 'no_stages' }

  const conversationIds = await conversationsConSuscripcion(env)
  let sent = 0
  let checked = 0
  const nowIso = new Date(now).toISOString()

  for (const conversationId of conversationIds) {
    const subscriptions = await env.DB.prepare(`SELECT id, endpoint, p256dh, auth
      FROM assistant_push_subscriptions WHERE conversation_id = ?`)
      .bind(conversationId).all()
    if (!subscriptions.results.length) continue

    for (const etapa of etapas) {
      if (!(await etapaPendiente(env, conversationId, etapa.id, nowIso))) continue
      if (!(await isStillDue(env, conversationId, etapa.id, etapa.delayHours, now))) continue
      // Solo una etapa por conversación y corrida: la promo espera al siguiente ciclo.
      if (checked > 0) continue
      if (!(await claimReminder(env, conversationId, etapa.id, now))) continue
      checked += 1

      let delivered = false
      let failed = false
      for (const subscription of subscriptions.results) {
        if (!isSupportedPushEndpoint(subscription.endpoint)) {
          await env.DB.prepare('DELETE FROM assistant_push_subscriptions WHERE id = ?').bind(subscription.id).run()
          continue
        }
        try {
          const result = await sendWebPush(subscription, {
            title: etapa.title,
            body: etapa.body,
            url: etapa.url,
          }, env, fetcher)
          if (result.expired) {
            await env.DB.prepare('DELETE FROM assistant_push_subscriptions WHERE id = ?').bind(subscription.id).run()
          } else {
            delivered = true
          }
        } catch (error) {
          failed = true
          console.error('[chat-reminders] No se pudo enviar la notificación.', conversationId, error.message)
        }
      }
      if (delivered && !failed) {
        await completeReminder(env, conversationId, etapa.id, now)
        sent += 1
      } else {
        await releaseReminder(env, conversationId, etapa.id)
      }
    }
  }
  return { sent, checked }
}

export default {
  async scheduled(controller, env) {
    const result = await processDueChatReminders(env, controller.scheduledTime)
    console.log(JSON.stringify({ event: 'assistant_chat_reminders', cron: controller.cron, ...result }))
  },
}

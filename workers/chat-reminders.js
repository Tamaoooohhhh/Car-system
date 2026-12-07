import { isSupportedPushEndpoint } from '../functions/_lib/push-subscription.js'
import { sendWebPush } from './web-push.js'

const DAY_MS = 24 * 60 * 60 * 1000
const CLAIM_MS = 5 * 60 * 1000

async function claimReminder(env, conversationId, messageId, now) {
  const nowIso = new Date(now).toISOString()
  const lease = new Date(now + CLAIM_MS).toISOString()
  const result = await env.DB.prepare(`INSERT INTO assistant_push_reminders
    (conversation_id, message_id, claimed_until, sent_at)
    VALUES (?, ?, ?, NULL)
    ON CONFLICT(conversation_id, message_id) DO UPDATE
      SET claimed_until = excluded.claimed_until
      WHERE assistant_push_reminders.sent_at IS NULL
        AND (assistant_push_reminders.claimed_until IS NULL OR assistant_push_reminders.claimed_until < ?)`)
    .bind(conversationId, messageId, lease, nowIso).run()
  return result.meta.changes === 1
}

async function isStillDue(env, conversationId, messageId, now) {
  const conversation = await env.DB.prepare(`SELECT c.id
    FROM assistant_conversations c
    JOIN assistant_messages m ON m.id = (
      SELECT latest.id FROM assistant_messages latest
      WHERE latest.conversation_id = c.id
      ORDER BY latest.created_at DESC, latest.id DESC LIMIT 1
    )
    WHERE c.id = ? AND m.id = ? AND c.status = 'open' AND c.bot_enabled = 1
      AND c.requires_advisor = 0 AND m.created_at <= ?`)
    .bind(conversationId, messageId, new Date(now - DAY_MS).toISOString()).first()
  return Boolean(conversation)
}

async function releaseReminder(env, conversationId, messageId) {
  await env.DB.prepare(`DELETE FROM assistant_push_reminders
    WHERE conversation_id = ? AND message_id = ? AND sent_at IS NULL`)
    .bind(conversationId, messageId).run()
}

async function completeReminder(env, conversationId, messageId, now) {
  await env.DB.prepare(`UPDATE assistant_push_reminders
    SET sent_at = ?, claimed_until = NULL
    WHERE conversation_id = ? AND message_id = ? AND sent_at IS NULL`)
    .bind(new Date(now).toISOString(), conversationId, messageId).run()
}

async function dueChats(env, now) {
  const cutoff = new Date(now - DAY_MS).toISOString()
  const nowIso = new Date(now).toISOString()
  const result = await env.DB.prepare(`SELECT c.id AS conversation_id, m.id AS message_id
    FROM assistant_conversations c
    JOIN assistant_messages m ON m.id = (
      SELECT latest.id FROM assistant_messages latest
      WHERE latest.conversation_id = c.id
      ORDER BY latest.created_at DESC, latest.id DESC LIMIT 1
    )
    WHERE c.status = 'open' AND c.bot_enabled = 1 AND c.requires_advisor = 0
      AND m.created_at <= ?
      AND EXISTS (SELECT 1 FROM assistant_push_subscriptions s WHERE s.conversation_id = c.id)
      AND NOT EXISTS (
        SELECT 1 FROM assistant_push_reminders r
        WHERE r.conversation_id = c.id AND r.message_id = m.id
          AND (r.sent_at IS NOT NULL OR r.claimed_until > ?)
      )
    ORDER BY m.created_at ASC LIMIT 100`)
    .bind(cutoff, nowIso).all()
  return result.results
}

export async function processDueChatReminders(env, now = Date.now(), fetcher = fetch) {
  if (!env.DB) throw new Error('reminder_database_not_configured')
  const settings = await env.DB.prepare('SELECT enabled FROM assistant_reminder_settings WHERE id = 1').first()
  if (!settings?.enabled) return { sent: 0, skipped: 'disabled' }
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
    console.error('[chat-reminders] Web Push VAPID configuration is missing.')
    return { sent: 0, skipped: 'push_not_configured' }
  }

  const due = await dueChats(env, now)
  let sent = 0
  let checked = 0
  for (const chat of due) {
    checked += 1
    if (!(await claimReminder(env, chat.conversation_id, chat.message_id, now))) continue
    if (!(await isStillDue(env, chat.conversation_id, chat.message_id, now))) {
      await releaseReminder(env, chat.conversation_id, chat.message_id)
      continue
    }

    const subscriptions = await env.DB.prepare(`SELECT id, endpoint, p256dh, auth
      FROM assistant_push_subscriptions WHERE conversation_id = ?`)
      .bind(chat.conversation_id).all()
    let delivered = false
    let failed = false
    for (const subscription of subscriptions.results) {
      if (!isSupportedPushEndpoint(subscription.endpoint)) {
        await env.DB.prepare('DELETE FROM assistant_push_subscriptions WHERE id = ?').bind(subscription.id).run()
        continue
      }
      try {
        const result = await sendWebPush(subscription, {
          title: 'CarSystem: ¿Continuamos?',
          body: 'Tu conversación con el asistente sigue aquí. Toca para retomarla cuando quieras.',
          url: '/?asistente=abrir',
        }, env, fetcher)
        if (result.expired) {
          await env.DB.prepare('DELETE FROM assistant_push_subscriptions WHERE id = ?').bind(subscription.id).run()
        } else {
          delivered = true
        }
      } catch (error) {
        failed = true
        console.error('[chat-reminders] No se pudo enviar la notificación.', chat.conversation_id, error.message)
      }
    }
    if (delivered && !failed) {
      await completeReminder(env, chat.conversation_id, chat.message_id, now)
      sent += 1
    } else {
      await releaseReminder(env, chat.conversation_id, chat.message_id)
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

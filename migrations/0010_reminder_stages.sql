-- Dos etapas de recordatorio del asistente: retoma y promo.
CREATE TABLE assistant_push_reminder_stages (
  id INTEGER PRIMARY KEY CHECK (id BETWEEN 1 AND 2),
  delay_hours INTEGER NOT NULL CHECK (delay_hours > 0),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT NOT NULL
);

INSERT INTO assistant_push_reminder_stages (id, delay_hours, title, body, url) VALUES
  (1, 10, 'CarSystem: ¿Continuamos?',
     'Tu conversación con el asistente sigue aquí. Toca para retomarla cuando quieras.',
     '/?asistente=abrir'),
  (2, 20, 'CarSystem: tenemos algo para ti',
     'Vuelve a tu cotización con el asistente: hay condiciones especiales para talleres. Toca para retomarla.',
     '/?asistente=abrir');

CREATE TABLE assistant_push_stage_log (
  conversation_id TEXT NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  stage_id INTEGER NOT NULL REFERENCES assistant_push_reminder_stages(id),
  claimed_until TEXT,
  sent_at TEXT,
  PRIMARY KEY (conversation_id, stage_id)
);

CREATE INDEX assistant_push_stage_log_pending
  ON assistant_push_stage_log(stage_id, sent_at);

-- La tabla assistant_push_reminders queda sin uso: las etapas se rastrean aquí de ahora en adelante.
DROP TABLE assistant_push_reminders;

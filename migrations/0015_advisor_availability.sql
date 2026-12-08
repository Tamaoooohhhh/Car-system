-- Disponibilidad del equipo de asesores: controlada desde el dashboard de asesores.
-- Cuando ningún asesor está "online", el asistente público resuelve solo y
-- avisa al cliente que no hay asesores conectados en ese momento.
CREATE TABLE advisor_availability (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
  updated_by TEXT,
  updated_at TEXT NOT NULL
);
INSERT INTO advisor_availability (id, status, updated_at) VALUES ('team', 'offline', '1970-01-01T00:00:00.000Z');

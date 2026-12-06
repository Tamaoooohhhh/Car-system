PRAGMA foreign_keys = ON;

CREATE TABLE people (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  phone TEXT,
  email TEXT,
  created_at TEXT NOT NULL,
  CHECK (phone IS NOT NULL OR email IS NOT NULL)
);

CREATE TABLE data_consents (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id),
  purpose TEXT NOT NULL CHECK (purpose IN ('quote_request', 'workshop_registration')),
  notice_version TEXT NOT NULL,
  accepted_at TEXT NOT NULL
);

CREATE TABLE vehicles (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id),
  make TEXT,
  line TEXT,
  year INTEGER CHECK (year IS NULL OR year BETWEEN 1886 AND 2200),
  plate TEXT,
  CHECK ((make IS NOT NULL AND line IS NOT NULL) OR plate IS NOT NULL)
);

CREATE TABLE quote_requests (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id),
  vehicle_id TEXT REFERENCES vehicles(id),
  consent_id TEXT NOT NULL REFERENCES data_consents(id),
  customer_type TEXT NOT NULL CHECK (customer_type IN ('workshop', 'individual')),
  source TEXT NOT NULL CHECK (source IN ('web_quote', 'specific_part', 'assistant')),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'in_review', 'quoted', 'closed')),
  notes TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL
);

CREATE TABLE quote_request_items (
  id TEXT PRIMARY KEY,
  quote_request_id TEXT NOT NULL REFERENCES quote_requests(id) ON DELETE CASCADE,
  sku TEXT,
  description TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 999)
);

CREATE TABLE workshops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  specialty TEXT
);

CREATE TABLE workshop_applications (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id),
  contact_person_id TEXT NOT NULL REFERENCES people(id),
  consent_id TEXT NOT NULL REFERENCES data_consents(id),
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'in_review', 'approved', 'rejected')),
  submitted_at TEXT NOT NULL
);

CREATE INDEX quote_requests_person_submitted ON quote_requests(person_id, submitted_at);
CREATE INDEX quote_requests_status_submitted ON quote_requests(status, submitted_at);
CREATE INDEX workshop_applications_status_submitted ON workshop_applications(status, submitted_at);

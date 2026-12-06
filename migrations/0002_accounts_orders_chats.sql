CREATE TABLE products (
  sku TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT NOT NULL,
  unit_price_cop INTEGER NOT NULL CHECK (unit_price_cop >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

INSERT INTO products (sku, name, category, description, image_url, unit_price_cop) VALUES
  ('FR-101', 'Pastillas de freno delanteras', 'Frenos', 'Juego x4, compuesto semimetálico con sensor acústico.', '/products/FR-101.png', 128000),
  ('FR-102', 'Disco de freno ventilado', 'Frenos', 'Unidad de 259 mm, diseño ventilado.', '/products/FR-102.png', 198000),
  ('MO-201', 'Filtro de aceite', 'Motor', 'Rosca 3/4-16 con válvula antidrenaje.', '/products/MO-201.png', 42000),
  ('MO-202', 'Kit de distribución', 'Motor', 'Kit de correa, tensor y polea guía.', '/products/MO-202.png', 420000),
  ('SU-301', 'Amortiguador delantero', 'Suspensión', 'Unidad tipo McPherson, amortiguador de gas.', '/products/SU-301.png', 286000),
  ('SU-302', 'Rótula de dirección', 'Suspensión', 'Rótula inferior con tuerca.', '/products/SU-302.png', 98000),
  ('EL-401', 'Batería 12V 60Ah', 'Eléctrico', 'Batería de 12V, 60Ah y 500 CCA, libre de mantenimiento.', '/products/EL-401.png', 385000),
  ('EL-402', 'Alternador', 'Eléctrico', 'Alternador de 90A y 12V con polea de 6 canales.', '/products/EL-402.png', 690000),
  ('RE-501', 'Radiador', 'Refrigeración', 'Radiador de aluminio y plástico, dos filas.', '/products/RE-501.png', 475000),
  ('RE-502', 'Termostato', 'Refrigeración', 'Termostato con empaque, apertura a 89 °C.', '/products/RE-502.png', 76000),
  ('FI-601', 'Filtro de aire', 'Filtros', 'Filtro tipo panel de papel de alta retención.', '/products/FI-601.png', 59000),
  ('FI-602', 'Filtro de combustible', 'Filtros', 'Filtro metálico de conexión rápida.', '/products/FI-602.png', 67000);

CREATE TABLE customer_accounts (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL UNIQUE REFERENCES people(id),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  customer_type TEXT NOT NULL CHECK (customer_type IN ('workshop', 'individual')),
  workshop_id TEXT REFERENCES workshops(id),
  created_at TEXT NOT NULL,
  CHECK ((customer_type = 'workshop' AND workshop_id IS NOT NULL) OR (customer_type = 'individual' AND workshop_id IS NULL))
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id),
  account_id TEXT REFERENCES customer_accounts(id),
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'confirmed', 'preparing', 'dispatched', 'delivered', 'cancelled')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('card', 'pse')),
  payment_simulated INTEGER NOT NULL DEFAULT 1 CHECK (payment_simulated IN (0, 1)),
  receipt_token_hash TEXT NOT NULL,
  total_cop INTEGER NOT NULL CHECK (total_cop >= 0),
  city TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE order_consents (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  notice_version TEXT NOT NULL,
  accepted_at TEXT NOT NULL
);

CREATE TABLE order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sku TEXT NOT NULL REFERENCES products(sku),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 999),
  unit_price_cop INTEGER NOT NULL CHECK (unit_price_cop >= 0)
);

CREATE TABLE expense_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

INSERT INTO expense_categories (id, name) VALUES
  ('rent', 'Arriendo'),
  ('payroll', 'Nómina'),
  ('supplies', 'Insumos'),
  ('delivery', 'Entregas'),
  ('services', 'Servicios'),
  ('other', 'Otros');

CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES expense_categories(id),
  description TEXT NOT NULL,
  amount_cop INTEGER NOT NULL CHECK (amount_cop > 0),
  spent_on TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE assistant_conversations (
  id TEXT PRIMARY KEY,
  visitor_token_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting_advisor', 'assigned', 'closed')),
  bot_enabled INTEGER NOT NULL DEFAULT 1 CHECK (bot_enabled IN (0, 1)),
  requires_advisor INTEGER NOT NULL DEFAULT 0 CHECK (requires_advisor IN (0, 1)),
  assigned_to TEXT,
  customer_name TEXT,
  customer_type TEXT CHECK (customer_type IS NULL OR customer_type IN ('workshop', 'individual')),
  rating INTEGER CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  rating_comment TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE TABLE assistant_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('customer', 'assistant', 'advisor')),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL
);

CREATE INDEX customer_accounts_email ON customer_accounts(email);
CREATE INDEX orders_created_at ON orders(created_at);
CREATE INDEX orders_status_created_at ON orders(status, created_at);
CREATE INDEX order_items_sku ON order_items(sku);
CREATE INDEX expenses_spent_on ON expenses(spent_on);
CREATE INDEX assistant_conversations_status_updated ON assistant_conversations(status, updated_at);
CREATE INDEX assistant_messages_conversation_created ON assistant_messages(conversation_id, created_at);

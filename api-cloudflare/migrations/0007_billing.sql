-- Multiempresa (Etapa 3): planos, cobranca de cada empresa e cobrancas mensais.
-- Tabelas compartilhadas; so o painel de gestao do dono do sistema as usa.
CREATE TABLE IF NOT EXISTS billing_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS company_billing (
  company_id INTEGER PRIMARY KEY,
  plan_id INTEGER,
  due_day INTEGER NOT NULL DEFAULT 10,
  grace_days INTEGER NOT NULL DEFAULT 5,
  auto_block INTEGER NOT NULL DEFAULT 1,
  trial_ends_at TEXT,
  started_at TEXT NOT NULL,
  billing_blocked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS billing_invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL,
  reference TEXT NOT NULL,
  due_date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  plan_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  paid_at TEXT,
  method TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (company_id, reference)
);
CREATE INDEX IF NOT EXISTS billing_invoices_status_idx ON billing_invoices(status, due_date);
CREATE TABLE IF NOT EXISTS master_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

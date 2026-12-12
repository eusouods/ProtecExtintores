-- Multiempresa (Etapa 1): cadastro compartilhado de empresas.
-- A empresa 1 e a principal (a original) e continua usando as tabelas atuais, sem prefixo.
-- Cada empresa nova ganha tabelas proprias (t<N>_...) criadas pelo painel de gestao.
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
INSERT OR IGNORE INTO companies(id, slug, name, status, created_at)
  VALUES (1, 'protec', 'ProtecExtintores', 'active', strftime('%Y-%m-%dT%H:%M:%fZ','now'));

-- Versões anteriores dos dados de cada pessoa e pedidos de ajuda. Só cria tabelas novas: não altera nenhuma outra.
CREATE TABLE IF NOT EXISTS state_history (
  owner_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  saved_on TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, version)
);
CREATE TABLE IF NOT EXISTS help_messages (
  owner_id TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  context_json TEXT NOT NULL,
  PRIMARY KEY (owner_id, sent_at)
);

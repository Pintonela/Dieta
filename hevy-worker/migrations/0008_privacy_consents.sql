-- Aceites do termo de privacidade. Só cria uma tabela nova: não altera nenhuma outra.
CREATE TABLE IF NOT EXISTS privacy_consents (
  owner_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  accepted_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, version)
);

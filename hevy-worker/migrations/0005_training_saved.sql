-- Rotinas e treinos montados no app. Só cria uma tabela nova: não altera as anteriores.
-- content_json NULL marca um item apagado, para os outros aparelhos saberem.
CREATE TABLE IF NOT EXISTS training_saved (
  owner_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('rotina', 'treino')),
  content_json TEXT,
  updated_at TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, item_id)
);

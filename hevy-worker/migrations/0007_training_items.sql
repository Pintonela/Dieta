-- Rotinas, treinos montados e exercícios criados. Substitui training_saved (0005), que só aceitava dois tipos.
-- Só cria uma tabela e copia o que houver na antiga, que fica intacta. O tipo é conferido no servidor.
-- content_json NULL marca um item apagado, para os outros aparelhos saberem.
CREATE TABLE IF NOT EXISTS training_items (
  owner_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  content_json TEXT,
  updated_at TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, item_id)
);
INSERT OR IGNORE INTO training_items (owner_id, item_id, kind, content_json, updated_at, saved_at)
SELECT owner_id, item_id, kind, content_json, updated_at, saved_at FROM training_saved;

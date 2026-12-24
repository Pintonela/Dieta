-- Fotos de evolução, cada uma presa à conta de quem enviou. Só cria uma tabela nova: não altera as anteriores.
-- image_base64: JPEG já reduzido pelo app, sem os dados de local e câmera do arquivo original.
CREATE TABLE IF NOT EXISTS evolution_photos (
  owner_id TEXT NOT NULL,
  photo_id TEXT NOT NULL,
  taken_on TEXT NOT NULL,
  image_base64 TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, photo_id)
);
CREATE INDEX IF NOT EXISTS evolution_photos_by_day ON evolution_photos(owner_id, taken_on);

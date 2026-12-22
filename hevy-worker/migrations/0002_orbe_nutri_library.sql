CREATE TABLE IF NOT EXISTS orbe_nutri_documents (
  owner_id TEXT NOT NULL,
  drive_file_id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type = 'application/pdf'),
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0 AND size_bytes <= 26214400),
  modified_time TEXT,
  expected_chunks INTEGER NOT NULL DEFAULT 0 CHECK (expected_chunks >= 0),
  indexed_chunks INTEGER NOT NULL DEFAULT 0 CHECK (indexed_chunks >= 0),
  indexed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_id, drive_file_id)
);

CREATE TABLE IF NOT EXISTS orbe_nutri_chunks (
  owner_id TEXT NOT NULL,
  drive_file_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  content TEXT NOT NULL CHECK (length(content) <= 2000),
  PRIMARY KEY (owner_id, drive_file_id, chunk_index),
  FOREIGN KEY (owner_id, drive_file_id)
    REFERENCES orbe_nutri_documents(owner_id, drive_file_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_orbe_nutri_chunks_owner_file
  ON orbe_nutri_chunks(owner_id, drive_file_id, chunk_index);

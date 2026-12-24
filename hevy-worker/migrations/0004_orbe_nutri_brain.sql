-- Caderno do ORBE Nutri: o que a pessoa ensina, com a origem.
CREATE TABLE IF NOT EXISTS orbe_nutri_notes (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  source TEXT NOT NULL,
  content TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, id)
);
-- Cópia dos estudos já filtrados. São públicos: não guardam dono nem dado pessoal.
CREATE TABLE IF NOT EXISTS orbe_nutri_evidence (
  topic TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
-- Pedidos à IA por dia, para o uso não passar do combinado.
CREATE TABLE IF NOT EXISTS orbe_nutri_ai_usage (
  owner_id TEXT NOT NULL,
  day TEXT NOT NULL,
  calls INTEGER NOT NULL,
  PRIMARY KEY (owner_id, day)
);

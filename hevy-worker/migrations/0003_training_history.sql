-- Histórico de treinos. Só cria tabelas novas: não altera app_state nem as tabelas do ORBE Nutri.
CREATE TABLE IF NOT EXISTS training_workouts (
  owner_id TEXT NOT NULL,
  source TEXT NOT NULL,
  workout_id TEXT NOT NULL,
  title TEXT NOT NULL,
  start_time TEXT NOT NULL,
  duration_seconds INTEGER,
  exercises_json TEXT NOT NULL,
  source_updated_at TEXT,
  deleted_at TEXT,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, source, workout_id)
);

CREATE INDEX IF NOT EXISTS idx_training_workouts_recent
  ON training_workouts(owner_id, source, start_time, workout_id);

-- Onde a importação parou. phase: 'import' (histórico inteiro) ou 'events' (só o que mudou).
CREATE TABLE IF NOT EXISTS training_sync (
  owner_id TEXT NOT NULL,
  source TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('import', 'events')),
  next_page INTEGER NOT NULL CHECK (next_page >= 1),
  run_started_at TEXT,
  changes_since TEXT,
  imported_at TEXT,
  synced_at TEXT,
  expected_count INTEGER,
  version INTEGER NOT NULL,
  PRIMARY KEY (owner_id, source)
);

-- Cópia do catálogo de exercícios do Hevy (os do sistema e os personalizados). É cache: pode ser refeita a qualquer hora.
CREATE TABLE IF NOT EXISTS training_exercises (
  owner_id TEXT NOT NULL,
  source TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  title TEXT NOT NULL,
  title_key TEXT NOT NULL,
  details_json TEXT NOT NULL,
  is_custom INTEGER NOT NULL,
  seen_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, source, exercise_id)
);

-- Pedidos de criação enviados ao Hevy: garante um único envio mesmo quando a resposta se perde.
CREATE TABLE IF NOT EXISTS training_creations (
  owner_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  title_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'done', 'unknown', 'rejected', 'not_created')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, request_id)
);

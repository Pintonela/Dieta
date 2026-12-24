/** Catálogo de exercícios e escritas no Hevy: criar exercício e substituir exercício de uma rotina. */
import { HevyError, hevyGet, hevySend, isLastPage, isRecord, normalizeRoutine, readSync, saveSync, SOURCE, toIso } from "./training.js";

// Mesma tabela de retomada do histórico: 'import' é leitura em andamento e 'events', catálogo completo.
const CATALOG = "hevy:exercises";
const CATALOG_PAGE_SIZE = 100;
const PAGES_PER_STEP = 2;
const CATALOG_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const TYPES = ["weight_reps", "reps_only", "bodyweight_reps", "bodyweight_assisted_reps", "duration", "weight_duration", "distance_duration", "short_distance_weight"];
const MUSCLES = ["abdominals", "shoulders", "biceps", "triceps", "forearms", "quadriceps", "hamstrings", "calves", "glutes", "abductors", "adductors", "lats", "upper_back", "traps", "lower_back", "chest", "cardio", "neck", "full_body", "other"];
const EQUIPMENT = ["none", "barbell", "dumbbell", "kettlebell", "machine", "plate", "resistance_band", "suspension", "other"];

const word = (value) => (typeof value === "string" && value ? value.slice(0, 60) : null);
const titleKey = (title) => title.trim().replace(/\s+/g, " ").toLowerCase();

function toCatalog(source) {
  if (!isRecord(source) || typeof source.id !== "string" || !source.id || typeof source.title !== "string" || !source.title.trim()) return null;
  const title = source.title.trim().slice(0, 160);
  const image = source.thumbnail_url;
  return {
    id: source.id.slice(0, 100), title, key: titleKey(title), custom: source.is_custom === true ? 1 : 0,
    details: JSON.stringify({
      type: word(source.type),
      muscle: word(source.primary_muscle_group),
      otherMuscles: (Array.isArray(source.secondary_muscle_groups) ? source.secondary_muscle_groups : []).map(word).filter(Boolean).slice(0, 20),
      equipment: word(source.equipment),
      image: typeof image === "string" && image.length <= 1000 && URL.canParse(image) && new URL(image).protocol === "https:" ? image : null,
    }),
  };
}

const isComplete = (sync) => sync.phase === "events";

/** Lê do Hevy só quando a cópia passou de uma semana, quando alguém criou um exercício ou com `force`. */
export async function syncCatalog(env, ownerId, force) {
  let sync = await readSync(env.DB, ownerId, CATALOG);
  const old = !sync.syncedAt || Date.now() - Date.parse(sync.syncedAt) > CATALOG_DAYS * DAY_MS;
  if (isComplete(sync) && !old && !force) return { done: true, syncedAt: sync.syncedAt };
  if (isComplete(sync)) sync = { ...sync, phase: "import", page: 1 };
  for (let turn = 0; turn < PAGES_PER_STEP; turn += 1) {
    const now = new Date().toISOString();
    const next = { ...sync, runStartedAt: sync.page === 1 ? now : sync.runStartedAt };
    const payload = await hevyGet(env, "/exercise_templates", { page: sync.page, pageSize: CATALOG_PAGE_SIZE });
    if (payload === null && sync.page === 1) throw new HevyError();
    const entries = payload === null ? [] : payload?.exercise_templates;
    if (!Array.isArray(entries) || entries.length > CATALOG_PAGE_SIZE) throw new HevyError();
    const last = isLastPage(payload, entries, sync.page, CATALOG_PAGE_SIZE);
    Object.assign(next, last ? { phase: "events", page: 1, syncedAt: now, importedAt: now } : { page: sync.page + 1 });
    const statements = [
      saveSync(env.DB, ownerId, next, CATALOG),
      env.DB.prepare(
        `INSERT INTO training_exercises (owner_id, source, exercise_id, title, title_key, details_json, is_custom, seen_at)
         SELECT ?1, ?2, json_extract(value, '$.id'), json_extract(value, '$.title'), json_extract(value, '$.key'),
           json_extract(value, '$.details'), json_extract(value, '$.custom'), ?4
         FROM json_each(?3) WHERE true
         ON CONFLICT(owner_id, source, exercise_id) DO UPDATE SET title = excluded.title, title_key = excluded.title_key,
           details_json = excluded.details_json, is_custom = excluded.is_custom, seen_at = excluded.seen_at`,
      ).bind(ownerId, SOURCE, JSON.stringify(entries.map(toCatalog).filter(Boolean)), next.runStartedAt),
    ];
    const [saved] = await env.DB.batch(statements);
    if (saved.meta?.changes !== 1) {
      sync = await readSync(env.DB, ownerId, CATALOG);
      break;
    }
    sync = { ...next, version: sync.version + 1 };
    if (last) {
      await finishCatalog(env.DB, ownerId, sync.runStartedAt);
      break;
    }
  }
  return { done: isComplete(sync), syncedAt: sync.syncedAt };
}

/** Tira da cópia o que saiu do Hevy e descobre o destino das criações cuja resposta se perdeu. */
function finishCatalog(db, ownerId, startedAt) {
  const settled = new Date(Date.parse(startedAt) - 60_000).toISOString();
  return db.batch([
    db.prepare("DELETE FROM training_exercises WHERE owner_id = ?1 AND source = ?2 AND seen_at < ?3").bind(ownerId, SOURCE, startedAt),
    db.prepare(
      `UPDATE training_creations SET status = 'done' WHERE owner_id = ?1 AND status IN ('pending', 'unknown') AND title_key IN
       (SELECT title_key FROM training_exercises WHERE owner_id = ?1 AND source = ?2 AND is_custom = 1)`,
    ).bind(ownerId, SOURCE),
    db.prepare("UPDATE training_creations SET status = 'not_created' WHERE owner_id = ?1 AND status IN ('pending', 'unknown') AND created_at < ?2").bind(ownerId, settled),
  ]);
}

export async function listCatalog(db, ownerId) {
  const { results } = await db.prepare(
    "SELECT exercise_id, title, is_custom, details_json FROM training_exercises WHERE owner_id = ?1 AND source = ?2 ORDER BY title_key",
  ).bind(ownerId, SOURCE).all();
  const sync = await readSync(db, ownerId, CATALOG);
  return {
    exercises: results.map((row) => ({ id: row.exercise_id, title: row.title, custom: row.is_custom === 1, ...JSON.parse(row.details_json) })),
    syncedAt: sync.syncedAt,
  };
}

function parseCreation(body) {
  if (!isRecord(body) || !/^[A-Za-z0-9-]{16,64}$/.test(body.requestId ?? "")) return null;
  const { title, type, muscle, equipment, otherMuscles } = body;
  if (typeof title !== "string" || !title.trim() || title.trim().length > 100 || /[\r\n]/.test(title)) return null;
  if (!TYPES.includes(type) || !MUSCLES.includes(muscle) || !EQUIPMENT.includes(equipment)) return null;
  if (!Array.isArray(otherMuscles) || otherMuscles.length > MUSCLES.length || otherMuscles.some((entry) => !MUSCLES.includes(entry))) return null;
  return {
    title_key: titleKey(title),
    exercise: { title: title.trim(), exercise_type: type, equipment_category: equipment, muscle_group: muscle,
      other_muscles: [...new Set(otherMuscles)].filter((entry) => entry !== muscle) },
  };
}

/**
 * Um POST por pedido. O pedido é anotado antes do envio: repetir o mesmo `requestId`, ou o mesmo nome
 * enquanto o destino do primeiro é desconhecido, não manda outro.
 */
export async function createExercise(env, ownerId, body) {
  const input = parseCreation(body);
  if (!input) return { status: 400, body: { error: "Invalid exercise" } };
  const { requestId } = body;
  const find = () => env.DB.prepare("SELECT status FROM training_creations WHERE owner_id = ?1 AND request_id = ?2").bind(ownerId, requestId).first();
  const known = await find();
  if (known?.status === "done") return { status: 200, body: { created: true } };
  const same = await env.DB.prepare(
    "SELECT 1 AS found FROM training_exercises WHERE owner_id = ?1 AND source = ?2 AND is_custom = 1 AND title_key = ?3 LIMIT 1",
  ).bind(ownerId, SOURCE, input.title_key).first();
  if (same) return { status: 409, body: { error: "Exercise already exists", code: "exists" } };
  const now = new Date();
  const reserved = await env.DB.prepare(
    `INSERT INTO training_creations (owner_id, request_id, title_key, status, created_at)
     SELECT ?1, ?2, ?3, 'pending', ?4 WHERE NOT EXISTS (
       SELECT 1 FROM training_creations WHERE owner_id = ?1 AND title_key = ?3 AND request_id <> ?2
         AND (status IN ('pending', 'unknown') OR (status = 'done' AND created_at > ?5)))
     ON CONFLICT(owner_id, request_id) DO UPDATE SET status = 'pending', title_key = excluded.title_key, created_at = excluded.created_at
     WHERE training_creations.status IN ('rejected', 'not_created')`,
  ).bind(ownerId, requestId, input.title_key, now.toISOString(), new Date(now - 600_000).toISOString()).run();
  if (reserved.meta?.changes !== 1) return { status: 409, body: { error: "Creation result is unknown", code: "unknown" } };

  // Se o banco falhar depois do envio, o pedido fica 'pending' e a próxima leitura do catálogo resolve.
  const settle = (status) => env.DB.prepare("UPDATE training_creations SET status = ?3 WHERE owner_id = ?1 AND request_id = ?2")
    .bind(ownerId, requestId, status).run().catch(() => {});
  const result = await hevySend(env, "POST", "/exercise_templates", { exercise: input.exercise });
  if (result >= 400 && result < 500 && result !== 408) {
    await settle("rejected");
    return result === 403
      ? { status: 422, body: { error: "Custom exercise limit exceeded", code: "limit" } }
      : { status: 422, body: { error: "Hevy rejected the exercise", code: "rejected" } };
  }
  const created = result >= 200 && result < 300;
  await settle(created ? "done" : "unknown");
  // Marca o catálogo para ser relido: é dele que vem o exercício novo, com o código certo.
  await readSync(env.DB, ownerId, CATALOG)
    .then((sync) => saveSync(env.DB, ownerId, { ...sync, phase: "import", page: 1 }, CATALOG).run()).catch(() => {});
  return created ? { status: 200, body: { created: true } } : { status: 502, body: { error: "Creation result is unknown", code: "unknown" } };
}

const SET_FIELDS = new Set(["index", "type", "weight_kg", "reps", "rep_range", "distance_meters", "duration_seconds", "custom_metric"]);
const EXERCISE_FIELDS = new Set(["index", "title", "exercise_template_id", "superset_id", "rest_seconds", "notes", "pinned_notes", "sets"]);
const ROUTINE_FIELDS = new Set(["id", "title", "folder_id", "notes", "updated_at", "created_at", "exercises"]);
const SET_KINDS = new Set(["normal", "warmup", "dropset", "failure"]);
const WHOLE = { reps: "repetições quebradas", distance_meters: "casas decimais da distância", duration_seconds: "casas decimais do tempo" };

/** Monta o corpo do PUT com tudo o que ele aceita. `losses` diz o que o Hevy mandou e a gravação não leva. */
function toRoutineBody(source) {
  const losses = new Set();
  const unknown = (entry, fields, where) => {
    for (const [name, value] of Object.entries(entry)) {
      if (!fields.has(name) && value !== null && value !== undefined) losses.add(`${where}: ${name.slice(0, 60)}`);
    }
  };
  const copy = (entry, fields) => Object.fromEntries(fields.filter((name) => entry[name] !== undefined).map((name) => [name, entry[name]]));
  unknown(source, ROUTINE_FIELDS, "campo da rotina");
  const exercises = source.exercises.map((exercise) => {
    unknown(exercise, EXERCISE_FIELDS, "campo do exercício");
    const notes = Array.isArray(exercise.pinned_notes)
      ? { pinned_notes: exercise.pinned_notes.flatMap((note) => {
        if (typeof note?.content === "string" && note.content && note.content.length <= 10000) return [{ content: note.content }];
        losses.add("uma anotação do exercício");
        return [];
      }) }
      : copy(exercise, ["notes"]);
    return {
      ...copy(exercise, ["exercise_template_id", "superset_id", "rest_seconds"]),
      ...notes,
      sets: exercise.sets.map((set) => {
        unknown(set, SET_FIELDS, "campo da série");
        const next = copy(set, ["type", "weight_kg", "reps", "distance_meters", "duration_seconds", "custom_metric", "rep_range"]);
        if (!SET_KINDS.has(next.type)) {
          losses.add("um tipo de série");
          next.type = "normal";
        }
        for (const [name, label] of Object.entries(WHOLE)) {
          if (typeof next[name] !== "number" || Number.isInteger(next[name])) continue;
          losses.add(label);
          next[name] = Math.round(next[name]);
        }
        return next;
      }),
    };
  });
  return { body: { ...copy(source, ["title", "folder_id", "notes"]), exercises }, losses: [...losses] };
}

async function readRoutine(env, id) {
  const payload = await hevyGet(env, "/routines/" + encodeURIComponent(id));
  if (payload === null) return null;
  const source = payload?.routine;
  if (!isRecord(source) || source.id !== id || !Array.isArray(source.exercises) ||
      !source.exercises.every((exercise) => isRecord(exercise) && typeof exercise.exercise_template_id === "string" && Array.isArray(exercise.sets) && exercise.sets.every(isRecord))) {
    throw new HevyError();
  }
  const { body, losses } = toRoutineBody(source);
  const text = JSON.stringify([source.updated_at ?? null, body, losses]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { source, body, losses, fingerprint };
}

const isId = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value);

export async function showRoutine(env, id, helpers) {
  if (!isId(id)) return { status: 400, body: { error: "Invalid parameters" } };
  const routine = await readRoutine(env, id);
  if (!routine) return { status: 410, body: { error: "Routine not found", code: "gone" } };
  return { status: 200, body: { routine: normalizeRoutine(routine.source, helpers), fingerprint: routine.fingerprint, losses: routine.losses } };
}

/** Relê a rotina e só grava se ela é a mesma que a tela mostrou. Troca o exercício; séries, descanso e anotações ficam. */
export async function replaceExercise(env, input) {
  if (!isRecord(input) || !isId(input.routineId) || !isId(input.from) || !isId(input.to) || input.from === input.to ||
      !Number.isSafeInteger(input.index) || input.index < 0 || !/^[0-9a-f]{64}$/.test(input.fingerprint ?? "") || typeof input.acceptLosses !== "boolean") {
    return { status: 400, body: { error: "Invalid replacement" } };
  }
  const routine = await readRoutine(env, input.routineId);
  if (!routine || routine.fingerprint !== input.fingerprint || routine.body.exercises[input.index]?.exercise_template_id !== input.from) {
    return { status: 409, body: { error: "Routine changed", code: "changed" } };
  }
  if (routine.losses.length && !input.acceptLosses) return { status: 422, body: { error: "Some data would be lost", code: "losses", losses: routine.losses } };
  routine.body.exercises[input.index].exercise_template_id = input.to;
  const result = await hevySend(env, "PUT", "/routines/" + encodeURIComponent(input.routineId), { routine: routine.body });
  if (result >= 200 && result < 300) return { status: 200, body: { replaced: true } };
  return result >= 400 && result < 500 && result !== 408
    ? { status: 422, body: { error: "Hevy rejected the routine", code: "rejected" } }
    : { status: 502, body: { error: "Update result is unknown", code: "unknown" } };
}

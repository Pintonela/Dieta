/**
 * Histórico de treinos do Hevy guardado no D1, com a origem.
 * Documentação: https://developers.hevy.com/docs (consultada em 23/12/2026). `pageSize` é no máximo 10.
 */
import { createExercise, listCatalog, replaceExercise, showRoutine, syncCatalog } from "./training-catalog.js";
import { syncSaved } from "./training-saved.js";
import { createWorkout, deleteWorkout, saveWorkout } from "./training-workout.js";

const HEVY_API = "https://api.hevyapp.com/v1";
export const SOURCE = "hevy";
/** Treinos concluídos no app. As leituras juntam as duas origens; a importação só mexe na do Hevy. */
export const OWN_SOURCE = "norbi";
const HEVY_PAGE_SIZE = 10;
// Poucas páginas por chamada: o plano gratuito dá 10 ms de CPU e 50 subrequisições. O app chama de novo até acabar.
const PAGES_PER_STEP = 2;
const STEP_BUDGET_MS = 6000;
const PAGE_TIMEOUT_MS = 8000;
const COUNT_TIMEOUT_MS = 4000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_UPSTREAM_PAGE = 10000;
const MAX_LIST = 50;
const MAX_SESSIONS = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

const WRITE_TIMEOUT_MS = 15000;

/** Método de cada rota e do que ela depende: do banco, da chave do Hevy ou dos dois. */
const ROUTES = {
  sync: { method: "POST", db: true, hevy: true },
  workouts: { method: "GET", db: true },
  exercises: { method: "GET", db: true },
  exercise: { method: "GET", db: true },
  routines: { method: "GET", hevy: true },
  routine: { method: "GET", hevy: true },
  "routine/replace": { method: "POST", hevy: true, json: true },
  "saved/sync": { method: "POST", db: true, json: true },
  "workout/save": { method: "POST", db: true, json: true },
  "workout/delete": { method: "POST", db: true, json: true },
  "workout/create": { method: "POST", hevy: true, json: true },
  catalog: { method: "GET", db: true },
  "catalog/sync": { method: "POST", db: true, hevy: true },
  "catalog/create": { method: "POST", db: true, hevy: true, json: true },
};
/** A chave do Hevy é do dono do app. Para as outras contas, o que dependeria dela já nasce completo e vazio. */
const WITHOUT_HEVY = {
  sync: { sync: { done: true, stored: 0, expected: null, syncedAt: null } },
  "catalog/sync": { sync: { done: true, syncedAt: null } },
  routines: { routines: [], more: false },
};
export const TRAINING_ROUTES = new Set(Object.keys(ROUTES).map((route) => "/api/training/" + route));

export class HevyError extends Error {}

export const toIso = (value) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null);
export const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const wholeNumber = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);

/** Lê o Hevy. Devolve null em 404, que ele usa para página além do fim. Nunca registra corpo nem chave. */
export async function hevyGet(env, path, params = {}, timeout = PAGE_TIMEOUT_MS) {
  const url = new URL(HEVY_API + path);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  let response;
  try {
    response = await fetch(url, {
      headers: { "api-key": env.HEVY_API_KEY, Accept: "application/json" },
      signal: AbortSignal.timeout(timeout),
      redirect: "manual",
    });
  } catch {
    console.error("hevy_training_fetch_failed");
    throw new HevyError();
  }
  if (response.status === 404) return null;
  if (!response.ok) {
    console.error("hevy_training_http_error", response.status);
    throw new HevyError();
  }
  try {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("Response too large");
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    console.error("hevy_training_unsupported_response");
    throw new HevyError();
  }
}

/** Uma única tentativa de gravar. Devolve o status, ou 0 quando não dá para saber se o Hevy recebeu. Nunca repete. */
export async function hevySend(env, method, path, body) {
  try {
    const response = await fetch(HEVY_API + path, {
      method,
      headers: { "api-key": env.HEVY_API_KEY, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
      redirect: "manual",
    });
    await response.body?.cancel();
    if (!response.ok) console.error("hevy_training_write_error", response.status);
    return response.status;
  } catch {
    console.error("hevy_training_write_failed");
    return 0;
  }
}

export function isLastPage(payload, entries, page, size) {
  const pageCount = wholeNumber(payload?.page_count);
  return !entries.length || page >= MAX_UPSTREAM_PAGE || (pageCount === null ? entries.length < size : page >= pageCount);
}

async function hevyCount(env) {
  try {
    return wholeNumber((await hevyGet(env, "/workouts/count", {}, COUNT_TIMEOUT_MS))?.workout_count);
  } catch {
    // Sem o total, a importação segue; o app só deixa de mostrar "de quantos".
    return null;
  }
}

/** Mesmo formato de /api/workouts, mais o código do exercício. Um treino sem id ou data é ignorado. */
function toStored(source, { normalizeWorkout, normalizeExercise }) {
  if (!isRecord(source)) return null;
  const named = typeof source.title === "string" && source.title.trim() ? source : { ...source, title: "Treino sem nome" };
  const workout = normalizeWorkout(named);
  if (!workout) return null;
  const exercises = (Array.isArray(source.exercises) ? source.exercises.slice(0, 100) : []).flatMap((exercise) =>
    normalizeExercise(exercise).map((normalized) => {
      const id = exercise.exercise_template_id;
      return { ...normalized, templateId: typeof id === "string" && id ? id.slice(0, 100) : null };
    }));
  return { ...workout, exercises: JSON.stringify(exercises), updatedAt: toIso(source.updated_at) };
}

const fresh = () => ({ phase: "import", page: 1, runStartedAt: null, since: null, importedAt: null, syncedAt: null, expected: null, version: 0 });

export async function readSync(db, ownerId, source = SOURCE) {
  const row = await db.prepare("SELECT * FROM training_sync WHERE owner_id = ?1 AND source = ?2").bind(ownerId, source).first();
  return row ? {
    phase: row.phase, page: row.next_page, runStartedAt: row.run_started_at, since: row.changes_since,
    importedAt: row.imported_at, syncedAt: row.synced_at, expected: row.expected_count, version: row.version,
  } : fresh();
}

/** Só grava se ninguém avançou no meio: dois aparelhos podem importar ao mesmo tempo. */
export function saveSync(db, ownerId, next, source = SOURCE) {
  return db.prepare(
    `INSERT INTO training_sync (owner_id, source, phase, next_page, run_started_at, changes_since, imported_at, synced_at, expected_count, version)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10 + 1)
     ON CONFLICT(owner_id, source) DO UPDATE SET
       phase = excluded.phase, next_page = excluded.next_page, run_started_at = excluded.run_started_at,
       changes_since = excluded.changes_since, imported_at = excluded.imported_at, synced_at = excluded.synced_at,
       expected_count = excluded.expected_count, version = excluded.version
     WHERE training_sync.version = ?10`,
  ).bind(ownerId, source, next.phase, next.page, next.runStartedAt, next.since, next.importedAt, next.syncedAt, next.expected, next.version);
}

/** Uma consulta por página. Versão mais antiga nunca cobre a mais nova, nem traz de volta um treino excluído. */
function saveWorkouts(db, ownerId, workouts, now) {
  return db.prepare(
    `INSERT INTO training_workouts (owner_id, source, workout_id, title, start_time, duration_seconds, exercises_json, source_updated_at, deleted_at, saved_at)
     SELECT ?1, ?2, json_extract(value, '$.id'), json_extract(value, '$.title'), json_extract(value, '$.startTime'),
       json_extract(value, '$.durationSeconds'), json_extract(value, '$.exercises'), json_extract(value, '$.updatedAt'), NULL, ?4
     FROM json_each(?3) WHERE true
     ON CONFLICT(owner_id, source, workout_id) DO UPDATE SET
       title = excluded.title, start_time = excluded.start_time, duration_seconds = excluded.duration_seconds,
       exercises_json = excluded.exercises_json, source_updated_at = excluded.source_updated_at, deleted_at = NULL, saved_at = excluded.saved_at
     WHERE (training_workouts.deleted_at IS NULL OR excluded.source_updated_at > training_workouts.deleted_at)
       AND (training_workouts.source_updated_at IS NULL OR excluded.source_updated_at IS NULL
         OR excluded.source_updated_at >= training_workouts.source_updated_at)`,
  ).bind(ownerId, SOURCE, JSON.stringify(workouts), now);
}

/** Exclusão só esconde: o registro fica no banco com a data. A linha vazia impede que um evento antigo recrie o treino. */
function saveDeletions(db, ownerId, deletions, now) {
  return db.prepare(
    `INSERT INTO training_workouts (owner_id, source, workout_id, title, start_time, exercises_json, deleted_at, saved_at)
     SELECT ?1, ?2, json_extract(value, '$.id'), '', json_extract(value, '$.deletedAt'), '[]', json_extract(value, '$.deletedAt'), ?4
     FROM json_each(?3) WHERE true
     ON CONFLICT(owner_id, source, workout_id) DO UPDATE SET deleted_at = excluded.deleted_at, saved_at = excluded.saved_at
     WHERE training_workouts.deleted_at IS NULL
       AND (training_workouts.source_updated_at IS NULL OR excluded.deleted_at >= training_workouts.source_updated_at)`,
  ).bind(ownerId, SOURCE, JSON.stringify(deletions), now);
}

async function countStored(db, ownerId, source = SOURCE) {
  const row = await db.prepare(
    "SELECT COUNT(*) AS total FROM training_workouts WHERE owner_id = ?1 AND source = ?2 AND deleted_at IS NULL",
  ).bind(ownerId, source).first();
  return row?.total ?? 0;
}

const describeSync = (sync, stored) => ({
  /** Verdadeiro quando não falta página para buscar. */
  done: sync.phase === "events" && sync.page === 1,
  stored,
  expected: sync.expected,
  syncedAt: sync.syncedAt,
});

/** Páginas seguintes do trabalho em andamento. Cada página é gravada junto com o ponto de retomada. */
async function runStep(env, ownerId, helpers) {
  const started = Date.now();
  let sync = await readSync(env.DB, ownerId);
  for (let turn = 0; turn < PAGES_PER_STEP; turn += 1) {
    if (turn > 0 && Date.now() - started > STEP_BUDGET_MS) break;
    const now = new Date().toISOString();
    const importing = sync.phase === "import";
    const next = { ...sync };
    if (sync.page === 1) {
      next.runStartedAt = now;
      if (importing) next.expected = await hevyCount(env);
    }
    const params = { page: sync.page, pageSize: HEVY_PAGE_SIZE };
    // Um dia de folga: cobre relógio diferente e treino enviado depois. Repetir não duplica.
    if (!importing) params.since = new Date(Date.parse(sync.since) - DAY_MS).toISOString();
    const payload = await hevyGet(env, importing ? "/workouts" : "/workouts/events", params);
    // Além do fim o Hevy responde 404. Na primeira página do histórico, isso é falha.
    if (payload === null && importing && sync.page === 1) throw new HevyError();
    const entries = payload === null ? [] : payload?.[importing ? "workouts" : "events"];
    if (!Array.isArray(entries) || entries.length > HEVY_PAGE_SIZE) throw new HevyError();

    const workouts = (importing ? entries : entries.filter((event) => event?.type === "updated").map((event) => event.workout))
      .map((entry) => toStored(entry, helpers)).filter(Boolean);
    const deletions = importing ? [] : entries.flatMap((event) =>
      event?.type === "deleted" && typeof event.id === "string" && event.id
        ? [{ id: event.id.slice(0, 200), deletedAt: toIso(event.deleted_at) ?? now }] : []);

    const last = isLastPage(payload, entries, sync.page, HEVY_PAGE_SIZE);
    if (last) {
      Object.assign(next, { phase: "events", page: 1, since: next.runStartedAt, syncedAt: now });
      if (importing) next.importedAt = now;
    } else {
      next.page = sync.page + 1;
    }
    const statements = [saveSync(env.DB, ownerId, next)];
    if (workouts.length) statements.push(saveWorkouts(env.DB, ownerId, workouts, now));
    if (deletions.length) statements.push(saveDeletions(env.DB, ownerId, deletions, now));
    const [saved] = await env.DB.batch(statements);
    if (saved.meta?.changes !== 1) {
      // Outro aparelho avançou ao mesmo tempo: vale o ponto dele.
      sync = await readSync(env.DB, ownerId);
      break;
    }
    sync = { ...next, version: sync.version + 1 };
    if (!last) continue;
    if (!importing) sync = await checkTotal(env, ownerId, sync);
    break;
  }
  return describeSync(sync, await countStored(env.DB, ownerId));
}

/** Se o Hevy tem mais treinos que o banco, refaz a importação, no máximo uma vez por dia. */
async function checkTotal(env, ownerId, sync) {
  const expected = await hevyCount(env);
  if (expected === null) return sync;
  const missing = await countStored(env.DB, ownerId) < expected;
  const again = missing && Date.now() - Date.parse(sync.importedAt) > DAY_MS;
  if (!again && expected === sync.expected) return sync;
  const next = { ...sync, expected, ...(again ? { phase: "import", page: 1 } : {}) };
  const saved = await saveSync(env.DB, ownerId, next).run();
  return saved.meta?.changes === 1 ? { ...next, version: sync.version + 1 } : readSync(env.DB, ownerId);
}

const fromRow = (row) => ({
  id: row.workout_id, startTime: row.start_time, title: row.title, durationSeconds: row.duration_seconds,
  exercises: JSON.parse(row.exercises_json), source: row.source,
});

/** Do mais novo para o mais antigo. `next` marca onde continuar; null quando não há mais nada guardado. */
async function listWorkouts(db, ownerId, limit, before) {
  const [time, id] = before ?? ["9999", ""];
  const { results } = await db.prepare(
    `SELECT source, workout_id, title, start_time, duration_seconds, exercises_json FROM training_workouts
     WHERE owner_id = ?1 AND deleted_at IS NULL AND (start_time, workout_id) < (?2, ?3)
     ORDER BY start_time DESC, workout_id DESC LIMIT ?4`,
  ).bind(ownerId, time, id, limit + 1).all();
  const page = results.slice(0, limit);
  const last = page.at(-1);
  const sync = await readSync(db, ownerId);
  return {
    workouts: page.map(fromRow),
    next: results.length > limit ? `${last.start_time}|${last.workout_id}` : null,
    sync: { ...describeSync(sync, await countStored(db, ownerId)), own: await countStored(db, ownerId, OWN_SOURCE) },
  };
}

const EXERCISE_KEY = "COALESCE(json_extract(e.value, '$.templateId'), json_extract(e.value, '$.title'))";

async function listExercises(db, ownerId) {
  const { results } = await db.prepare(
    `SELECT ${EXERCISE_KEY} AS exercise_key, json_extract(e.value, '$.title') AS exercise_title,
       COUNT(DISTINCT w.workout_id) AS sessions, MAX(w.start_time) AS last_time
     FROM training_workouts w, json_each(w.exercises_json) e
     WHERE w.owner_id = ?1 AND w.deleted_at IS NULL
     GROUP BY exercise_key ORDER BY last_time DESC, exercise_title LIMIT 1000`,
  ).bind(ownerId).all();
  return { exercises: results.map((row) => ({ id: row.exercise_key, title: row.exercise_title, sessions: row.sessions, lastTime: row.last_time })) };
}

async function listSessions(db, ownerId, key) {
  const { results } = await db.prepare(
    `SELECT w.workout_id, w.start_time, w.title, json_extract(e.value, '$.title') AS exercise_title, json_extract(e.value, '$.setDetails') AS sets
     FROM training_workouts w, json_each(w.exercises_json) e
     WHERE w.owner_id = ?1 AND w.deleted_at IS NULL AND ${EXERCISE_KEY} = ?2
     ORDER BY w.start_time DESC, w.workout_id DESC, e.key LIMIT ?3`,
  ).bind(ownerId, key, MAX_SESSIONS + 1).all();
  return {
    title: results[0]?.exercise_title ?? null,
    more: results.length > MAX_SESSIONS,
    sessions: results.slice(0, MAX_SESSIONS).map((row) => ({
      workoutId: row.workout_id, startTime: row.start_time, workoutTitle: row.title,
      setDetails: row.sets === null ? null : JSON.parse(row.sets),
    })),
  };
}

export function normalizeRoutine(source, { normalizeSet }) {
  if (!isRecord(source) || typeof source.id !== "string" || !source.id) return null;
  const text = (value, fallback, max) => (typeof value === "string" && value.trim() ? value.trim() : fallback).slice(0, max);
  return {
    id: source.id.slice(0, 200),
    title: text(source.title, "Rotina sem nome", 160),
    updatedAt: toIso(source.updated_at),
    exercises: (Array.isArray(source.exercises) ? source.exercises.slice(0, 100) : []).filter(isRecord).map((exercise) => ({
      templateId: typeof exercise.exercise_template_id === "string" ? exercise.exercise_template_id.slice(0, 100) : null,
      title: text(exercise.title, "Exercício sem nome", 120),
      restSeconds: wholeNumber(exercise.rest_seconds),
      sets: Array.isArray(exercise.sets) ? exercise.sets.slice(0, 100).map((set) => {
        const { rpe: _, ...target } = normalizeSet(set);
        const range = isRecord(set?.rep_range) ? set.rep_range : {};
        return { ...target, repsFrom: wholeNumber(range.start), repsTo: wholeNumber(range.end) };
      }) : null,
    })),
  };
}

/** Direto do Hevy: são poucas e mudam pouco, então não ocupam o banco. */
async function listRoutines(env, page, helpers) {
  const payload = await hevyGet(env, "/routines", { page, pageSize: HEVY_PAGE_SIZE });
  if (payload === null) return { routines: [], more: false };
  if (!Array.isArray(payload?.routines) || payload.routines.length > HEVY_PAGE_SIZE) throw new HevyError();
  const pageCount = wholeNumber(payload.page_count);
  return {
    routines: payload.routines.map((routine) => normalizeRoutine(routine, helpers)).filter(Boolean),
    more: pageCount === null ? payload.routines.length === HEVY_PAGE_SIZE : page < pageCount,
  };
}

function parseCursor(value) {
  if (value === null) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([^\r\n]{1,200})$/.exec(value);
  return match ? [match[1], match[2]] : null;
}

export async function handleTraining(request, env, origin, ctx, helpers) {
  const { corsHeaders, jsonResponse, getOwnerId, isAuthorized, isConfigured, parseBoundedInteger, readJsonBody } = helpers;
  const cors = corsHeaders(origin);
  const reply = (body, status = 200) => jsonResponse(body, status, cors);
  const url = new URL(request.url);
  const route = url.pathname.slice("/api/training/".length);
  const needs = ROUTES[route];
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== needs.method) return reply({ error: "Method not allowed" }, 405);
  // Navegadores sempre mandam Origin em POST; sem ela não dá para saber de onde veio.
  if (needs.method === "POST" && origin === null) return reply({ error: "Origin not allowed" }, 403);
  if (!ctx?.access) return reply({ error: "Cloudflare Access authentication required" }, 401);
  const ownerId = await getOwnerId(ctx, env);
  if (!ownerId) return reply({ error: "Forbidden" }, 403);
  if ([...new Set(url.searchParams.keys())].some((name) => url.searchParams.getAll(name).length > 1)) {
    return reply({ error: "Invalid parameters" }, 400);
  }
  const hevy = await isAuthorized(ctx, env);
  if (needs.hevy && !hevy) return WITHOUT_HEVY[route] ? reply(WITHOUT_HEVY[route]) : reply({ error: "Hevy is not available for this account", code: "no-hevy" }, 403);
  if (needs.hevy && (!isConfigured(env.HEVY_API_KEY) || /[\r\n]/.test(env.HEVY_API_KEY))) {
    return reply({ error: "Hevy integration is not configured" }, 503);
  }
  if (needs.db && typeof env.DB?.prepare !== "function") return reply({ error: "Cloudflare D1 is not configured" }, 503);

  const parsed = needs.json ? await readJsonBody(request) : {};
  if (parsed.error) return reply({ error: parsed.error }, parsed.status);
  const send = ({ body, status }) => reply(body, status);

  try {
    if (route === "routine") return send(await showRoutine(env, url.searchParams.get("id"), helpers));
    if (route === "routine/replace") return send(await replaceExercise(env, parsed.value));
    if (route === "saved/sync") return send(await syncSaved(env.DB, ownerId, parsed.value));
    if (route === "workout/save") return send(await saveWorkout(env.DB, ownerId, parsed.value));
    if (route === "workout/delete") return send(await deleteWorkout(env.DB, ownerId, parsed.value));
    if (route === "workout/create") return send(await createWorkout(env, parsed.value));
    if (route === "catalog") return reply(await listCatalog(env.DB, ownerId));
    if (route === "catalog/sync") return reply({ sync: await syncCatalog(env, ownerId, url.searchParams.get("force") === "1") });
    if (route === "catalog/create") return send(await createExercise(env, ownerId, parsed.value));
    if (route === "sync") return reply({ sync: await runStep(env, ownerId, helpers) });
    if (route === "routines") {
      const page = parseBoundedInteger(url.searchParams.get("page"), 1, 1, 100);
      return page === null ? reply({ error: "Invalid parameters" }, 400) : reply(await listRoutines(env, page, helpers));
    }
    if (route === "exercises") return reply(await listExercises(env.DB, ownerId));
    if (route === "exercise") {
      const id = url.searchParams.get("id");
      return !id || id.length > 200 ? reply({ error: "Invalid parameters" }, 400) : reply(await listSessions(env.DB, ownerId, id));
    }
    const limit = parseBoundedInteger(url.searchParams.get("limit"), 20, 1, MAX_LIST);
    const before = parseCursor(url.searchParams.get("before"));
    if (limit === null || before === null) return reply({ error: "Invalid parameters" }, 400);
    const page = await listWorkouts(env.DB, ownerId, limit, before);
    return reply(hevy ? page : { ...page, sync: { ...page.sync, done: true } });
  } catch (error) {
    if (error instanceof HevyError) return reply({ error: "Hevy service request failed" }, 502);
    // Sem a migração 0003 as tabelas não existem: o app volta a usar /api/workouts.
    return reply({ error: "Apply the training history D1 migration" }, 503);
  }
}

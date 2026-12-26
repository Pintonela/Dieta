/** Treino feito no app, gravado no Hevy. Especificação: POST /v1/workouts em https://developers.hevy.com/docs (consultada em 24/12/2026). */
import { hevyGet, HevyError, hevySend, isRecord, OWN_SOURCE } from "./training.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const KINDS = new Set(["normal", "warmup", "dropset", "failure"]);
/** No banco do Norbi, também a série back-off, mais leve depois das pesadas. */
const OWN_KINDS = new Set([...KINDS, "backoff"]);
/** Valores de esforço (RPE) que o Hevy aceita. */
const EFFORTS = new Set([6, 7, 7.5, 8, 8.5, 9, 9.5, 10]);
const isId = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const within = (value, max) => value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max);
const whole = (value, max) => within(value, max) && (value === null || Number.isInteger(value));

function parseSet(set) {
  if (!isRecord(set) || !KINDS.has(set.type)) return null;
  const { type, weightKg, reps, distanceMeters, durationSeconds, rpe = null } = set;
  if (!within(weightKg, 2000) || !whole(reps, 10000) || !whole(distanceMeters, 1000000) || !whole(durationSeconds, 86400)) return null;
  if (rpe !== null && !EFFORTS.has(rpe)) return null;
  if (reps === null && distanceMeters === null && durationSeconds === null) return null;
  return { type, weight_kg: weightKg, reps, distance_meters: distanceMeters, duration_seconds: durationSeconds, ...(rpe === null ? {} : { rpe }) };
}

function parseWorkout(body, now) {
  if (!isRecord(body) || typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 100 || /[\r\n]/.test(body.title)) return null;
  if (typeof body.isPrivate !== "boolean" || typeof body.startTime !== "string" || typeof body.endTime !== "string") return null;
  const [start, end] = [Date.parse(body.startTime), Date.parse(body.endTime)];
  if (!(start < end) || end - start > DAY_MS || end > now + 5 * 60_000) return null;
  if (!Array.isArray(body.exercises) || !body.exercises.length || body.exercises.length > 60) return null;
  const exercises = [];
  for (const exercise of body.exercises) {
    if (!isRecord(exercise) || !isId(exercise.templateId) || !Array.isArray(exercise.sets) || !exercise.sets.length || exercise.sets.length > 100) return null;
    const sets = exercise.sets.map(parseSet);
    if (sets.includes(null)) return null;
    exercises.push({ exercise_template_id: exercise.templateId, superset_id: null, sets });
  }
  return { title: body.title.trim(), start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(), is_private: body.isPrivate, exercises };
}

const second = (time) => Math.floor(Date.parse(time) / 1000);

/**
 * Um POST por pedido. Antes dele, procura no Hevy um treino com o mesmo início: se a resposta da tentativa
 * anterior se perdeu, repetir não cria outro. Sem conseguir conferir, não envia.
 */
export async function createWorkout(env, body) {
  const workout = parseWorkout(body, Date.now());
  if (!workout) return { status: 400, body: { error: "Invalid workout" } };
  const recent = await hevyGet(env, "/workouts", { page: 1, pageSize: 10 });
  if (recent !== null && !Array.isArray(recent?.workouts)) throw new HevyError();
  if (recent?.workouts.some((entry) => isRecord(entry) && second(entry.start_time) === second(workout.start_time))) return { status: 200, body: { saved: true } };
  const result = await hevySend(env, "POST", "/workouts", { workout });
  if (result >= 200 && result < 300) return { status: 200, body: { saved: true } };
  // Chave vencida, limite de pedidos e demora não são recusa do treino: dá para tentar de novo.
  return result >= 400 && result < 500 && ![401, 403, 408, 429].includes(result)
    ? { status: 422, body: { error: "Hevy rejected the workout", code: "rejected" } }
    : { status: 502, body: { error: "Workout result is unknown", code: "unknown" } };
}

/** Título, exercício e séries no mesmo formato do histórico que veio do Hevy, para as telas lerem os dois juntos. */
function parseOwnWorkout(body, now) {
  if (!isRecord(body) || typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 100) return null;
  if (typeof body.startTime !== "string" || typeof body.endTime !== "string") return null;
  const [start, end] = [Date.parse(body.startTime), Date.parse(body.endTime)];
  if (!(start > 0 && start < end) || end - start > DAY_MS || end > now + DAY_MS) return null;
  if (!Array.isArray(body.exercises) || !body.exercises.length || body.exercises.length > 60) return null;
  const exercises = [];
  for (const exercise of body.exercises) {
    // O id é o do Hevy, o da lista aberta ("aberta:…") ou o próprio nome, em exercício antigo que veio sem código.
    if (!isRecord(exercise) || typeof exercise.templateId !== "string" || !exercise.templateId.trim() || exercise.templateId.length > 120) return null;
    if (typeof exercise.title !== "string" || !exercise.title.trim() || exercise.title.trim().length > 120) return null;
    if (!Array.isArray(exercise.sets) || !exercise.sets.length || exercise.sets.length > 100) return null;
    const { zone = null } = exercise;
    if (zone !== null && !(Number.isInteger(zone) && zone >= 1 && zone <= 5)) return null;
    const setDetails = [];
    for (const set of exercise.sets) {
      if (!isRecord(set) || !OWN_KINDS.has(set.type)) return null;
      const { type, weightKg = null, reps = null, distanceMeters = null, durationSeconds = null, rpe = null } = set;
      if (!within(weightKg, 2000) || !whole(reps, 10000) || !whole(distanceMeters, 1000000) || !whole(durationSeconds, 86400) || !within(rpe, 10)) return null;
      if (reps === null && distanceMeters === null && durationSeconds === null) return null;
      setDetails.push({ type, weightKg, reps, distanceMeters, durationSeconds, rpe });
    }
    exercises.push({ title: exercise.title.trim(), sets: setDetails.length, setDetails, templateId: exercise.templateId, ...(zone === null ? {} : { zone }) });
  }
  return { id: `norbi-${start}`, title: body.title.trim(), startTime: new Date(start).toISOString(), durationSeconds: Math.round((end - start) / 1000), exercises };
}

/**
 * Guarda no banco do Norbi. O id vem do início do treino: repetir o envio atualiza o mesmo treino, nunca cria outro.
 * Se ele já entrou pelo Hevy (tentativa antiga cuja resposta se perdeu), não guarda de novo.
 */
export async function saveWorkout(db, ownerId, body) {
  const workout = parseOwnWorkout(body, Date.now());
  if (!workout) return { status: 400, body: { error: "Invalid workout" } };
  const known = await db.prepare(
    `SELECT 1 AS found FROM training_workouts WHERE owner_id = ?1 AND source <> ?2 AND deleted_at IS NULL
       AND start_time >= ?3 AND start_time < ?4 LIMIT 1`,
  ).bind(ownerId, OWN_SOURCE, ...secondOf(workout.startTime)).first();
  if (known) return { status: 200, body: { saved: true } };
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO training_workouts (owner_id, source, workout_id, title, start_time, duration_seconds, exercises_json, source_updated_at, deleted_at, saved_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?8)
     ON CONFLICT(owner_id, source, workout_id) DO UPDATE SET title = excluded.title, duration_seconds = excluded.duration_seconds,
       exercises_json = excluded.exercises_json, source_updated_at = excluded.source_updated_at, deleted_at = NULL, saved_at = excluded.saved_at`,
  ).bind(ownerId, OWN_SOURCE, workout.id, workout.title, workout.startTime, workout.durationSeconds, JSON.stringify(workout.exercises), now).run();
  return { status: 200, body: { saved: true } };
}

/** O segundo em que o treino começou, como intervalo de texto: o Hevy não guarda os milissegundos. */
const secondOf = (time) => {
  const start = second(time) * 1000;
  return [new Date(start).toISOString(), new Date(start + 1000).toISOString()];
};

/** Só apaga treino guardado pelo Norbi. A linha fica no banco, escondida, com a data. */
export async function deleteWorkout(db, ownerId, body) {
  if (!isRecord(body) || typeof body.id !== "string" || !/^norbi-\d{1,16}$/.test(body.id)) return { status: 400, body: { error: "Invalid workout" } };
  await db.prepare("UPDATE training_workouts SET deleted_at = ?4 WHERE owner_id = ?1 AND source = ?2 AND workout_id = ?3 AND deleted_at IS NULL")
    .bind(ownerId, OWN_SOURCE, body.id, new Date().toISOString()).run();
  return { status: 200, body: { deleted: true } };
}

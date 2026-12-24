/** Treino feito no app, gravado no Hevy. Especificação: POST /v1/workouts em https://developers.hevy.com/docs (consultada em 24/12/2026). */
import { hevyGet, HevyError, hevySend, isRecord } from "./training.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const KINDS = new Set(["normal", "warmup", "dropset", "failure"]);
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

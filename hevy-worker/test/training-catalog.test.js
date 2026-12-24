import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import worker from "../src/index.js";
import { createTrainingDatabase } from "../test-support/d1-sqlite.js";

const app = "https://dieta-hevy-proxy.example.workers.dev";
const baseEnv = { ALLOWED_ORIGIN: "https://pintonela.github.io", ALLOWED_EMAIL: "owner@example.com", HEVY_API_KEY: "mock-secret" };
const owner = { access: { getIdentity: async () => ({ email: "owner@example.com" }) } };
const originalFetch = globalThis.fetch;
const originalError = console.error;
beforeEach(() => { console.error = () => {}; });
afterEach(() => {
  globalThis.fetch = originalFetch;
  console.error = originalError;
});

async function call(env, path, body, { origin = app, ctx = owner, type = "application/json" } = {}) {
  const post = body !== undefined || path.startsWith("catalog/sync");
  const response = await worker.fetch(new Request(`${app}/api/training/${path}`, {
    method: post ? "POST" : "GET",
    headers: { ...(post && origin ? { Origin: origin } : {}), ...(body === undefined ? {} : { "Content-Type": type }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env, ctx);
  return { status: response.status, body: await response.json() };
}

const template = (index, extra = {}) => ({ id: `T${String(index).padStart(3, "0")}`, title: `Exercício ${index}`, type: "weight_reps",
  primary_muscle_group: "chest", secondary_muscle_groups: ["triceps"], equipment: "barbell", is_custom: false, thumbnail_url: `https://img.example/${index}.png`, ...extra });
const routine = () => ({ id: "r1", title: "Peito", folder_id: 7, updated_at: "2026-12-01T10:00:00Z", created_at: "2026-11-01T10:00:00Z", exercises: [
  { index: 0, title: "Supino", exercise_template_id: "T001", superset_id: 2, rest_seconds: 90, notes: "Devagar", pinned_notes: [{ id: "n1", content: "Devagar", created_at: "2026-11-01T10:00:00Z" }],
    sets: [{ index: 0, type: "warmup", weight_kg: 20.5, reps: 12, rep_range: null, distance_meters: null, duration_seconds: null, custom_metric: null },
      { index: 1, type: "normal", weight_kg: 60, reps: null, rep_range: { start: 8, end: 12 }, distance_meters: null, duration_seconds: null, custom_metric: 4 }] },
  { index: 1, title: "Prancha", exercise_template_id: "T002", superset_id: null, rest_seconds: null, notes: "Só texto", sets: [{ index: 0, type: "normal", duration_seconds: 60 }] },
] });

/** Hevy inventado. `write` decide o que acontece com cada gravação. */
function fakeHevy({ templates = [], routines = [routine()] } = {}) {
  const hevy = { workouts: [], templates, routines, reads: [], writes: [], write: () => 200 };
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://api.hevyapp.com");
    assert.equal(options.headers["api-key"], "mock-secret");
    if ((options.method ?? "GET") !== "GET") {
      hevy.writes.push({ method: options.method, path: url.pathname, body: JSON.parse(options.body) });
      const status = hevy.write(hevy.writes.at(-1));
      if (!status) throw new TypeError("rede");
      return Response.json(status === 200 ? { id: 1 } : { error: "SEGREDO" }, { status });
    }
    hevy.reads.push(url);
    const single = /^\/v1\/routines\/(.+)$/.exec(url.pathname);
    if (single) {
      const found = hevy.routines.find(({ id }) => id === single[1]);
      return found ? Response.json({ routine: found }) : new Response("", { status: 404 });
    }
    const [page, size] = [Number(url.searchParams.get("page")), Number(url.searchParams.get("pageSize"))];
    assert.ok(size <= 100);
    if (url.pathname === "/v1/workouts") return Response.json({ page, page_count: 1, workouts: hevy.workouts });
    return Response.json({ page, page_count: Math.max(1, Math.ceil(hevy.templates.length / size)), exercise_templates: hevy.templates.slice((page - 1) * size, page * size) });
  };
  return hevy;
}

async function database(t) {
  const DB = await createTrainingDatabase();
  if (!DB) t.skip("este Node não traz o SQLite (precisa do 22.13 ou mais novo)");
  return DB && { ...baseEnv, DB };
}
async function syncCatalog(env, query = "") {
  for (let step = 1; step <= 20; step += 1) {
    const { status, body } = await call(env, `catalog/sync${query}`);
    assert.equal(status, 200);
    if (body.sync.done) return step;
    query = "";
  }
  throw new Error("O catálogo não terminou");
}
const creation = (extra = {}) => ({ requestId: "pedido-0000000000001", title: "Remada da casa", type: "weight_reps", muscle: "lats", equipment: "machine", otherMuscles: ["biceps", "lats"], ...extra });

test("as escritas exigem Access, origem do app e JSON, e nada chega ao Hevy sem isso", async () => {
  const hevy = fakeHevy();
  const env = { ...baseEnv, DB: { prepare: () => { throw new Error("no such table"); } } };
  for (const path of ["catalog/create", "routine/replace", "workout/create"]) {
    assert.equal((await call(env, path, {}, { ctx: {} })).status, 401);
    assert.equal((await call(env, path, {}, { ctx: { access: { getIdentity: async () => ({ email: "outra@example.com" }) } } })).status, 403);
    assert.equal((await call(env, path, {}, { origin: "https://attacker.example" })).status, 403);
    assert.equal((await call(env, path, {}, { origin: null })).status, 403);
    assert.equal((await call(env, path, {}, { type: "text/plain" })).status, 415);
    assert.equal((await call(env, path)).status, 405);
    assert.equal((await call(env, path, {})).status, 400);
  }
  // Sem a tabela de pedidos não há como evitar repetição: não envia.
  assert.equal((await call(env, "catalog/create", creation())).status, 503);
  assert.equal((await call(env, "catalog")).status, 503);
  assert.deepEqual([hevy.reads.length, hevy.writes.length], [0, 0]);
});

test("grava o treino uma vez só e recusa o que não faz sentido", async () => {
  const hevy = fakeHevy();
  const start = new Date(Date.now() - 3_600_000);
  const workout = (extra = {}) => ({ title: "PUSH", startTime: start.toISOString(), endTime: new Date().toISOString(), isPrivate: true,
    exercises: [{ templateId: "T001", sets: [{ type: "normal", weightKg: 62.5, reps: 8, distanceMeters: null, durationSeconds: null }] }], ...extra });
  const sets = (set) => ({ exercises: [{ templateId: "T001", sets: [{ ...workout().exercises[0].sets[0], ...set }] }] });
  for (const wrong of [{ title: " " }, { isPrivate: undefined }, { endTime: start.toISOString() }, { endTime: new Date(Date.now() + 3_600_000).toISOString() },
    { startTime: new Date(Date.now() - 30 * 3_600_000).toISOString() }, { exercises: [] }, sets({ reps: 8.5 }), sets({ reps: null }), sets({ weightKg: -1 }), sets({ type: "outro" })]) {
    assert.equal((await call(baseEnv, "workout/create", workout(wrong))).status, 400, JSON.stringify(wrong));
  }
  assert.deepEqual([hevy.reads.length, hevy.writes.length], [0, 0]);

  hevy.write = () => 201;
  const sent = workout();
  assert.deepEqual(await call(baseEnv, "workout/create", sent), { status: 200, body: { saved: true } });
  assert.deepEqual(hevy.writes, [{ method: "POST", path: "/v1/workouts", body: { workout: { title: "PUSH", start_time: sent.startTime, end_time: sent.endTime, is_private: true,
    exercises: [{ exercise_template_id: "T001", superset_id: null, sets: [{ type: "normal", weight_kg: 62.5, reps: 8, distance_meters: null, duration_seconds: null }] }] } } }]);

  // A nota de esforço só vai quando existe, e só nos valores que o Hevy aceita.
  const rated = (rpe) => ({ ...sent, exercises: sent.exercises.map((exercise) => ({ ...exercise, sets: exercise.sets.map((set) => ({ ...set, rpe })) })) });
  hevy.writes.length = 0;
  assert.equal((await call(baseEnv, "workout/create", rated(8.5))).status, 200);
  assert.equal(hevy.writes[0].body.workout.exercises[0].sets[0].rpe, 8.5);
  for (const rpe of [5, 8.2, 11, "9"]) assert.equal((await call(baseEnv, "workout/create", rated(rpe))).status, 400, String(rpe));

  // A resposta se perdeu, mas o Hevy guardou: a nova tentativa não manda outro.
  hevy.write = ({ body }) => { hevy.workouts.push({ ...body.workout, start_time: body.workout.start_time.replace(/\.\d+Z$/, "+00:00") }); return 0; };
  assert.equal((await call(baseEnv, "workout/create", sent)).body.code, "unknown");
  assert.deepEqual(await call(baseEnv, "workout/create", sent), { status: 200, body: { saved: true } });
  assert.equal(hevy.writes.length, 2);
  hevy.workouts = [];
  hevy.write = () => 400;
  assert.equal((await call(baseEnv, "workout/create", sent)).body.code, "rejected");
  for (const status of [401, 403, 429]) {
    hevy.write = () => status;
    assert.equal((await call(baseEnv, "workout/create", sent)).body.code, "unknown", String(status));
  }
  hevy.writes.length = 3;
  // Sem conseguir conferir, não envia.
  hevy.workouts = null;
  assert.equal((await call(baseEnv, "workout/create", sent)).status, 502);
  assert.equal(hevy.writes.length, 3);
});

test("guarda o catálogo inteiro, relê só quando pedido e tira o que saiu do Hevy", async (t) => {
  const env = await database(t);
  if (!env) return;
  const hevy = fakeHevy({ templates: Array.from({ length: 450 }, (_, index) => template(index)) });
  hevy.templates[3] = template(3, { is_custom: true, thumbnail_url: null, equipment: undefined, secondary_muscle_groups: null });
  hevy.templates[4] = template(4, { thumbnail_url: "javascript:alert(1)" });
  hevy.templates[5] = { id: 9 };
  assert.equal(await syncCatalog(env), 3);
  assert.equal(hevy.reads.length, 5);
  const { exercises, syncedAt } = (await call(env, "catalog")).body;
  assert.equal(exercises.length, 449);
  assert.ok(Date.parse(syncedAt));
  const by = (id) => exercises.find((entry) => entry.id === id);
  assert.deepEqual(by("T001"), { id: "T001", title: "Exercício 1", custom: false, type: "weight_reps", muscle: "chest", otherMuscles: ["triceps"], equipment: "barbell", image: "https://img.example/1.png" });
  assert.deepEqual([by("T003").custom, by("T003").image, by("T003").equipment, by("T003").otherMuscles, by("T004").image], [true, null, null, [], null]);
  await syncCatalog(env);
  assert.equal(hevy.reads.length, 5);
  hevy.templates.splice(10, 1);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await syncCatalog(env, "?force=1");
  assert.equal(hevy.reads.length, 10);
  assert.equal((await call(env, "catalog")).body.exercises.length, 448);
});

test("cria o exercício uma vez e o mesmo pedido não manda outro", async (t) => {
  const env = await database(t);
  if (!env) return;
  const hevy = fakeHevy({ templates: [template(1)] });
  await syncCatalog(env);
  assert.deepEqual(await call(env, "catalog/create", creation()), { status: 200, body: { created: true } });
  assert.deepEqual(hevy.writes, [{ method: "POST", path: "/v1/exercise_templates", body: { exercise: {
    title: "Remada da casa", exercise_type: "weight_reps", equipment_category: "machine", muscle_group: "lats", other_muscles: ["biceps"] } } }]);
  assert.equal((await call(env, "catalog/create", creation())).status, 200);
  assert.equal((await call(env, "catalog/create", creation({ requestId: "pedido-0000000000002" }))).body.code, "unknown");
  hevy.templates.push(template(2, { title: "Remada da casa", is_custom: true }));
  await syncCatalog(env);
  assert.equal((await call(env, "catalog")).body.exercises.length, 2);
  assert.equal((await call(env, "catalog/create", creation({ requestId: "pedido-0000000000003", title: " remada  da CASA" }))).body.code, "exists");
  assert.equal(hevy.writes.length, 1);
});

test("resposta perdida não repete o envio e a leitura do catálogo descobre o que houve", async (t) => {
  const env = await database(t);
  if (!env) return;
  const hevy = fakeHevy({ templates: [template(1)] });
  hevy.write = () => 0;
  assert.deepEqual([(await call(env, "catalog/create", creation())).body.code, (await call(env, "catalog/create", creation())).body.code], ["unknown", "unknown"]);
  assert.equal((await call(env, "catalog/create", creation({ requestId: "pedido-0000000000002" }))).body.code, "unknown");
  assert.equal(hevy.writes.length, 1);
  // Recente demais para dizer que não foi criado.
  await syncCatalog(env);
  assert.equal((await call(env, "catalog/create", creation())).body.code, "unknown");
  env.DB.sqlite.exec("UPDATE training_creations SET created_at = '2026-01-01T00:00:00.000Z'");
  await syncCatalog(env, "?force=1");
  hevy.write = () => 200;
  assert.equal((await call(env, "catalog/create", creation())).status, 200);
  assert.equal(hevy.writes.length, 2);
  // Outro caso: a resposta se perdeu, mas o exercício existe.
  hevy.write = () => 500;
  const other = creation({ requestId: "pedido-0000000000009", title: "Outro" });
  assert.equal((await call(env, "catalog/create", other)).body.code, "unknown");
  hevy.templates.push(template(8, { title: "Outro", is_custom: true }));
  await syncCatalog(env);
  assert.equal((await call(env, "catalog/create", other)).status, 200);
  assert.equal(hevy.writes.length, 3);
});

test("dois toques ao mesmo tempo mandam um pedido só; recusa e limite são explicados", async (t) => {
  const env = await database(t);
  if (!env) return;
  const hevy = fakeHevy();
  await Promise.all([1, 2, 3].map((index) => call(env, "catalog/create", creation({ requestId: `pedido-000000000000${index}` }))));
  assert.equal(hevy.writes.length, 1);
  hevy.write = () => 403;
  const limited = await call(env, "catalog/create", creation({ requestId: "pedido-0000000000007", title: "Novo" }));
  assert.deepEqual([limited.status, limited.body.code], [422, "limit"]);
  assert.doesNotMatch(JSON.stringify(limited.body), /SEGREDO/);
  hevy.write = () => 200;
  assert.equal((await call(env, "catalog/create", creation({ requestId: "pedido-0000000000007", title: "Novo" }))).status, 200);
  for (const wrong of [{ title: " " }, { type: "peso" }, { muscle: "peito" }, { equipment: null }, { otherMuscles: ["x"] }, { requestId: "1" }]) {
    assert.equal((await call(env, "catalog/create", creation(wrong))).status, 400);
  }
  assert.equal(hevy.writes.length, 3);
});

const replacement = (fingerprint, extra = {}) => ({ routineId: "r1", fingerprint, index: 0, from: "T001", to: "T009", acceptLosses: false, ...extra });

test("substitui só o exercício e preserva todo o resto da rotina", async () => {
  const hevy = fakeHevy();
  const shown = await call(baseEnv, "routine?id=r1");
  assert.equal(shown.status, 200);
  assert.deepEqual([shown.body.losses, shown.body.routine.exercises.map(({ templateId }) => templateId)], [[], ["T001", "T002"]]);
  assert.deepEqual(await call(baseEnv, "routine/replace", replacement(shown.body.fingerprint)), { status: 200, body: { replaced: true } });
  assert.deepEqual(hevy.writes, [{ method: "PUT", path: "/v1/routines/r1", body: { routine: { title: "Peito", folder_id: 7, exercises: [
    { exercise_template_id: "T009", superset_id: 2, rest_seconds: 90, pinned_notes: [{ content: "Devagar" }], sets: [
      { type: "warmup", weight_kg: 20.5, reps: 12, distance_meters: null, duration_seconds: null, custom_metric: null, rep_range: null },
      { type: "normal", weight_kg: 60, reps: null, distance_meters: null, duration_seconds: null, custom_metric: 4, rep_range: { start: 8, end: 12 } }] },
    { exercise_template_id: "T002", superset_id: null, rest_seconds: null, notes: "Só texto", sets: [{ type: "normal", duration_seconds: 60 }] },
  ] } } }]);
});

test("recusa quando a rotina mudou, sumiu ou perderia dado sem aviso", async () => {
  const hevy = fakeHevy();
  const { fingerprint } = (await call(baseEnv, "routine?id=r1")).body;
  assert.equal((await call(baseEnv, "routine/replace", replacement(fingerprint, { index: 1 }))).body.code, "changed");
  hevy.routines[0].exercises[1].sets.push({ type: "normal", duration_seconds: 30 });
  assert.equal((await call(baseEnv, "routine/replace", replacement(fingerprint))).body.code, "changed");
  hevy.routines[0].exercises[0].tempo = "3-1-1";
  hevy.routines[0].exercises[1].sets[0].distance_meters = 10.5;
  const lossy = (await call(baseEnv, "routine?id=r1")).body;
  assert.deepEqual(lossy.losses, ["campo do exercício: tempo", "casas decimais da distância"]);
  assert.equal((await call(baseEnv, "routine/replace", replacement(lossy.fingerprint))).body.code, "losses");
  assert.equal(hevy.writes.length, 0);
  assert.equal((await call(baseEnv, "routine/replace", replacement(lossy.fingerprint, { acceptLosses: true }))).status, 200);
  hevy.write = () => 0;
  assert.equal((await call(baseEnv, "routine/replace", replacement(lossy.fingerprint, { acceptLosses: true }))).body.code, "unknown");
  assert.equal(hevy.writes.length, 2);
  hevy.routines = [];
  assert.equal((await call(baseEnv, "routine?id=r1")).body.code, "gone");
  assert.equal((await call(baseEnv, "routine/replace", replacement(fingerprint))).body.code, "changed");
  assert.equal((await call(baseEnv, "routine?id=../x")).status, 400);
});

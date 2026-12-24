import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import worker from "../src/index.js";
import { createTrainingDatabase } from "../test-support/d1-sqlite.js";

const site = "https://pintonela.github.io";
const app = "https://dieta-hevy-proxy.example.workers.dev";
const baseEnv = { ALLOWED_ORIGIN: site, ALLOWED_EMAIL: "owner@example.com", HEVY_API_KEY: "mock-secret" };
const as = (email) => ({ access: { getIdentity: async () => ({ email }) } });
const owner = as("owner@example.com");
const originalFetch = globalThis.fetch;
const originalError = console.error;
beforeEach(() => { console.error = () => {}; });
afterEach(() => {
  globalThis.fetch = originalFetch;
  console.error = originalError;
});

const call = async (env, path, { method = path.includes("/sync") ? "POST" : "GET", origin = method === "GET" ? null : app, ctx = owner } = {}) => {
  const response = await worker.fetch(new Request(app + path, { method, headers: origin ? { Origin: origin } : {} }), env, ctx);
  return { status: response.status, headers: response.headers, body: response.status === 204 ? null : await response.json() };
};

const minute = (index) => new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString();
const workout = (index, extra = {}) => ({
  id: `w${index}`, title: `Treino ${index}`, start_time: minute(index), end_time: minute(index + 30), updated_at: minute(index),
  description: "SEGREDO", media: [{ url: "SEGREDO" }],
  exercises: [{ title: "Supino", exercise_template_id: "ABC", notes: "SEGREDO", sets: [{ type: "normal", weight_kg: index, reps: 10 }] }],
  ...extra,
});

/** Hevy inventado com o limite oficial: mais de 10 por página é recusado e página além do fim é 404. */
function fakeHevy(initial) {
  const hevy = { workouts: initial, events: [], routines: [], calls: [], fail: () => false };
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    hevy.calls.push(url);
    assert.equal(url.origin, "https://api.hevyapp.com");
    assert.equal(options.headers["api-key"], "mock-secret");
    assert.equal(options.redirect, "manual");
    if (hevy.fail(url)) return new Response("SEGREDO", { status: 500 });
    if (url.pathname === "/v1/workouts/count") return Response.json({ workout_count: hevy.workouts.length });
    const [page, size] = [Number(url.searchParams.get("page")), Number(url.searchParams.get("pageSize"))];
    if (size > 10) return new Response("", { status: 400 });
    const [name, list] = url.pathname === "/v1/workouts" ? ["workouts", [...hevy.workouts].sort((a, b) => b.start_time.localeCompare(a.start_time))]
      : url.pathname === "/v1/workouts/events" ? ["events", hevy.events] : ["routines", hevy.routines];
    const pageCount = Math.max(1, Math.ceil(list.length / size));
    if (page > pageCount) return new Response("", { status: 404 });
    return Response.json({ page, page_count: pageCount, [name]: list.slice((page - 1) * size, page * size) });
  };
  return hevy;
}

async function setup(t, workouts) {
  const DB = await createTrainingDatabase();
  if (!DB) {
    t.skip("este Node não traz o SQLite (precisa do 22.13 ou mais novo)");
    return null;
  }
  return { env: { ...baseEnv, DB }, hevy: fakeHevy(workouts), DB };
}

async function syncAll(env) {
  for (let step = 1; step <= 50; step += 1) {
    const { status, body } = await call(env, "/api/training/sync");
    assert.equal(status, 200);
    if (body.sync.done) return { steps: step, sync: body.sync };
  }
  throw new Error("A sincronização não terminou");
}
const range = (count, from = 0) => Array.from({ length: count }, (_, index) => workout(from + index));
const ids = async (env) => (await call(env, "/api/training/workouts?limit=50")).body.workouts.map(({ id }) => id);

test("as rotas de treino exigem Access, e-mail permitido, método e origem certos", async () => {
  const hevy = fakeHevy([]);
  const paths = ["/api/training/sync", "/api/training/workouts", "/api/training/exercises", "/api/training/exercise?id=a", "/api/training/routines"];
  for (const path of paths) {
    assert.equal((await call(baseEnv, path, { ctx: {} })).status, 401);
    assert.equal((await call(baseEnv, path, { ctx: as("outra@example.com") })).status, 403);
    assert.equal((await call(baseEnv, path, { origin: "https://attacker.example" })).status, 403);
    assert.equal((await call(baseEnv, path, { method: "PUT" })).status, 405);
  }
  assert.equal((await call(baseEnv, "/api/training/sync", { method: "GET" })).status, 405);
  assert.equal((await call(baseEnv, "/api/training/sync", { origin: null, method: "POST" })).status, 403);
  assert.equal((await call(baseEnv, "/api/training/outra")).status, 404);
  const preflight = await call(baseEnv, "/api/training/sync", { method: "OPTIONS", origin: site });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), site);
  assert.equal(hevy.calls.length, 0);
});

test("sem a migração o histórico responde 503 e /api/workouts continua igual", async () => {
  fakeHevy([workout(1)]);
  const missing = () => ({ bind: missing, first: async () => { throw new Error("no such table: training_sync"); }, all: async () => { throw new Error("no such table"); } });
  for (const env of [baseEnv, { ...baseEnv, DB: { prepare: missing } }]) {
    for (const path of ["sync", "workouts", "exercises", "exercise?id=a"]) assert.equal((await call(env, `/api/training/${path}`)).status, 503);
    const { status, body } = await call(env, "/api/workouts?page=1&pageSize=5");
    assert.equal(status, 200);
    assert.deepEqual(body, { workouts: [{ id: "w1", startTime: minute(1), title: "Treino 1", durationSeconds: 1800, exercises: [
      { title: "Supino", sets: 1, setDetails: [{ type: "normal", weightKg: 1, reps: 10, distanceMeters: null, durationSeconds: null, rpe: null }] },
    ] }] });
  }
});

test("rotinas vêm direto do Hevy, sem banco e sem anotações", async () => {
  const hevy = fakeHevy([]);
  hevy.routines = Array.from({ length: 11 }, (_, index) => ({ id: `r${index}`, title: ` Rotina ${index}`, updated_at: "2026-12-01T10:00:00Z", exercises: [
    { title: "Supino", rest_seconds: 90, notes: "SEGREDO", sets: [{ type: "normal", weight_kg: 60, reps: null, rep_range: { start: 8, end: 12 } }, { type: "normal", reps: 10 }] },
    { title: "Prancha", rest_seconds: null },
  ] }));
  const { status, body } = await call(baseEnv, "/api/training/routines");
  assert.equal(status, 200);
  assert.equal(body.more, true);
  assert.equal(body.routines.length, 10);
  assert.doesNotMatch(JSON.stringify(body), /SEGREDO/);
  const none = { weightKg: null, reps: null, distanceMeters: null, durationSeconds: null, repsFrom: null, repsTo: null };
  assert.deepEqual(body.routines[0], { id: "r0", title: "Rotina 0", updatedAt: "2026-12-01T10:00:00.000Z", exercises: [
    { templateId: null, title: "Supino", restSeconds: 90, sets: [{ ...none, type: "normal", weightKg: 60, repsFrom: 8, repsTo: 12 }, { ...none, type: "normal", reps: 10 }] },
    { templateId: null, title: "Prancha", restSeconds: null, sets: null },
  ] });
  assert.deepEqual([(await call(baseEnv, "/api/training/routines?page=2")).body.routines.length, (await call(baseEnv, "/api/training/routines?page=2")).body.more], [1, false]);
  assert.equal((await call(baseEnv, "/api/training/routines?page=0")).status, 400);
  hevy.fail = () => true;
  const failed = await call(baseEnv, "/api/training/routines");
  assert.equal(failed.status, 502);
  assert.doesNotMatch(JSON.stringify(failed.body), /SEGREDO|mock/);
});

test("importa o histórico inteiro em lotes pequenos, sem duplicar nem guardar o que não precisa", async (t) => {
  const setupResult = await setup(t, range(47));
  if (!setupResult) return;
  const { env, hevy, DB } = setupResult;
  const first = await call(env, "/api/training/sync");
  assert.deepEqual([first.body.sync.done, first.body.sync.stored, first.body.sync.expected], [false, 20, 47]);
  assert.ok(hevy.calls.length <= 4);
  assert.equal((await ids(env))[0], "w46");
  const { sync } = await syncAll(env);
  assert.deepEqual([sync.stored, sync.expected, typeof sync.syncedAt], [47, 47, "string"]);
  assert.equal(new Set(await ids(env)).size, 47);
  await syncAll(env);
  assert.equal(DB.sqlite.prepare("SELECT COUNT(*) AS n FROM training_workouts").get().n, 47);
  const rows = DB.sqlite.prepare("SELECT * FROM training_workouts").all();
  assert.doesNotMatch(JSON.stringify(rows), /SEGREDO|owner@example/);
  assert.ok(rows.every((row) => row.source === "hevy"));
  assert.ok(hevy.calls.every((url) => url.pathname.endsWith("/count") || url.searchParams.get("pageSize") === "10"));
});

test("retoma de onde parou depois de uma falha do Hevy", async (t) => {
  const setupResult = await setup(t, range(45));
  if (!setupResult) return;
  const { env, hevy } = setupResult;
  hevy.fail = (url) => url.searchParams.get("page") === "2";
  assert.equal((await call(env, "/api/training/sync")).status, 502);
  assert.equal((await ids(env)).length, 10);
  hevy.fail = () => false;
  hevy.calls.length = 0;
  await syncAll(env);
  assert.equal(hevy.calls[0].searchParams.get("page"), "2");
  assert.equal((await ids(env)).length, 45);
});

test("aplica alterações, treinos novos e exclusões pelos eventos", async (t) => {
  const setupResult = await setup(t, range(12));
  if (!setupResult) return;
  const { env, hevy, DB } = setupResult;
  await syncAll(env);
  const later = "2027-01-01T00:00:00Z";
  hevy.workouts = [...range(12).filter(({ id }) => id !== "w3" && id !== "w5"), workout(50)];
  // Do mais novo para o mais antigo, como o Hevy manda. O evento antigo de w5 não pode trazê-lo de volta.
  hevy.events = [
    { type: "deleted", id: "w5", deleted_at: "2027-01-02T00:00:00Z" },
    { type: "deleted", id: "nunca-visto", deleted_at: "2027-01-02T00:00:00Z" },
    { type: "updated", workout: workout(4, { title: "Editado", updated_at: later }) },
    { type: "updated", workout: workout(50) },
    ...Array.from({ length: 8 }, (_, index) => ({ type: "updated", workout: workout(index % 2) })),
    { type: "updated", workout: workout(5, { title: "Antigo", updated_at: later }) },
    { type: "updated", workout: workout(99, { id: "nunca-visto", updated_at: later }) },
    { type: "updated", workout: workout(4, { title: "Versão velha" }) },
    { type: "deleted", id: "w3", deleted_at: later },
    { type: "outro" },
  ];
  hevy.calls.length = 0;
  const { sync } = await syncAll(env);
  assert.ok(hevy.calls[0].pathname.endsWith("/events"));
  assert.ok(Date.parse(hevy.calls[0].searchParams.get("since")) < Date.now() - 23 * 3600_000);
  const listed = (await call(env, "/api/training/workouts?limit=50")).body.workouts;
  assert.deepEqual(listed.map(({ id }) => id), ["w50", "w11", "w10", "w9", "w8", "w7", "w6", "w4", "w2", "w1", "w0"]);
  assert.equal(listed.find(({ id }) => id === "w4").title, "Editado");
  assert.deepEqual([sync.stored, sync.expected], [11, 11]);
  // O registro excluído continua no banco, só escondido.
  assert.equal(DB.sqlite.prepare("SELECT title FROM training_workouts WHERE workout_id = 'w3'").get().title, "Treino 3");
});

test("refaz a importação quando falta treino, no máximo uma vez por dia", async (t) => {
  const setupResult = await setup(t, range(5));
  if (!setupResult) return;
  const { env, hevy, DB } = setupResult;
  await syncAll(env);
  hevy.workouts = range(6);
  assert.deepEqual((await call(env, "/api/training/sync")).body.sync, { ...(await call(env, "/api/training/workouts")).body.sync, done: true, stored: 5, expected: 6 });
  DB.sqlite.exec("UPDATE training_sync SET imported_at = '2026-01-01T00:00:00.000Z'");
  assert.equal((await call(env, "/api/training/sync")).body.sync.done, false);
  assert.equal((await syncAll(env)).sync.stored, 6);
});

test("dois aparelhos importando juntos não perdem nem repetem treino", async (t) => {
  const setupResult = await setup(t, range(38));
  if (!setupResult) return;
  const { env } = setupResult;
  await Promise.all([syncAll(env), syncAll(env)]);
  assert.equal((await ids(env)).length, 38);
});

test("conta vazia termina sem inventar treino e registro estranho não trava a importação", async (t) => {
  const setupResult = await setup(t, []);
  if (!setupResult) return;
  const { env, hevy } = setupResult;
  assert.deepEqual([(await syncAll(env)).sync.stored, (await call(env, "/api/training/workouts")).body.next], [0, null]);
  hevy.events = [{ type: "updated", workout: workout(1, { title: "" }) }, { type: "updated", workout: { id: "x" } }, { type: "updated" }, null];
  await syncAll(env);
  assert.deepEqual((await call(env, "/api/training/workouts")).body.workouts.map(({ title }) => title), ["Treino sem nome"]);
});

test("entrega o histórico em páginas, só do dono, e recusa parâmetros inválidos", async (t) => {
  const setupResult = await setup(t, range(25).map((entry) => ({ ...entry, start_time: minute(Math.floor(Number(entry.id.slice(1)) / 3)) })));
  if (!setupResult) return;
  const { env } = setupResult;
  await syncAll(env);
  const seen = [];
  let next = "";
  do {
    const { body } = await call(env, `/api/training/workouts?limit=4${next && `&before=${encodeURIComponent(next)}`}`);
    seen.push(...body.workouts.map(({ id }) => id));
    next = body.next;
  } while (next);
  assert.deepEqual([seen.length, new Set(seen).size], [25, 25]);
  for (const query of ["limit=0", "limit=51", "limit=1&limit=2", "before=ontem", "before=2026-01-01T00:00:00.000Z"]) {
    assert.equal((await call(env, `/api/training/workouts?${query}`)).status, 400, query);
  }
  const other = await call({ ...env, ALLOWED_EMAIL: "outra@example.com" }, "/api/training/workouts", { ctx: as("outra@example.com") });
  assert.equal(other.body.workouts.length, 0);
});

test("lista os exercícios e as sessões de cada um, sem misturar nomes nem inventar carga", async (t) => {
  const bench = (title, sets) => ({ title, exercise_template_id: "ABC", sets });
  const setupResult = await setup(t, [
    workout(1, { exercises: [bench("Bench Press", [{ weight_kg: 60, reps: 10 }]), { title: "Sem código", sets: [{ reps: 5 }] }] }),
    workout(2, { exercises: [bench("Supino", [{ weight_kg: 0, reps: 10 }]), bench("Supino", undefined)] }),
  ]);
  if (!setupResult) return;
  const { env } = setupResult;
  await syncAll(env);
  assert.deepEqual((await call(env, "/api/training/exercises")).body.exercises, [
    { id: "ABC", title: "Supino", sessions: 2, lastTime: minute(2) },
    { id: "Sem código", title: "Sem código", sessions: 1, lastTime: minute(1) },
  ]);
  const { body } = await call(env, "/api/training/exercise?id=ABC");
  assert.equal(body.title, "Supino");
  assert.deepEqual(body.sessions.map(({ workoutId, setDetails }) => [workoutId, setDetails && setDetails[0].weightKg]), [["w2", 0], ["w2", null], ["w1", 60]]);
  assert.deepEqual((await call(env, "/api/training/exercise?id=nada")).body, { title: null, more: false, sessions: [] });
  assert.equal((await call(env, "/api/training/exercise")).status, 400);
});

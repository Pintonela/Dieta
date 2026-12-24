import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "../src/index.js";
import { createTrainingDatabase } from "../test-support/d1-sqlite.js";

const app = "https://dieta-hevy-proxy.example.workers.dev";
const site = "https://pintonela.github.io";
const env = { ALLOWED_ORIGIN: site, ALLOWED_EMAIL: "dono@example.com", ALLOWED_TESTERS: "Ana@example.com, bia@example.com", HEVY_API_KEY: "segredo-do-dono" };
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const call = async (DB, email, path, body, { origin = body || path.includes("sync") ? app : null, extra = {}, method = body || path.includes("sync") ? "POST" : "GET" } = {}) => {
  const response = await worker.fetch(new Request(app + path, { method, headers: { ...(origin ? { Origin: origin } : { "Sec-Fetch-Site": "same-origin" }), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) }),
    { ...env, DB, ...extra }, { access: { getIdentity: async () => ({ email }) } });
  return { status: response.status, body: await response.json() };
};
const database = async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  DB.sqlite.exec("CREATE TABLE app_state (owner_id TEXT PRIMARY KEY, state_json TEXT, version INTEGER, updated_at TEXT)");
  return DB;
};

test("só entra quem está na lista, e o site não recebe o código da conta", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  const ana = (await call(DB, " ANA@example.com ", "/api/state")).body;
  assert.deepEqual([ana.state, ana.version, ana.hevy, ana.account.length], [null, 0, false, 16]);
  const dono = (await call(DB, "dono@example.com", "/api/state")).body;
  assert.equal(dono.hevy, true);
  assert.notEqual(dono.account, ana.account);
  assert.deepEqual((await call(DB, "dono@example.com", "/api/state", null, { origin: site })).body, { state: null, version: 0 });
  for (const email of ["x@example.com", "", "example.com", "ana@example.com,", undefined]) assert.equal((await call(DB, email, "/api/state")).status, 403, String(email));
  assert.equal((await call(DB, "ana@example.com", "/api/state", null, { extra: { ALLOWED_TESTERS: undefined } })).status, 403);
  const many = Array.from({ length: 21 }, (_, index) => `p${index}@example.com`).join(",");
  assert.equal((await call(DB, "p1@example.com", "/api/state", null, { extra: { ALLOWED_TESTERS: many } })).status, 403);
  assert.equal((await call(DB, "dono@example.com", "/api/state", null, { extra: { ALLOWED_TESTERS: many } })).status, 200);
});

test("cada conta grava e lê só o próprio estado, treino, rotina e caderno", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  const put = (email, name) => call(DB, email, "/api/state", { state: { mealsByDay: {}, name }, version: 0 }, { method: "PUT" });
  assert.equal((await put("ana@example.com", "ana")).status, 200);
  assert.equal((await put("bia@example.com", "bia")).status, 200);
  assert.equal((await call(DB, "ana@example.com", "/api/state")).body.state.name, "ana");
  assert.equal((await call(DB, "bia@example.com", "/api/state")).body.state.name, "bia");
  assert.equal((await call(DB, "dono@example.com", "/api/state")).body.state, null);

  const item = { id: "rotina-1", kind: "rotina", updatedAt: "2026-12-01T10:00:00.000Z", content: { title: "da ana" } };
  await call(DB, "ana@example.com", "/api/training/saved/sync", { items: [item], known: {} });
  const seen = async (email) => (await call(DB, email, "/api/training/saved/sync", { items: [], known: {} })).body.items.length;
  assert.deepEqual([await seen("ana@example.com"), await seen("bia@example.com"), await seen("dono@example.com")], [1, 0, 0]);
});

test("a chave do Hevy e o Drive do dono nunca servem a outra conta", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  let requests = 0;
  globalThis.fetch = async () => { requests += 1; return Response.json({}); };
  const ana = (path, body, options) => call(DB, "ana@example.com", path, body, options);
  assert.equal((await ana("/api/training/sync")).body.sync.done, true);
  assert.equal((await ana("/api/training/catalog/sync")).body.sync.done, true);
  assert.deepEqual((await ana("/api/training/routines")).body, { routines: [], more: false });
  const page = (await ana("/api/training/workouts")).body;
  assert.deepEqual([page.workouts, page.sync.done], [[], true]);
  assert.equal((await ana("/api/training/routine?id=a")).body.code, "no-hevy");
  for (const path of ["routine/replace", "workout/create", "catalog/create"]) assert.equal((await ana("/api/training/" + path, { a: 1 })).body.code, "no-hevy", path);
  assert.equal((await ana("/api/workouts")).status, 403);
  assert.equal((await ana("/api/drive/config", null, { origin: site })).status, 403);
  assert.equal(requests, 0);
});

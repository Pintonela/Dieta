import assert from "node:assert/strict";
import { test } from "node:test";
import { keepPrevious, KEPT_VERSIONS } from "../src/history.js";
import worker from "../src/index.js";
import { createTrainingDatabase } from "../test-support/d1-sqlite.js";

const app = "https://dieta-hevy-proxy.example.workers.dev";
const env = { ALLOWED_ORIGIN: "https://pintonela.github.io", ALLOWED_EMAIL: "dono@example.com", ALLOWED_TESTERS: "ana@example.com,bia@example.com" };
const call = async (DB, email, path, body, method = body ? "POST" : "GET") => {
  const response = await worker.fetch(new Request(app + path, { method, headers: body ? { Origin: app, "Content-Type": "application/json" } : { "Sec-Fetch-Site": "same-origin" }, body: body && JSON.stringify(body) }), { ...env, DB },
    { access: { getIdentity: async () => ({ email }) } });
  return { status: response.status, body: await response.json() };
};
const state = (mark) => ({ mealsByDay: { seg: [] }, checks: { [mark]: true } });
const put = (DB, email, mark, version) => call(DB, email, "/api/state", { state: state(mark), version }, "PUT");
const database = async (t, withHistory = true) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  DB.sqlite.exec("CREATE TABLE app_state (owner_id TEXT PRIMARY KEY, state_json TEXT, version INTEGER, updated_at TEXT)");
  if (!withHistory) DB.sqlite.exec("DROP TABLE state_history");
  return DB;
};

test("a primeira gravação do dia guarda como estava, e dá para voltar e desfazer", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  const ana = "ana@example.com";
  for (const [index, mark] of ["um", "dois", "tres"].entries()) assert.equal((await put(DB, ana, mark, index)).status, 200);
  const list = (await call(DB, ana, "/api/state/history")).body;
  assert.deepEqual([list.current, list.versions.map(({ version }) => version)], [3, [1]]);
  assert.deepEqual((await call(DB, ana, "/api/state/restore", { version: 1, current: 3 })).body, { version: 4 });
  assert.deepEqual((await call(DB, ana, "/api/state")).body.state, state("um"));
  assert.deepEqual((await call(DB, ana, "/api/state/restore", { version: 3, current: 4 })).body, { version: 5 });
  assert.deepEqual((await call(DB, ana, "/api/state")).body.state, state("tres"));
});

test("não volta com a versão errada nem com a versão de outra pessoa", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  for (const [index, mark] of ["um", "dois"].entries()) await put(DB, "ana@example.com", mark, index);
  await put(DB, "bia@example.com", "bia", 0);
  await put(DB, "bia@example.com", "bia2", 1);
  await put(DB, "bia@example.com", "bia3", 2);
  assert.equal((await call(DB, "ana@example.com", "/api/state/restore", { version: 1, current: 9 })).status, 409);
  DB.sqlite.exec("DELETE FROM state_history WHERE owner_id = (SELECT owner_id FROM app_state WHERE version = 3)");
  assert.equal((await call(DB, "bia@example.com", "/api/state/restore", { version: 1, current: 3 })).status, 409);
  assert.deepEqual((await call(DB, "bia@example.com", "/api/state")).body.state, state("bia3"));
  assert.equal((await call(DB, "fora@example.com", "/api/state/history")).status, 403);
  assert.equal((await call(DB, "ana@example.com", "/api/state/restore", { version: 2, current: 2 })).status, 400);
});

test("guarda um por dia, só os mais novos, e salvar funciona mesmo sem a tabela", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  DB.sqlite.exec("INSERT INTO app_state VALUES ('x', '{}', 1, '')");
  for (let day = 1; day <= 14; day += 1) {
    await keepPrevious(DB, "x", day, new Date(Date.UTC(2026, 11, day, 12)));
    await keepPrevious(DB, "x", day, new Date(Date.UTC(2026, 11, day, 13)));
    DB.sqlite.exec("UPDATE app_state SET version = version + 1");
  }
  const kept = DB.sqlite.prepare("SELECT version FROM state_history ORDER BY version").all().map(({ version }) => version);
  assert.deepEqual([kept.length, kept[0], kept.at(-1)], [KEPT_VERSIONS, 5, 14]);
  const old = await database(t, false);
  assert.equal((await put(old, "ana@example.com", "um", 0)).status, 200);
  assert.equal((await put(old, "ana@example.com", "dois", 1)).status, 200);
  assert.equal((await call(old, "ana@example.com", "/api/state/history")).status, 503);
});

test("pedido de ajuda: todos enviam, só o dono lê e resolve", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  const sent = { message: " A tela travou ", context: { version: "1.3.1", screen: "/treino", segredo: "não vai" } };
  assert.equal((await call(DB, "ana@example.com", "/api/help", sent)).status, 200);
  assert.equal((await call(DB, "ana@example.com", "/api/help")).status, 403);
  assert.equal((await call(DB, "fora@example.com", "/api/help", sent)).status, 403);
  const [entry] = (await call(DB, "dono@example.com", "/api/help")).body.messages;
  assert.deepEqual([entry.email, entry.message, entry.context], ["ana@example.com", "A tela travou", { version: "1.3.1", screen: "/treino" }]);
  assert.equal((await call(DB, "ana@example.com", "/api/help/done", { from: entry.from, sentAt: entry.sentAt })).status, 403);
  assert.equal((await call(DB, "dono@example.com", "/api/help/done", { from: entry.from, sentAt: entry.sentAt })).status, 200);
  assert.deepEqual((await call(DB, "dono@example.com", "/api/help")).body.messages, []);
  assert.equal((await call(DB, "ana@example.com", "/api/help", { message: "" })).status, 400);
  for (let index = 0; index < 5; index += 1) assert.equal((await call(DB, "bia@example.com", "/api/help", { message: `oi ${index}` })).status, 200);
  assert.equal((await call(DB, "dono@example.com", "/api/help")).body.messages.length, 5);
  assert.equal((await call(DB, "bia@example.com", "/api/help", { message: "mais uma" })).status, 429);
});

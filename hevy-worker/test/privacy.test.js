import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../src/index.js";
import { TABLES } from "../src/privacy.js";
import { createTrainingDatabase } from "../test-support/d1-sqlite.js";

const app = "https://dieta-hevy-proxy.example.workers.dev";
const env = { ALLOWED_ORIGIN: "https://pintonela.github.io", ALLOWED_EMAIL: "dono@example.com", ALLOWED_TESTERS: "ana@example.com,bia@example.com" };
const call = async (DB, email, path, body, { headers = body ? { Origin: app } : { "Sec-Fetch-Site": "same-origin" }, method = body ? "POST" : "GET" } = {}) => {
  const response = await worker.fetch(new Request(app + path, { method, headers: { ...headers, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) }), { ...env, DB }, { access: { getIdentity: async () => ({ email }) } });
  return { status: response.status, body: await response.json() };
};
const database = async (t) => {
  const DB = await createTrainingDatabase({ agreed: false });
  if (!DB) return t.skip("este Node não traz o SQLite");
  DB.sqlite.exec("CREATE TABLE app_state (owner_id TEXT PRIMARY KEY, state_json TEXT, version INTEGER, updated_at TEXT)");
  return DB;
};
const owned = (DB) => DB.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => name)
  .filter((name) => DB.sqlite.prepare(`PRAGMA table_info(${name})`).all().some((column) => column.name === "owner_id"));
/** Uma linha em cada tabela, para a conta pedida, com valores que servem a qualquer coluna. */
const fill = (DB, owner) => {
  DB.sqlite.exec("PRAGMA foreign_keys = OFF; PRAGMA ignore_check_constraints = ON");
  for (const table of owned(DB)) {
    const columns = DB.sqlite.prepare(`PRAGMA table_info(${table})`).all();
    const values = columns.map(({ name, type }) => (name === "owner_id" ? owner : name.endsWith("_json") ? '{"segredo":"' + owner.slice(0, 6) + '"}' : type === "INTEGER" ? 1 : "x"));
    DB.sqlite.prepare(`INSERT INTO ${table} (${columns.map(({ name }) => name).join(",")}) VALUES (${columns.map(() => "?").join(",")})`).run(...values);
  }
  DB.sqlite.exec("PRAGMA foreign_keys = ON");
};
const idOf = async (email) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email))).toString("hex");
const count = (DB, table, owner) => DB.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE owner_id = ?`).get(owner).n;

test("toda tabela com dono está na lista de cópia e exclusão", async (t) => {
  const DB = await database(t);
  if (DB) assert.deepEqual(TABLES.map(([name]) => name).sort(), owned(DB).sort());
});

test("o aceite é de cada conta e guarda a primeira data", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  assert.deepEqual((await call(DB, "ana@example.com", "/api/privacy")).body, { version: null, acceptedAt: null });
  const first = (await call(DB, "ana@example.com", "/api/privacy/accept", { version: 1 })).body;
  assert.equal(first.version, 1);
  assert.deepEqual((await call(DB, "ana@example.com", "/api/privacy/accept", { version: 1 })).body, first);
  assert.equal((await call(DB, "bia@example.com", "/api/privacy")).body.version, null);
  assert.equal((await call(DB, "ana@example.com", "/api/privacy/accept", { version: 2 })).body.version, 2);
  for (const version of [0, 1.5, "1", null]) assert.equal((await call(DB, "ana@example.com", "/api/privacy/accept", { version })).status, 400);
});

test("sem aceitar os termos, o app não grava nem usa a IA; ler, copiar e apagar continuam", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  const ask = (path, body) => call(DB, "ana@example.com", path, body);
  for (const path of ["/api/nutri/ai", "/api/nutri/notes", "/api/state"]) assert.deepEqual(await ask(path, { prompt: "oi" }), { status: 403, body: { error: "Consent required" } }, path);
  assert.equal((await ask("/api/privacy")).status, 200);
  assert.equal((await ask("/api/privacy/export")).status, 200);
  await ask("/api/privacy/accept", { version: 7 });
  assert.notEqual((await ask("/api/nutri/notes", { title: "" })).status, 403);
  assert.equal((await call(DB, "bia@example.com", "/api/nutri/ai", { prompt: "oi" })).status, 403, "o aceite de uma conta não vale para outra");
});

test("a cópia traz só os dados da própria conta, sem o código interno", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  const [ana, bia] = [await idOf("ana@example.com"), await idOf("bia@example.com")];
  fill(DB, ana);
  fill(DB, bia);
  const { status, body } = await call(DB, "ana@example.com", "/api/privacy/export");
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body.data).sort(), TABLES.filter(([, columns]) => columns).map(([name]) => name).sort());
  for (const rows of Object.values(body.data)) assert.equal(rows.length, 1);
  assert.equal(body.data.app_state[0].state.segredo, ana.slice(0, 6));
  const text = JSON.stringify(body);
  assert.ok(!text.includes(bia.slice(0, 6)) && !text.includes(ana) && !text.includes("image_base64"));
});

test("apagar limpa todas as tabelas da conta e nenhuma da outra", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  const [ana, bia] = [await idOf("ana@example.com"), await idOf("bia@example.com")];
  fill(DB, ana);
  fill(DB, bia);
  for (const confirm of [undefined, "apagar", true]) assert.equal((await call(DB, "ana@example.com", "/api/privacy/delete", { confirm })).status, 400);
  assert.equal(count(DB, "app_state", ana), 1);
  assert.deepEqual((await call(DB, "ana@example.com", "/api/privacy/delete", { confirm: "APAGAR" })).body, { deleted: true });
  for (const table of owned(DB)) assert.deepEqual([count(DB, table, ana), count(DB, table, bia)], [0, 1], table);
  assert.deepEqual((await call(DB, "ana@example.com", "/api/state")).body.state, null);
});

test("apagar a conta não devolve chamadas ao teto geral da IA, e a soma fica sem dono", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  const ana = await idOf("ana@example.com");
  const today = new Date().toISOString().slice(0, 10);
  const add = (calls) => DB.prepare("INSERT INTO orbe_nutri_ai_usage (owner_id, day, calls) VALUES (?1, ?2, ?3)").bind(ana, today, calls).run();
  for (const calls of [25, 10]) {
    await add(calls);
    assert.equal((await call(DB, "ana@example.com", "/api/privacy/delete", { confirm: "APAGAR" })).status, 200);
  }
  assert.equal(count(DB, "orbe_nutri_ai_usage", ana), 0);
  assert.equal((await DB.prepare("SELECT calls FROM orbe_nutri_ai_usage WHERE owner_id = ''").first()).calls, 35);
});

test("se uma tabela falha, nada é apagado", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  const ana = await idOf("ana@example.com");
  fill(DB, ana);
  DB.sqlite.exec("DROP TABLE privacy_consents");
  const log = console.error;
  console.error = () => {};
  try { assert.equal((await call(DB, "ana@example.com", "/api/privacy/delete", { confirm: "APAGAR" })).status, 503); } finally { console.error = log; }
  assert.equal(count(DB, "app_state", ana), 1);
});

test("só páginas conhecidas e contas liberadas", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  assert.equal((await call(DB, "x@example.com", "/api/privacy/export")).status, 403);
  assert.equal((await call(DB, "ana@example.com", "/api/privacy/export", null, { headers: {} })).status, 403);
  assert.equal((await call(DB, "ana@example.com", "/api/privacy/delete", { confirm: "APAGAR" }, { headers: {} })).status, 403);
  assert.equal((await call(DB, "ana@example.com", "/api/privacy/delete", { confirm: "APAGAR" }, { headers: { Origin: "https://malicioso.example" } })).status, 403);
  assert.equal((await call(DB, "ana@example.com", "/api/privacy/delete")).status, 405);
});

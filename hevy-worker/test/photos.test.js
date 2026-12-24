import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../src/index.js";
import { createTrainingDatabase } from "../test-support/d1-sqlite.js";

const app = "https://dieta-hevy-proxy.example.workers.dev";
const image = "/9j/" + "A".repeat(200);
/** Hoje o servidor aceita uma conta. A outra conta entra trocando o e-mail permitido, com o mesmo banco. */
const as = (email) => ({ ctx: { access: { getIdentity: async () => ({ email }) } }, allowed: email });
const ana = as("ana@example.com");
const bia = as("bia@example.com");
const call = async (DB, who, path, body, { origin = body ? app : null, site = body ? null : "same-origin", allowed = who.allowed, method = body ? "POST" : "GET" } = {}) => {
  const response = await worker.fetch(new Request(app + path, { method, headers: { ...(origin ? { Origin: origin } : {}), ...(site ? { "Sec-Fetch-Site": site } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) }),
    { ALLOWED_ORIGIN: "https://pintonela.github.io", ALLOWED_EMAIL: allowed, DB }, who.ctx);
  return { status: response.status, body: await response.json(), cache: response.headers.get("Cache-Control") };
};
const database = async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  DB.sqlite.exec("CREATE TABLE app_state (owner_id TEXT PRIMARY KEY, state_json TEXT, version INTEGER, updated_at TEXT)");
  return DB;
};
const photo = (id, date = "2026-12-01") => ({ id, date, image });

test("uma conta nunca vê, abre nem apaga a foto de outra", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  assert.equal((await call(DB, ana, "/api/photos/save", photo("a1"))).status, 200);
  assert.equal((await call(DB, bia, "/api/photos/save", photo("b1"))).status, 200);
  const own = await call(DB, ana, "/api/photos");
  assert.deepEqual([own.body.photos, own.cache], [[{ id: "a1", date: "2026-12-01", from: "app" }], "no-store"]);
  assert.equal((await call(DB, bia, "/api/photos/item?id=a1")).status, 404);
  await call(DB, bia, "/api/photos/delete", { id: "a1" });
  assert.equal((await call(DB, ana, "/api/photos/item?id=a1")).body.image, "data:image/jpeg;base64," + image);
  await call(DB, ana, "/api/photos/delete", { id: "a1" });
  assert.equal((await call(DB, ana, "/api/photos/item?id=a1")).status, 404);
  assert.equal((await call(DB, bia, "/api/photos")).body.photos.length, 1);
});

test("junta as fotos do site e respeita quatro por dia, sem duplicar o reenvio", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  await call(DB, ana, "/api/photos/save", photo("x"));
  const { owner_id: owner } = DB.sqlite.prepare("SELECT owner_id FROM evolution_photos").get();
  const old = { id: "p-1-0-abc", date: "2026-12-01", dataUrl: "data:image/jpeg;base64," + image };
  DB.sqlite.prepare("INSERT INTO app_state VALUES (?, ?, 1, '')").run(owner, JSON.stringify({ photos: [old, { id: "ruim", date: "2026-12-01", dataUrl: "https://example.com/x.jpg" }] }));
  assert.deepEqual((await call(DB, ana, "/api/photos")).body.photos.map(({ id, from }) => [id, from]), [["p-1-0-abc", "site"], ["x", "app"]]);
  assert.equal((await call(DB, ana, "/api/photos/item?id=p-1-0-abc")).body.image, old.dataUrl);
  assert.equal((await call(DB, bia, "/api/photos/item?id=p-1-0-abc")).status, 404);
  for (const id of ["y", "z", "z"]) assert.equal((await call(DB, ana, "/api/photos/save", photo(id))).status, 200);
  assert.equal((await call(DB, ana, "/api/photos/save", photo("w"))).body.code, "limit");
  assert.equal((await call(DB, ana, "/api/photos/save", photo("w", "2026-12-02"))).status, 200);
});

test("recusa quem não entrou, origem estranha e arquivo que não é foto", async (t) => {
  const DB = await database(t);
  if (!DB) return;
  assert.equal((await call(DB, bia, "/api/photos", null, { allowed: "ana@example.com" })).status, 403);
  assert.equal((await call(DB, { ...ana, ctx: {} }, "/api/photos")).status, 403);
  assert.equal((await call(DB, ana, "/api/photos", null, { site: "cross-site" })).status, 403);
  assert.equal((await call(DB, ana, "/api/photos/save", photo("a"), { origin: "https://evil.example" })).status, 403);
  assert.equal((await call(DB, ana, "/api/photos/save", null)).status, 405);
  for (const bad of [{ image: "AAAA".repeat(60) }, { image: "/9j/" + "A".repeat(400_000) }, { date: "2026-02-31" }, { date: "2999-01-01" }, { id: "../x" }]) {
    assert.equal((await call(DB, ana, "/api/photos/save", { ...photo("a"), ...bad })).status, 400, JSON.stringify(bad).slice(0, 40));
  }
  DB.sqlite.exec("DROP TABLE evolution_photos");
  const original = console.error;
  console.error = () => {};
  assert.equal((await call(DB, ana, "/api/photos")).status, 503);
  console.error = original;
});

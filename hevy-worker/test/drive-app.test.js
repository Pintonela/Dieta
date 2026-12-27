import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";
import { createTrainingDatabase } from "../test-support/d1-sqlite.js";

const self = "https://dieta-hevy-proxy.example.workers.dev";
const DB = await createTrainingDatabase();
const env = { ALLOWED_ORIGIN: "https://pintonela.github.io", ALLOWED_EMAIL: "owner@example.com", DB };
const signedIn = { access: { getIdentity: async () => ({ email: "owner@example.com" }) } };
const body = JSON.stringify({
  document: { id: "app-0123456789abcdef-10", name: "Livro inventado.pdf", mimeType: "application/pdf", size: 10, modifiedTime: null },
  chunks: ["[Página 1] Proteína e hipertrofia"], reset: true, startIndex: 0, expectedChunks: 1,
});
const post = (origin, ctx = signedIn, path = "/api/drive/index") => worker.fetch(new Request(self + path, {
  method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body,
}), env, ctx);

test("o app grava um PDF na biblioteca a partir do próprio Worker, com login", { skip: !DB }, async () => {
  assert.equal((await post(self)).status, 200);
  const read = (path) => worker.fetch(new Request(self + path), env, signedIn).then((response) => response.json());
  assert.equal((await read("/api/drive/indexed")).documents[0].name, "Livro inventado.pdf");
  assert.equal((await read("/api/drive/search?q=hipertrofia")).results.length, 1);
});

test("outra origem, página isolada e falta de login continuam recusadas", { skip: !DB }, async () => {
  assert.equal((await post("https://evil.example")).status, 403);
  assert.equal((await post("null")).status, 403);
  assert.equal((await post(self, {})).status, 403);
  assert.equal((await post(self, signedIn, "/api/drive/oauth/exchange")).status, 403);
});

test("a biblioteca tem teto por conta, e uma cheia não atrapalha as outras", { skip: !DB }, async () => {
  const send = (email, id, expectedChunks) => worker.fetch(new Request(self + "/api/drive/index", {
    method: "POST", headers: { Origin: self, "Content-Type": "application/json" },
    body: JSON.stringify({ document: { id, name: "Livro.pdf", mimeType: "application/pdf", size: 10, modifiedTime: null }, chunks: ["texto"], reset: true, startIndex: 0, expectedChunks }),
  }), { ...env, ALLOWED_TESTERS: "ana@example.com" }, { access: { getIdentity: async () => ({ email }) } });
  assert.equal((await send("ana@example.com", "app-livro-grande", 39999)).status, 200);
  assert.equal((await send("ana@example.com", "app-livro-extra", 2)).status, 409);
  assert.equal((await send("ana@example.com", "app-livro-grande", 40000)).status, 200, "atualizar o mesmo livro continua valendo");
  assert.equal((await send("owner@example.com", "app-livro-extra", 2)).status, 200);
});

test("quarenta PDFs é o teto, e um envio abandonado deixa de contar depois de um dia", { skip: !DB }, async () => {
  const send = (id) => worker.fetch(new Request(self + "/api/drive/index", {
    method: "POST", headers: { Origin: self, "Content-Type": "application/json" },
    body: JSON.stringify({ document: { id, name: "Livro.pdf", mimeType: "application/pdf", size: 10, modifiedTime: null }, chunks: ["texto"], reset: true, startIndex: 0, expectedChunks: 2 }),
  }), { ...env, ALLOWED_TESTERS: "bia@example.com" }, { access: { getIdentity: async () => ({ email: "bia@example.com" }) } });
  for (let i = 0; i < 40; i += 1) assert.equal((await send(`app-livro-numero-${i}`)).status, 200);
  assert.equal((await send("app-livro-a-mais")).status, 409);
  await DB.prepare("UPDATE orbe_nutri_documents SET indexed_at = datetime('now', '-2 days') WHERE drive_file_id = ?1").bind("app-livro-numero-0").run();
  assert.equal((await send("app-livro-a-mais")).status, 200);
});

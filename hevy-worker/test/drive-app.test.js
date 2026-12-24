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

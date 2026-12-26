import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../src/index.js";
import { isDue, minuteOfWeek } from "../src/push.js";
import { createTrainingDatabase } from "../test-support/d1-sqlite.js";

const app = "https://dieta-hevy-proxy.example.workers.dev";
const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const env = { ALLOWED_ORIGIN: "https://pintonela.github.io", ALLOWED_EMAIL: "dono@example.com", ALLOWED_TESTERS: "ana@example.com,bia@example.com", VAPID_PRIVATE_KEY: JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey)) };
const call = async (DB, email, path, body, extra = {}, headers = { Origin: app }) => {
  const response = await worker.fetch(new Request(app + path, { method: body ? "POST" : "GET", headers: body ? { ...headers, "Content-Type": "application/json" } : { "Sec-Fetch-Site": "same-origin" }, body: body && JSON.stringify(body) }), { ...env, ...extra, DB },
    { access: { getIdentity: async () => ({ email }) } });
  return { status: response.status, body: await response.json() };
};
const apple = (name) => `https://web.push.apple.com/${name}`;
// Domingo, 27/12/2026, 12:30 em Brasília.
const lunch = Date.UTC(2026, 11, 27, 15, 30);
const save = (DB, email, endpoint, more = {}) => call(DB, email, "/api/push/save", { endpoint, times: [750], zone: "America/Sao_Paulo", ...more });
const count = (DB) => DB.sqlite.prepare("SELECT COUNT(*) AS n FROM push_devices").get().n;
/** Troca o `fetch` só durante a execução do cron e devolve os pedidos feitos. */
async function tick(DB, time, status = 201, extra = {}) {
  const [real, log, sent] = [globalThis.fetch, console.error, []];
  globalThis.fetch = async (url, init) => { sent.push({ url: String(url), ...init }); return new Response(null, { status }); };
  console.error = () => {};
  try { await worker.scheduled({ scheduledTime: time }, { ...env, ...extra, DB }); } finally { globalThis.fetch = real; console.error = log; }
  return sent;
}

test("minuto da semana no fuso da pessoa, e cada horário em uma janela só", () => {
  assert.equal(minuteOfWeek(lunch, "America/Sao_Paulo"), 750);
  assert.equal(minuteOfWeek(Date.UTC(2026, 11, 27, 2), "America/Sao_Paulo"), 6 * 1440 + 23 * 60);
  for (const at of [0, 3, 750, 752, 10079]) assert.equal(Array.from({ length: 2016 }, (_, index) => index * 5).filter((now) => isDue([at], now)).length, 1);
});

test("envia vazio, na hora certa e com assinatura válida", async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  assert.equal((await save(DB, "ana@example.com", apple("ana"))).status, 200);
  assert.equal((await tick(DB, lunch - 300_000)).length, 0);
  const [push, ...others] = await tick(DB, lunch);
  assert.equal(others.length, 0);
  assert.deepEqual([push.url, push.method, push.body], [apple("ana"), "POST", undefined]);
  const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(push.headers.Authorization);
  const [head, claims, signature] = token.split(".");
  const { aud, exp, sub } = JSON.parse(Buffer.from(claims, "base64url"));
  assert.deepEqual([aud, exp, sub], ["https://web.push.apple.com", lunch / 1000 + 3600, "https://appnorbi.com.br"]);
  const open = await crypto.subtle.importKey("raw", Buffer.from(key, "base64url"), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.equal(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, open, Buffer.from(signature, "base64url"), Buffer.from(`${head}.${claims}`)), true);
  assert.equal((await call(DB, "ana@example.com", "/api/push")).body.key, key);
  // Quem saiu da lista não recebe; sem a chave, ninguém.
  assert.equal((await tick(DB, lunch, 201, { ALLOWED_TESTERS: "bia@example.com" })).length, 0);
  assert.equal((await tick(DB, lunch, 201, { VAPID_PRIVATE_KEY: undefined })).length, 0);
});

test("aparelho que não existe mais sai; uma recusa passageira não apaga", async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  await save(DB, "ana@example.com", apple("ana"));
  await tick(DB, lunch, 500);
  assert.equal(count(DB), 1);
  await tick(DB, lunch, 410);
  assert.equal(count(DB), 0);
});

test("um aparelho é de uma conta só, com no máximo cinco por pessoa", async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  await save(DB, "ana@example.com", apple("um"));
  await save(DB, "bia@example.com", apple("um"));
  assert.equal(count(DB), 1);
  await call(DB, "ana@example.com", "/api/push/remove", { endpoint: apple("um") });
  assert.equal(count(DB), 1);
  await call(DB, "bia@example.com", "/api/push/remove", { endpoint: apple("um") });
  assert.equal(count(DB), 0);
  for (let index = 0; index < 7; index += 1) await save(DB, "ana@example.com", apple(`a${index}`));
  assert.equal(count(DB), 5);
  assert.ok(DB.sqlite.prepare("SELECT 1 FROM push_devices WHERE endpoint = ?").get(apple("a6")));
});

test("recusa endereço estranho, horário inválido e quem não tem acesso", async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  for (const endpoint of ["https://malicioso.example/x", "http://web.push.apple.com/x", "https://web.push.apple.com.malicioso.example/x", "https://web.push.apple.com:8443/x", "https://falsofcm.googleapis.com/x", null]) assert.equal((await save(DB, "ana@example.com", endpoint)).status, 400);
  for (const more of [{ times: [] }, { times: [10080] }, { times: [1.5] }, { times: "750" }, { zone: "Lua/Mar" }, { zone: null }]) assert.equal((await save(DB, "ana@example.com", apple("x"), more)).status, 400);
  assert.equal((await save(DB, "fora@example.com", apple("x"))).status, 403);
  assert.equal((await call(DB, "ana@example.com", "/api/push/save", { endpoint: apple("x"), times: [1], zone: "UTC" }, {}, { Origin: "https://malicioso.example" })).status, 403);
  assert.equal((await call(DB, "ana@example.com", "/api/push/save", { endpoint: apple("x"), times: [1], zone: "UTC" }, { VAPID_PRIVATE_KEY: "{}" })).status, 503);
  assert.equal(count(DB), 0);
});

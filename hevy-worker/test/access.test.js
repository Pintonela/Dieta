import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "../src/index.js";

const app = "https://dieta-hevy-proxy.example.workers.dev";
const team = "https://time.cloudflareaccess.com";
const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
const pair = await crypto.subtle.generateKey(algorithm, true, ["sign", "verify"]);
const stranger = await crypto.subtle.generateKey(algorithm, true, ["sign", "verify"]);
const jwk = { ...await crypto.subtle.exportKey("jwk", pair.publicKey), kid: "k1" };
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const encode = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
const now = () => Math.floor(Date.now() / 1000);
const tokenOf = async (claims = {}, { key = pair.privateKey, head = { alg: "RS256", kid: "k1" } } = {}) => {
  const text = `${encode(head)}.${encode({ iss: team, aud: ["norbi"], email: "dono@example.com", exp: now() + 600, nbf: now() - 5, ...claims })}`;
  return `${text}.${Buffer.from(await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(text))).toString("base64url")}`;
};
const DB = { prepare: () => ({ bind: () => ({ first: async () => null }) }) };
const env = { ALLOWED_ORIGIN: "https://pintonela.github.io", ALLOWED_EMAIL: "dono@example.com", ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: "norbi", DB };
/** Como na produção com arquivos estáticos: o Worker não recebe `ctx.access`. */
const open = async (token, extra = {}, ctx = {}) => {
  globalThis.fetch = async (url) => { assert.equal(String(url), `${team}/cdn-cgi/access/certs`); return Response.json({ keys: [jwk] }); };
  const response = await worker.fetch(new Request(`${app}/api/state`, { headers: token ? { "Cf-Access-Jwt-Assertion": token } : {} }), { ...env, ...extra }, ctx);
  return { status: response.status, body: await response.json() };
};

test("sem ctx.access, o login vem do token assinado do Access", async () => {
  const { status, body } = await open(await tokenOf());
  assert.deepEqual([status, body.state, body.hevy, body.account.length], [200, null, true, 16]);
  assert.equal((await open(await tokenOf({ aud: "norbi" }))).status, 200);
  assert.equal((await open(await tokenOf({ email: "outra@example.com" }))).status, 403);
  assert.equal((await open(await tokenOf({ email: undefined, common_name: "robo" }))).status, 403);
});

test("token falso, vencido ou de outro app não entra", async () => {
  const good = await tokenOf();
  const [head, , signature] = good.split(".");
  const forged = `${head}.${encode({ iss: team, aud: ["norbi"], email: "dono@example.com", exp: now() + 9999 })}.${signature}`;
  const bad = {
    ausente: null, texto: "abc", partes: `${good}.x`, forjado: forged,
    outraChave: await tokenOf({}, { key: stranger.privateKey }),
    chaveDesconhecida: await tokenOf({}, { head: { alg: "RS256", kid: "k9" } }),
    semAssinatura: `${encode({ alg: "none", kid: "k1" })}.${good.split(".")[1]}.`,
    outroAlgoritmo: await tokenOf({}, { head: { alg: "HS256", kid: "k1" } }),
    vencido: await tokenOf({ exp: now() - 1 }), semValidade: await tokenOf({ exp: undefined }), futuro: await tokenOf({ nbf: now() + 600 }),
    outroApp: await tokenOf({ aud: ["outro"] }), outroEmissor: await tokenOf({ iss: "https://mal.cloudflareaccess.com" }),
  };
  for (const [name, token] of Object.entries(bad)) assert.equal((await open(token)).status, 401, name);
  for (const extra of [{ ACCESS_AUD: undefined }, { ACCESS_TEAM_DOMAIN: undefined }]) assert.equal((await open(good, extra)).status, 401);
});

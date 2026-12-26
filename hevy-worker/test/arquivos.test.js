import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import downloads from "../downloads/index.js";
import { HEADERS, splitApk } from "../scripts/arquivos-android.mjs";

globalThis.FixedLengthStream ??= class extends TransformStream { constructor() { super(); } };

const run = async (files, path = "/Norbi.apk", method = "GET") => {
  const ASSETS = { fetch: async ({ url }) => { const file = files[new URL(url).pathname.slice(1)]; return file ? new Response(file) : new Response(null, { status: 404 }); } };
  return downloads.fetch(new Request(`https://baixar.appnorbi.com.br${path}`, { method }), { ASSETS }, { waitUntil() {} });
};

test("o instalador guardado em partes chega inteiro", async () => {
  const apk = randomBytes(2500);
  const { list, parts } = splitApk(apk, 1000);
  const files = { "norbi-apk.json": JSON.stringify(list), ...Object.fromEntries(parts.map(({ name, bytes }) => [name, bytes])) };
  const reply = await run(files);
  assert.equal(parts.length, 3);
  assert.equal(reply.headers.get("Content-Length"), "2500");
  assert.deepEqual(Buffer.from(await reply.arrayBuffer()), apk);
  assert.equal((await run(files, "/Norbi.apk", "HEAD")).status, 200);
  assert.equal((await run(files, "/Norbi.apk", "POST")).status, 405);
  delete files[parts[1].name];
  await assert.rejects(async () => (await run(files)).arrayBuffer());
});

test("sem instalador publicado, a resposta é 404", async () => {
  assert.equal((await run({})).status, 404);
  assert.equal((await run({}, "/api/state")).status, 404);
});

test("a atualização do Android leva a versão do protocolo que o app instalado exige", () => {
  const [path, ...lines] = HEADERS.trim().split("\n");
  assert.ok("/android-2.json".startsWith(path.replace("*", "")));
  assert.ok(lines.includes("  expo-protocol-version: 1"));
});

import assert from "node:assert/strict";
import test from "node:test";
import { manifestsIn, wrongWith } from "../scripts/conferir-publicacao.mjs";

test("a conferência depois de publicar acha arquivo velho e cabeçalho que falta", async () => {
  const answer = (body, headers = { "expo-protocol-version": "1" }, status = 200) => async () => new Response(body, { status, headers });
  assert.equal(await wrongWith("android-2.json", "novo", answer("novo")), null);
  assert.match(await wrongWith("android-2.json", "novo", answer("velho")), /outra versão/);
  assert.match(await wrongWith("android-2.json", "novo", answer("novo", {})), /cabeçalho/);
  assert.match(await wrongWith("versao.json", "novo", answer("", {}, 404)), /404/);
  assert.deepEqual(manifestsIn(["android-2.json", "versao.json", "bundles"]), ["android-2.json"]);
});

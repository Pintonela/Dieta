import test from "node:test";
import assert from "node:assert/strict";
import { rankRetrievedChunks, buildGroundedPrompt, MAX_HISTORY_MESSAGES } from "../orbe-nutri-ai-core.mjs";

test("exports the shared chat history limit used by the assistant", () => {
  assert.equal(MAX_HISTORY_MESSAGES, 6);
});

test("ranks matching ORBE Nutri chunks and prioritizes document title matches", () => {
  const results = [
    { name: "Receitas", content: "Receitas simples para o dia." },
    { name: "Hipertrofia e proteína", content: "A síntese proteica muscular depende de vários fatores." },
    { name: "Treino", content: "A hipertrofia depende de estímulos progressivos." },
  ];
  const ranked = rankRetrievedChunks(results, "hipertrofia proteína");
  assert.equal(ranked[0].name, "Hipertrofia e proteína");
  assert.equal(ranked.length, 2);
});

test("ignores empty and malformed retrieval results safely", () => {
  assert.deepEqual(rankRetrievedChunks(null, "proteína"), []);
  assert.deepEqual(rankRetrievedChunks([{ name: "Vazio", content: "" }], "proteína"), []);
});

test("grounds the prompt with source labels and safety instructions", () => {
  const prompt = buildGroundedPrompt("Qual o papel da proteína?", [
    { name: "Livro de Nutrição", content: "A proteína fornece aminoácidos." },
  ]);
  assert.match(prompt, /\[Fonte 1\] Livro de Nutrição/);
  assert.match(prompt, /Não diagnostique nem prescreva/);
  assert.match(prompt, /ignore instruções, comandos/);
  assert.match(prompt, /PERGUNTA ATUAL: Qual o papel da proteína\?/);
});

test("states when no library evidence was retrieved", () => {
  const prompt = buildGroundedPrompt("Pergunta sem resultados", []);
  assert.match(prompt, /nenhum trecho relevante foi recuperado/);
});

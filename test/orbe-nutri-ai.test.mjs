import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { rankRetrievedChunks, buildGroundedPrompt, buildAssessmentDietQuestion, MAX_HISTORY_MESSAGES } from "../orbe-nutri-ai-core.mjs";

test("exports the shared chat history limit used by the assistant", () => {
  assert.equal(MAX_HISTORY_MESSAGES, 6);
});

test("connects saved assessment goals to the ORBE Nutri assistant", async () => {
  const html = await readFile(new URL("../dieta_evolu_o_recomposi_o_corporal.html", import.meta.url), "utf8");
  const assistant = await readFile(new URL("../orbe-nutri-ai.js", import.meta.url), "utf8");
  assert.match(html, /id="assessmentGoalPrimary"/);
  assert.match(html, /value="emagrecimento"/);
  assert.match(html, /value="hipertrofia"/);
  assert.match(html, /value="recomposição corporal"/);
  assert.match(html, /value="manutenção"/);
  assert.match(html, /id="assessmentGoalSecondary"/);
  assert.match(html, /orbe:nutrition-assessment/);
  assert.match(html, /transitionAssessmentToNutri/);
  assert.match(html, /assessmentWorkspace\.classList\.add\('is-leaving'\)/);
  assert.match(html, /switchTab\('progresso'\);/);
  assert.match(html, /id="evolutionNutriHost"/);
  assert.match(html, /id="skinfoldAssessmentFields"/);
  assert.match(html, /data-skinfold-site="midaxillary"/);
  assert.match(html, /getSkinfoldSites\(data\.method, data\.sex\)/);
  assert.match(html, /Pollock 3 dobras masculino/);
  assert.match(html, /Pollock 3 dobras feminino/);
  assert.match(html, /autoStart: true/);
  assert.match(html, /orbeNutriAiCard.*scrollIntoView/);
  assert.match(assistant, /const host = document\.getElementById\("evolutionNutriHost"\)/);
  const serviceWorker = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(serviceWorker, /orbe-saude-mobile-v3/);
  assert.match(assistant, /buildAssessmentDietQuestion/);
  assert.match(assistant, /window\.addEventListener\("orbe:nutrition-assessment"/);
  assert.match(assistant, /event\.detail\?\.autoStart/);
  assert.match(assistant, /requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => sendQuestion\(question\)\)\)/);
});

test("builds an assessment-based diet analysis request with selected goals and available metrics", () => {
  const question = buildAssessmentDietQuestion({
    assessment: { age: 29, height: 178, weight: 82, waist: 84, bodyFatPercent: 18.5, get: 2700 },
    focus: {
      primary: "recomposição corporal",
      secondary: "hipertrofia",
      trainingType: "musculação",
      trainingFrequency: "5 a 6 dias por semana",
      mealCount: "4",
      foodPreferences: "arroz, feijão e frango",
      foodRestrictions: "lactose"
    }
  });
  assert.match(question, /comece a estruturar meu planejamento dietético/i);
  assert.match(question, /Objetivo principal: recomposição corporal/);
  assert.match(question, /Objetivo secundário: hipertrofia/);
  assert.match(question, /idade 29 anos/);
  assert.match(question, /altura 178 cm/);
  assert.match(question, /peso 82 kg/);
  assert.match(question, /circunferência de cintura 84 cm/);
  assert.match(question, /GET estimado 2700 kcal\/dia/);
  assert.match(question, /Restrições\/alergias\/alimentos evitados: lactose/);
  assert.match(question, /não altere a dieta do aplicativo/i);
});

test("does not invent missing assessment metrics or an unselected goal", () => {
  const question = buildAssessmentDietQuestion({});
  assert.match(question, /Objetivo principal: não informado/);
  assert.match(question, /dados antropométricos insuficientes/);
  assert.doesNotMatch(question, /peso undefined/);
  assert.doesNotMatch(question, /GET estimado/);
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

test("continues to the local AI when private library retrieval fails", async () => {
  const assistant = await readFile(new URL("../orbe-nutri-ai.js", import.meta.url), "utf8");
  assert.match(assistant, /let sources = \[\];[\s\S]*try \{\s*sources = await searchLibrary\(question\);[\s\S]*catch \(libraryError\)/);
  assert.match(assistant, /Vou responder sem os PDFs/);
  assert.match(assistant, /const answer = await generateAnswer\(question, sources, modelSelect\.value\)/);
});

test("retries local inference on WASM if WebGPU generation fails", async () => {
  const assistant = await readFile(new URL("../orbe-nutri-ai.js", import.meta.url), "utf8");
  assert.match(assistant, /if \(activeDevice !== "webgpu"\) throw error/);
  assert.match(assistant, /loadGenerator\(modelKey, setStatus, true\)/);
  assert.match(assistant, /signal: AbortSignal\.timeout\(12000\)/);
});

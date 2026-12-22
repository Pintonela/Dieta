import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { rankRetrievedChunks, buildGroundedPrompt, buildAssessmentDietQuestion, getLatestSavedAssessment, buildDietDraftPrompt, validateDietDraft, parseDietDraftResponse, MAX_HISTORY_MESSAGES } from "../orbe-nutri-ai-core.mjs";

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
  assert.match(serviceWorker, /orbe-saude-mobile-v4/);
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


test("always selects the newest real assessment and ignores the placeholder", () => {
  const latest = getLatestSavedAssessment([
    { id: "m-init", date: "2026-12-22", weight: 81 },
    { id: "m-old", date: "2026-12-20", weight: 80, energy: { get: 2500 } },
    { id: "m-new", date: "2026-12-21", weight: 78, energy: { status: "incomplete" } },
  ]);
  assert.equal(latest.id, "m-new");
  assert.equal(latest.energy.status, "incomplete");
  assert.equal(getLatestSavedAssessment([{ id: "m-init", date: "2026-12-22", weight: 81 }]), null);
});

const draftContext = {
  assessment: { date: "2026-12-21", age: 29, sex: "masculino", height: 178, weight: 82, get: 2700 },
  mealSlots: [{ id: "cafe" }, { id: "almoco" }, { id: "jantar" }],
  catalog: [
    { key: "aveia", name: "Aveia", per100: { kcal: 380, p: 13, c: 65, g: 7 } },
    { key: "iogurte", name: "Iogurte", per100: { kcal: 60, p: 4, c: 7, g: 1 } },
    { key: "morango", name: "Morango", per100: { kcal: 32, p: 1, c: 8, g: 0.3 } },
    { key: "frango", name: "Frango", per100: { kcal: 165, p: 31, c: 0, g: 4 } },
    { key: "arroz", name: "Arroz", per100: { kcal: 130, p: 2.5, c: 28, g: 0.3 } },
    { key: "tomate", name: "Tomate", per100: { kcal: 18, p: 0.9, c: 3.9, g: 0.2 } },
  ],
};
const validDraft = {
  status: "draft",
  title: "Plano inicial",
  rationale: "Baseado nas fontes recuperadas.",
  targets: { kcal: 2100, protein: 150, carbs: 217.5, fat: 70 },
  meals: [
    { id: "cafe", items: [{ key: "aveia", grams: 40 }, { key: "iogurte", grams: 100 }, { key: "morango", grams: 50 }] },
    { id: "almoco", items: [{ key: "frango", grams: 130 }, { key: "arroz", grams: 100 }, { key: "tomate", grams: 100 }] },
    { id: "jantar", items: [{ key: "frango", grams: 50 }, { key: "arroz", grams: 10 }] },
  ],
};

test("builds a structured diet prompt with latest assessment, catalog and evidence", () => {
  const prompt = buildDietDraftPrompt(draftContext, [{ name: "PDF", content: "Proteína e dieta." }], [{ name: "Study", content: "Abstract." }]);
  assert.match(prompt, /AVALIAÇÃO MAIS RECENTE/);
  assert.match(prompt, /CATÁLOGO PERMITIDO/);
  assert.match(prompt, /rascunho/i);
  assert.match(prompt, /Nunca aplicar a dieta/);
  assert.match(prompt, /\[PDF 1\]/);
  assert.match(prompt, /\[ESTUDO 1\]/);
});

test("validates a complete draft and calculates its nutrients from the allowed catalog", () => {
  const result = validateDietDraft(validDraft, draftContext);
  assert.equal(result.ok, true);
  assert.equal(result.draft.meals.length, 3);
  assert.ok(result.totals.kcal > 0);
});

test("rejects a draft that exceeds fruit, yogurt, papaya or animal-protein limits", () => {
  const tooMuchProtein = structuredClone(validDraft);
  tooMuchProtein.meals[1].items[0].grams = 140;
  assert.match(validateDietDraft(tooMuchProtein, draftContext).error, /130 g/);
  const tooMuchYogurt = structuredClone(validDraft);
  tooMuchYogurt.meals[0].items[1].grams = 180;
  assert.match(validateDietDraft(tooMuchYogurt, draftContext).error, /170 g/);
  const tooMuchFruit = structuredClone(validDraft);
  tooMuchFruit.meals[0].items[2].grams = 210;
  assert.match(validateDietDraft(tooMuchFruit, draftContext).error, /200 g/);
});

test("does not use a previous GET when the latest assessment is incomplete", () => {
  const context = { ...draftContext, assessment: { ...draftContext.assessment, get: null } };
  const result = validateDietDraft(validDraft, context);
  assert.equal(result.ok, false);
  assert.equal(result.needsInformation, true);
  assert.match(result.error, /avaliação mais recente/);
});

test("parses JSON returned by the local model and rejects malformed output", () => {
  assert.equal(parseDietDraftResponse("```json\\n" + JSON.stringify(validDraft) + "\\n```", draftContext).ok, true);
  assert.equal(parseDietDraftResponse("não é JSON", draftContext).ok, false);
});

test("connects the latest saved assessment to the in-app draft review and explicit apply action", async () => {
  const html = await readFile(new URL("../dieta_evolu_o_recomposi_o_corporal.html", import.meta.url), "utf8");
  const assistant = await readFile(new URL("../orbe-nutri-ai.js", import.meta.url), "utf8");
  assert.match(html, /getLatestSavedAssessmentRecord/);
  assert.match(html, /entry\.id !== 'm-init'/);
  assert.match(html, /window\.ORBE_NUTRI_BRIDGE/);
  assert.match(html, /draft\?\.assessmentId !== context\.assessment\.id/);
  assert.match(html, /applyDraft\(draft\)/);
  assert.match(assistant, /Criar dieta com a avaliação mais recente/);
  assert.match(assistant, /Aplicar dieta revisada/);
  assert.match(assistant, /parseDietDraftResponse/);
  assert.match(assistant, /searchScientificLiterature/);
});


test("rejects foods that conflict with allergies or restrictions saved in the latest assessment", () => {
  const context = { ...draftContext, focus: { foodRestrictions: "intolerância à lactose" } };
  const result = validateDietDraft(validDraft, context);
  assert.equal(result.ok, false);
  assert.match(result.error, /Iogurte/);
});

test("rejects a dinner above one quarter of daily calories and underweighted breakfast plus lunch", () => {
  const heavyDinner = structuredClone(validDraft);
  heavyDinner.meals[2].items[1].grams = 200;
  assert.match(validateDietDraft(heavyDinner, draftContext).error, /jantar.*25%/i);
  const lowDayMeals = structuredClone(validDraft);
  lowDayMeals.meals[0].items.forEach(item => { item.grams = 2; });
  lowDayMeals.meals[1].items.forEach(item => { item.grams = 2; });
  lowDayMeals.meals[2].items.forEach(item => { item.grams = 1; });
  assert.match(validateDietDraft(lowDayMeals, draftContext).error, /maior parte das calorias/i);
});

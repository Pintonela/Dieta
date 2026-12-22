import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { rankRetrievedChunks, buildGroundedPrompt, buildEvidenceFallback, buildAssessmentDietQuestion, getLatestSavedAssessment, buildDietDraftPrompt, validateDietDraft, parseDietDraftResponse, MAX_HISTORY_MESSAGES } from "../orbe-nutri-ai-core.mjs";

test("exports the shared chat history limit used by the assistant", () => {
  assert.equal(MAX_HISTORY_MESSAGES, 4);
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
  assert.match(html, /let orbeNutriFoodCatalogCache = null/);
  assert.match(html, /if \(orbeNutriFoodCatalogCache\) return orbeNutriFoodCatalogCache/);
  assert.match(html, /id="skinfoldAssessmentFields"/);
  assert.match(html, /data-skinfold-site="midaxillary"/);
  assert.match(html, /getSkinfoldSites\(data\.method, data\.sex\)/);
  assert.match(html, /Pollock 3 dobras masculino/);
  assert.match(html, /Pollock 3 dobras feminino/);
  assert.match(html, /autoStart: true/);
  assert.match(html, /orbeNutriAiCard.*scrollIntoView/);
  assert.match(assistant, /const host = document\.getElementById\("evolutionNutriHost"\)/);
  assert.match(assistant, /send\.addEventListener\("click", \(event\) =>/);
  assert.match(assistant, /typeof questionOverride === "string" \? questionOverride : input\.value/);
  assert.match(assistant, /orbeAiWelcome/);
  assert.match(assistant, /orbeAiWelcome"\)\?\.remove/);
  assert.match(assistant, /constrainedDevice/);
  assert.match(assistant, /modelSelect\.value = "small"/);
  assert.match(assistant, /max_new_tokens: Math\.min\(maxNewTokens, 700\)/);
  assert.match(assistant, /do_sample: false/);
  assert.match(assistant, /buildEvidenceFallback/);
  const serviceWorker = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(serviceWorker, /orbe-saude-mobile-v6/);
  assert.match(assistant, /buildAssessmentDietQuestion/);
  assert.match(assistant, /window\.addEventListener\("orbe:nutrition-assessment"/);
  assert.match(assistant, /event\.detail\?\.autoStart/);
  assert.match(assistant, /nunca deve iniciar download\/inferência sem ação do usuário/);
  assert.doesNotMatch(assistant, /requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => sendQuestion\(question\)\)\)/);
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

test("ranks relevant PDF chunks using accent-insensitive matching and ignores generic stop words", () => {
  const ranked = rankRetrievedChunks([
    { name: "Receitas.pdf", content: "Receitas simples para o dia." },
    { name: "Treino.pdf", content: "A hipertrofia depende de estímulos progressivos." },
    { name: "Nutrição.pdf", content: "A proteína participa da síntese muscular e apoia a recuperação." },
  ], "qual a quantidade de proteina para hipertrofia");
  assert.equal(ranked[0].name, "Nutrição.pdf");
  assert.ok(ranked.some(item => item.name === "Treino.pdf"));
  assert.equal(rankRetrievedChunks([{ name: "Doc", content: "texto de exemplo" }], "para com uma").length, 0);
});

test("returns source excerpts instead of exposing gibberish from a weak local model", () => {
  const answer = buildEvidenceFallback("proteina hipertrofia", [
    { name: "Guia de Nutrição.pdf", content: "A proteína participa da síntese muscular. A ingestão adequada apoia a recuperação após o exercício." },
  ]);
  assert.match(answer, /não consegui produzir uma síntese confiável/i);
  assert.ok(answer.includes("[Fonte 1] Guia de Nutrição.pdf"));
  assert.match(answer, /síntese muscular/);
});

test("does not fabricate a response when the PDF library has no relevant evidence", () => {
  assert.match(buildEvidenceFallback("assunto desconhecido", []), /não encontrei trechos relevantes/i);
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
  assert.match(assistant, /let answer = await generateAnswer\(question, sources, modelSelect\.value, 180\)/);
  assert.match(assistant, /if \(!isUsableLocalAnswer\(answer, sources\)\)/);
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
  assessment: { date: "2026-12-21", age: 29, sex: "masculino", height: 178, weight: 82, get: 2400 },
  focus: { primary: "recomposição corporal" },
  mealSlots: [{ id: "cafe" }, { id: "almoco" }, { id: "jantar" }],
  catalog: [
    { key: "aveia", name: "Aveia", per100: { kcal: 394, p: 13.9, c: 66.6, g: 8.5 } },
    { key: "ovo", name: "Ovo", per100: { kcal: 146, p: 13.3, c: 0.6, g: 9.5 } },
    { key: "iogurte", name: "Iogurte", per100: { kcal: 42, p: 3.7, c: 6.9, g: 0 } },
    { key: "morango", name: "Morango", per100: { kcal: 30, p: 0.9, c: 6.8, g: 0.3 } },
    { key: "frango", name: "Frango", per100: { kcal: 159, p: 32, c: 0, g: 2.5 } },
    { key: "arroz", name: "Arroz", per100: { kcal: 128, p: 2.5, c: 28.1, g: 0.2 } },
    { key: "tomate", name: "Tomate", per100: { kcal: 21, p: 0.8, c: 5.1, g: 0 } },
    { key: "azeite", name: "Azeite", per100: { kcal: 884, p: 0, c: 0, g: 100 } },
    { key: "whey", name: "Dark Lab 100% Whey Chocolate", per100: { kcal: 350, p: 70, c: 16, g: 1 } },
  ],
};
const validDraft = {
  status: "draft",
  title: "Plano inicial",
  rationale: "Baseado nas fontes recuperadas.",
  targets: { kcal: 2100, protein: 150, carbs: 217.5, fat: 70 },
  meals: [
    { id: "cafe", items: [{ key: "aveia", grams: 80 }, { key: "iogurte", grams: 170 }, { key: "morango", grams: 50 }, { key: "whey", grams: 50 }, { key: "ovo", grams: 160 }] },
    { id: "almoco", items: [{ key: "frango", grams: 130 }, { key: "arroz", grams: 500 }, { key: "tomate", grams: 100 }, { key: "azeite", grams: 30 }] },
    { id: "jantar", items: [{ key: "frango", grams: 100 }, { key: "arroz", grams: 150 }, { key: "tomate", grams: 100 }, { key: "azeite", grams: 5 }] },
  ],
};

test("builds a structured diet prompt with latest assessment, catalog and evidence", () => {
  const prompt = buildDietDraftPrompt(draftContext, [{ name: "PDF", content: "Proteína e dieta." }], [{ name: "Study", content: "Abstract." }]);
  assert.match(prompt, /AVALIAÇÃO MAIS RECENTE/);
  assert.match(prompt, /CATÁLOGO PERMITIDO/);
  assert.ok(prompt.length < 15000, "diet prompt should stay compact for low-memory devices");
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
  assert.ok(result.draft.targets.kcal >= 2025 && result.draft.targets.kcal <= 2970);
  assert.ok(Math.abs(result.draft.targets.protein - result.totals.p) < 0.1);
});

test("applies distinct conservative energy guardrails for the saved primary goal", () => {
  const weightLoss = { ...draftContext, assessment: { ...draftContext.assessment, get: 2600 }, focus: { primary: "emagrecimento" } };
  assert.equal(validateDietDraft(validDraft, weightLoss).ok, true);
  assert.match(validateDietDraft(validDraft, { ...draftContext, focus: { primary: "emagrecimento" } }).error, /80% a 90%/);

  const hypertrophy = { ...draftContext, assessment: { ...draftContext.assessment, get: 2100 }, focus: { primary: "hipertrofia" } };
  assert.match(validateDietDraft(validDraft, hypertrophy).error, /100% a 108%/);

  const maintenance = { ...draftContext, assessment: { ...draftContext.assessment, get: 2300 }, focus: { primary: "manutenção" } };
  assert.equal(validateDietDraft(validDraft, maintenance).ok, true);
});

test("requires a saved primary goal instead of guessing an energy target", () => {
  const result = validateDietDraft(validDraft, { ...draftContext, focus: {} });
  assert.equal(result.ok, false);
  assert.equal(result.needsInformation, true);
  assert.match(result.error, /objetivo principal não está definido/);
});

test("requires the breakfast, lunch and dinner shares to stay near the requested 45/40/15 pattern", () => {
  const unbalancedBreakfast = structuredClone(validDraft);
  unbalancedBreakfast.meals[0].items.find(item => item.key === "aveia").grams = 50;
  assert.match(validateDietDraft(unbalancedBreakfast, draftContext).error, /café da manhã/i);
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

test("enforces breakfast oats and daily vegetable portion limits", () => {
  const excessOats = structuredClone(validDraft);
  excessOats.meals[0].items.find(item => item.key === "aveia").grams = 90;
  assert.match(validateDietDraft(excessOats, draftContext).error, /aveia.*30 g e 80 g/i);

  const excessVegetables = structuredClone(validDraft);
  excessVegetables.meals[1].items.find(item => item.key === "tomate").grams = 150;
  assert.match(validateDietDraft(excessVegetables, draftContext).error, /vegetal.*200 g/i);
});

test("does not use a previous GET when the latest assessment is incomplete", () => {
  const context = { ...draftContext, assessment: { ...draftContext.assessment, get: null } };
  const result = validateDietDraft(validDraft, context);
  assert.equal(result.ok, false);
  assert.equal(result.needsInformation, true);
  assert.match(result.error, /avaliação mais recente/);
});

test("parses JSON returned by the local model and rejects malformed output", () => {
  assert.equal(parseDietDraftResponse("```json\n" + JSON.stringify(validDraft) + "\n```", draftContext).ok, true);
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
  assert.match(html, /buildOrbeNutriFoodCatalog/);
  assert.match(html, /requestedMeals/);
  assert.match(html, /dietaryFocus\?\.mealCount/);
  assert.match(html, /Object\.keys\(TACO_FOODS\)/);
  assert.match(html, /Object\.keys\(TBCA_FOODS\)/);
  assert.match(html, /Object\.keys\(USDA_FOODS\)/);
  assert.match(html, /TBCA_FOODS\[key\] \|\| TACO_FOODS\[key\] \|\| USDA_FOODS\[key\]/);
  assert.match(assistant, /selectedFood\?\.source/);
  assert.match(assistant, /Referência nutricional não identificada/);
  assert.match(html, /ORBE_NUTRI_BRIDGE\.ready = initializeCloudSync/);
  assert.match(html, /actualMacros\.p\*4 \+ actualMacros\.c\*4 \+ actualMacros\.g\*9/);
  assert.match(html, /macroKcal < Number\(context\.assessment\.get\)\*energyRange\.min/);
  assert.match(html, /breakfastShare < 0\.33/);
  assert.match(html, /lunchShare < 0\.28/);
  assert.match(html, /dinnerShare < 0\.05/);
  assert.match(html, /breakfastOats > 0 && \(breakfastOats < 30 \|\| breakfastOats > 80\)/);
  assert.match(html, /vegetableGrams > 200/);
  assert.match(html, /macroDietUndoByDay = \{ \.\.\.\(state\.macroDietUndoByDay\|\|\{\}\), \[context\.dayId\]/);
  assert.doesNotMatch(html, /delete state\.macroDietUndoByDay\?\.\[context\.dayId\]/);
  assert.match(assistant, /Criar dieta com a avaliação mais recente/);
  assert.match(assistant, /Aplicar dieta revisada/);
  assert.match(assistant, /parseDietDraftResponse/);
  assert.match(assistant, /searchScientificLiterature/);
});


test("rejects foods that conflict with allergies or restrictions saved in the latest assessment", () => {
  const context = { ...draftContext, focus: { ...draftContext.focus, foodRestrictions: "intolerância à lactose" } };
  const result = validateDietDraft(validDraft, context);
  assert.equal(result.ok, false);
  assert.match(result.error, /Iogurte/);
});

test("rejects a dinner above one quarter of daily calories and underweighted breakfast plus lunch", () => {
  const heavyDinner = structuredClone(validDraft);
  heavyDinner.meals[2].items.find(item => item.key === "arroz").grams = 500;
  assert.match(validateDietDraft(heavyDinner, draftContext).error, /jantar.*15%/i);

  // Com apenas café, almoço e jantar, as duas regras são matematicamente redundantes.
  // Um quarto horário de refeição permite testar o limite de concentração de energia em café + almoço.
  const lowContext = { ...draftContext, mealSlots: [...draftContext.mealSlots, { id: "lanche" }] };
  const lowDayMeals = structuredClone(validDraft);
  lowDayMeals.meals.push({ id: "lanche", items: [{ key: "azeite", grams: 100 }] });
  assert.match(validateDietDraft(lowDayMeals, lowContext).error, /café da manhã|Café da manhã e almoço/i);
});

test("uses structured JSON generation for diet creation and waits for cloud assessment restore", async () => {
  const assistant = await readFile(new URL("../orbe-nutri-ai.js", import.meta.url), "utf8");
  assert.match(assistant, /structuredOutput = false/);
  assert.match(assistant, /structuredOutput \? String\(question\) : buildGroundedPrompt/);
  assert.match(assistant, /modelKey, 1200, true/);
  assert.match(assistant, /if \(bridge\.ready\) await bridge\.ready/);
  assert.match(assistant, /assessmentId: assessment\.id/);
});


test("parses every inline application script and the ORBE Nutri ES module", async () => {
  const html = await readFile(new URL("../dieta_evolu_o_recomposi_o_corporal.html", import.meta.url), "utf8");
  const inlineScripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim());
  assert.ok(inlineScripts.length >= 2, "application should contain its inline scripts");
  inlineScripts.forEach(source => execFileSync(process.execPath, ["--check", "--input-type=module"], { input: source, encoding: "utf8" }));
  const assistant = await readFile(new URL("../orbe-nutri-ai.js", import.meta.url), "utf8");
  execFileSync(process.execPath, ["--check", "--input-type=module"], { input: assistant, encoding: "utf8" });
});

test("normalizes accented restriction text before rejecting restricted foods", () => {
  const context = { ...draftContext, focus: { ...draftContext.focus, foodRestrictions: "glúten" } };
  const glutenDraft = structuredClone(validDraft);
  glutenDraft.meals[0].items.push({ key: "aveia", grams: 20 });
  assert.equal(validateDietDraft(glutenDraft, context).ok, false);
});

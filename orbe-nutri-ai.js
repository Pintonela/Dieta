const WORKER_BASE = "https://dieta-hevy-proxy.lukaobr45.workers.dev";
const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2";
const MODELS = {
  small: { id: "onnx-community/Qwen2.5-0.5B-Instruct", label: "Qwen 0.5B · leve" },
  standard: { id: "onnx-community/Qwen2.5-1.5B-Instruct", label: "Qwen 1.5B · melhor qualidade" },
};
const MAX_QUESTION_CHARS = 3000;
const LIBRARY_CACHE_TTL_MS = 5 * 60 * 1000;
const LITERATURE_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_RETRIEVAL_CACHE_ENTRIES = 32;
const librarySearchCache = new Map();
const literatureSearchCache = new Map();

function readRetrievalCache(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function writeRetrievalCache(cache, key, value, ttlMs) {
  if (cache.size >= MAX_RETRIEVAL_CACHE_ENTRIES && !cache.has(key)) {
    cache.delete(cache.keys().next().value);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

let generatorPromise = null;
let activeModelKey = null;
let activeDevice = null;
let chatHistory = [];
let busy = false;
let activeDietDraft = null;

import { rankRetrievedChunks, buildGroundedPrompt, buildEvidenceFallback, buildAssessmentDietQuestion, buildDietDraftPrompt, parseDietDraftResponse, MAX_HISTORY_MESSAGES } from './orbe-nutri-ai-core.mjs';

function makeElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setStatus(message, isError = false) {
  const status = document.getElementById("orbeAiStatus");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("text-rose-300", isError);
  status.classList.toggle("text-slate-400", !isError);
}

function workerUrl(path) {
  return WORKER_BASE + path;
}

async function searchLibrary(question) {
  const cacheKey = String(question || "").trim().toLocaleLowerCase("pt-BR");
  const cached = readRetrievalCache(librarySearchCache, cacheKey);
  if (cached) return cached;
  const response = await fetch(workerUrl("/api/drive/search?q=" + encodeURIComponent(question)), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Acesso à biblioteca não autorizado. Confira se você está conectado ao ORBE.");
    }
    throw new Error("Não foi possível consultar a biblioteca (" + response.status + ").");
  }
  const payload = await response.json();
  const ranked = rankRetrievedChunks(payload.results, question, 4);
  writeRetrievalCache(librarySearchCache, cacheKey, ranked, LIBRARY_CACHE_TTL_MS);
  return ranked;
}


function isDietCreationRequest(question) {
  return /(crie|criar|monte|montar|elabore|elaborar|prescri|estruture|estruturar|planeje|planejar).{0,90}(dieta|card[aá]pio|plano alimentar|planejamento diet[eé]tico)|(dieta|card[aá]pio|plano alimentar).{0,70}(criar|montar|elaborar|prescri)/i.test(String(question || ""));
}

async function searchScientificLiterature(goal) {
  const normalized = String(goal || "").trim().toLocaleLowerCase("pt-BR");
  const cached = readRetrievalCache(literatureSearchCache, normalized);
  if (cached) return cached;
  const topic = normalized.includes("emagrec") || normalized.includes("perda de peso")
    ? '("weight loss" OR "energy restriction") AND (diet OR protein OR "resistance training")'
    : normalized.includes("hipertrof")
      ? '("muscle hypertrophy" OR "resistance training") AND (protein OR nutrition)'
      : normalized.includes("recompos")
        ? '("body composition" OR "body recomposition") AND (protein OR "energy balance" OR "resistance training")'
        : '(sports nutrition OR dietary protein OR energy balance) AND (adult OR exercise)';
  const endpoint = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=" +
    encodeURIComponent(topic) + "&format=json&pageSize=4&resultType=core&sort_date=y";
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error("A pesquisa científica externa respondeu " + response.status + ".");
  const payload = await response.json();
  const studies = (payload?.resultList?.result || []).slice(0, 4).map((entry) => {
    const title = String(entry.title || "Estudo sem título");
    const journal = [entry.journalTitle, entry.pubYear].filter(Boolean).join(" · ");
    const id = entry.pmid ? "https://europepmc.org/article/MED/" + encodeURIComponent(entry.pmid)
      : entry.doi ? "https://doi.org/" + encodeURIComponent(entry.doi) : "https://europepmc.org/search?query=" + encodeURIComponent(title);
    return {
      name: title,
      content: [journal, entry.authorString, entry.abstractText].filter(Boolean).join("\n").slice(0, 1100),
      url: id,
      sourceType: "literature",
    };
  });
  writeRetrievalCache(literatureSearchCache, normalized, studies, LITERATURE_CACHE_TTL_MS);
  return studies;
}

function renderDietDraftCard(draft, context) {
  document.getElementById("orbeAiDietDraft")?.remove();
  const card = makeElement("section", "mt-3 rounded-2xl border border-amber-300/30 bg-slate-950/70 p-3 space-y-3");
  card.id = "orbeAiDietDraft";
  const heading = makeElement("div", "space-y-1");
  heading.append(
    makeElement("p", "text-[10px] uppercase tracking-wider font-bold text-amber-200", "Rascunho · ainda não aplicado"),
    makeElement("h3", "text-sm font-bold text-white", draft.title || "Plano alimentar proposto"),
    makeElement("p", "text-[11px] text-slate-400", "Baseado na avaliação de " + new Date(context.assessment.date + "T12:00:00").toLocaleDateString("pt-BR") + ". Confira e ajuste as porções antes de aplicar.")
  );
  card.append(heading);
  const catalog = context.catalog || [];
  const refreshTotals = () => {
    const totals = { sourceKcal: 0, p: 0, c: 0, g: 0 };
    for (const meal of draft.meals) for (const item of meal.items) {
      const food = catalog.find(entry => entry.key === item.key);
      if (!food) continue;
      totals.sourceKcal += (Number(food.per100?.kcal) || 0) * Number(item.grams || 0) / 100;
      for (const key of ["p","c","g"]) totals[key] += (Number(food.per100?.[key]) || 0) * Number(item.grams || 0) / 100;
    }
    const macroKcal = totals.p * 4 + totals.c * 4 + totals.g * 9;
    const summary = card.querySelector("[data-draft-totals]");
    if (summary) summary.textContent = Math.round(macroKcal) + " kcal (4/4/9) · P " + totals.p.toFixed(1) + " g · C " + totals.c.toFixed(1) + " g · G " + totals.g.toFixed(1) + " g";
  };
  for (const meal of draft.meals) {
    const section = makeElement("section", "rounded-xl border border-slate-700/70 p-2 space-y-2");
    section.append(makeElement("h4", "text-xs font-bold text-amber-100", (context.mealSlots.find(slot => slot.id === meal.id)?.title || meal.id)));
    const rows = makeElement("div", "space-y-2");
    const drawRows = () => {
      rows.replaceChildren();
      meal.items.forEach((item, index) => {
        const row = makeElement("div", "grid grid-cols-[minmax(0,1fr)_76px_32px] gap-2 items-center");
        const select = makeElement("select", "min-w-0 w-full rounded-lg bg-slate-900 border border-slate-700 p-2 text-[11px] text-white");
        catalog.forEach(food => {
          const option = makeElement("option", "", food.name + " · " + food.key);
          option.value = food.key;
          select.append(option);
        });
        select.value = item.key;
        const foodWrap = makeElement("div", "min-w-0 space-y-1");
        const sourceLabel = makeElement("p", "text-[9px] leading-tight text-slate-400");
        const updateFoodSource = () => {
          const selectedFood = catalog.find(entry => entry.key === item.key);
          sourceLabel.textContent = selectedFood?.source || "Referência nutricional não identificada";
          select.title = sourceLabel.textContent;
        };
        updateFoodSource();
        select.addEventListener("change", () => { item.key = select.value; updateFoodSource(); refreshTotals(); });
        foodWrap.append(select, sourceLabel);
        const grams = makeElement("input", "w-full rounded-lg bg-slate-900 border border-slate-700 p-2 text-xs text-white");
        grams.type = "number"; grams.min = "1"; grams.max = "500"; grams.step = "1"; grams.value = String(item.grams);
        grams.setAttribute("aria-label", "Quantidade em gramas");
        grams.addEventListener("change", () => { item.grams = Math.max(1, Math.min(500, Math.round(Number(grams.value) || 1))); grams.value = String(item.grams); refreshTotals(); });
        const remove = makeElement("button", "rounded-lg border border-rose-400/30 text-rose-200 text-sm min-h-9", "×");
        remove.type = "button"; remove.setAttribute("aria-label", "Remover alimento");
        remove.addEventListener("click", () => { meal.items.splice(index, 1); drawRows(); refreshTotals(); });
        row.append(foodWrap, grams, remove);
        rows.append(row);
      });
    };
    drawRows();
    const addRow = makeElement("div", "flex gap-2");
    const addSelect = makeElement("select", "min-w-0 flex-1 rounded-lg bg-slate-900 border border-slate-700 p-2 text-[11px] text-white");
    catalog.forEach(food => { const option = makeElement("option", "", food.name + " · " + (food.source || "fonte não identificada")); option.value = food.key; addSelect.append(option); });
    const addButton = makeElement("button", "rounded-lg border border-violet-300/30 px-3 text-xs text-violet-100", "Adicionar");
    addButton.type = "button";
    addButton.addEventListener("click", () => { meal.items.push({ key: addSelect.value, grams: 50 }); drawRows(); refreshTotals(); });
    addRow.append(addSelect, addButton);
    section.append(rows, addRow);
    card.append(section);
  }
  const totals = makeElement("p", "text-xs font-bold text-emerald-200", "");
  totals.dataset.draftTotals = "true";
  card.append(totals);
  refreshTotals();
  const rationale = makeElement("p", "text-[11px] text-slate-400 whitespace-pre-wrap", draft.rationale || "Revise as quantidades e as fontes antes de aplicar.");
  card.append(rationale);
  const actions = makeElement("div", "grid grid-cols-2 gap-2");
  const discard = makeElement("button", "rounded-xl border border-slate-600 px-3 py-3 text-xs font-bold text-slate-200", "Descartar");
  discard.type = "button";
  discard.addEventListener("click", () => { activeDietDraft = null; card.remove(); setStatus("Rascunho descartado. A dieta atual não foi alterada."); });
  const apply = makeElement("button", "rounded-xl bg-violet-600 px-3 py-3 text-xs font-bold text-white", "Aplicar dieta revisada");
  apply.type = "button";
  apply.addEventListener("click", () => {
    if (!activeDietDraft) return;
    apply.disabled = true;
    const result = window.ORBE_NUTRI_BRIDGE?.applyDraft(activeDietDraft);
    if (result?.success) {
      activeDietDraft = null;
      card.remove();
      setStatus("Dieta revisada aplicada com sucesso ao dia selecionado.");
    } else {
      apply.disabled = false;
      setStatus(result?.error || "Não foi possível aplicar a dieta.", true);
    }
  });
  actions.append(discard, apply);
  card.append(actions);
  document.getElementById("orbeAiCardContent")?.append(card);
  card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function searchLibraryForDiet(context) {
  const primary = String(context.focus?.primary || "recomposição corporal");
  const secondary = String(context.focus?.secondary || context.focus?.trainingType || "treinamento de força");
  const queries = [
    (primary + " nutrição esportiva proteína energia").slice(0, 160),
    (secondary + " hipertrofia treino proteína").slice(0, 160),
    "diretrizes alimentação distribuição refeições fibras micronutrientes",
  ];
  const results = await Promise.allSettled(queries.map(query => searchLibrary(query)));
  const combined = [];
  const seen = new Set();
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    for (const source of result.value) {
      const key = String(source.documentId || source.name) + ":" + String(source.chunkIndex ?? source.content?.slice(0,80));
      if (!seen.has(key)) { seen.add(key); combined.push(source); }
    }
  }
  return rankRetrievedChunks(combined, queries.join(" "), 5);
}

async function createDietFromLatestAssessment(question, modelKey) {
  const bridge = window.ORBE_NUTRI_BRIDGE;
  if (!bridge?.getContext) throw new Error("Não consegui acessar os dados salvos do ORBE Saúde. Atualize o aplicativo e tente novamente.");
  if (bridge.ready) await bridge.ready;
  const context = bridge.getContext();
  const assessment = context.assessment;
  if (!assessment) throw new Error("Não encontrei uma avaliação física salva. Você não precisa fazer uma nova se já houver uma registrada; verifique o histórico de avaliações.");
  const missing = [];
  if (!(Number(assessment.weight) > 0)) missing.push("peso");
  if (!(Number(assessment.age) > 0)) missing.push("idade");
  if (!(Number(assessment.height) > 0)) missing.push("altura");
  if (!assessment.sex) missing.push("sexo usado na equação");
  if (!(Number(assessment.get) > 0)) missing.push("GET calculado na avaliação mais recente");
  if (missing.length) throw new Error("A avaliação mais recente (" + assessment.date + ") não contém: " + missing.join(", ") + ". Não vou substituir esses dados por valores antigos. Complete os dados necessários e tente novamente.");
  if (!context.focus?.primary) throw new Error("O objetivo principal não está definido na avaliação mais recente. Informe emagrecimento, hipertrofia, recomposição corporal ou manutenção antes de criar a dieta.");
  if (!context.catalog?.length || !context.mealSlots?.length) throw new Error("Não encontrei alimentos com referências nutricionais verificadas para montar o rascunho.");
  setStatus("Consultando os PDFs indexados e estudos científicos gratuitos…");
  let documents = [];
  let literature = [];
  const results = await Promise.allSettled([
    searchLibraryForDiet(context),
    searchScientificLiterature(context.focus?.primary),
  ]);
  if (results[0].status === "fulfilled") documents = results[0].value;
  if (results[1].status === "fulfilled") literature = results[1].value;
  if (!documents.length && !literature.length) setStatus("As fontes externas estão indisponíveis; vou tentar criar o rascunho apenas com a avaliação e a base nutricional local.");
  else setStatus(documents.length + " trechos dos PDFs e " + literature.length + " estudos recuperados. Gerando proposta revisável…");
  const prompt = buildDietDraftPrompt(context, documents, literature);
  let raw = await generateAnswer(prompt, [...documents, ...literature], modelKey, 700, true);
  let parsed = parseDietDraftResponse(raw, context);
  if (!parsed.ok && !parsed.needsInformation) {
    setStatus("A primeira proposta não passou na validação. Pedindo à IA local uma correção antes de mostrar o rascunho…");
    raw = await generateAnswer(prompt + "\n\nA resposta anterior falhou nesta validação: " + parsed.error + " Corrija os cálculos e as regras. Retorne somente o JSON solicitado.", [...documents, ...literature], modelKey, 1200, true);
    parsed = parseDietDraftResponse(raw, context);
  }
  if (!parsed.ok) throw new Error(parsed.error || "A IA não conseguiu produzir um rascunho validável.");
  activeDietDraft = {
    ...parsed.draft,
    dayId: context.dayId,
    assessmentId: assessment.id,
    assessmentDate: assessment.date,
  };
  renderDietDraftCard(activeDietDraft, context);
  const sourceNames = [...documents.map(source => source.name), ...literature.map(source => source.name)];
  renderMessage("assistant", "Preparei um rascunho para " + context.mealSlots.length + " refeições usando a avaliação de " + assessment.date + ". Confira as quantidades, ajuste os alimentos e só então toque em “Aplicar dieta revisada”. A dieta atual permanece intacta até sua aprovação.\n\nMetas propostas: " + parsed.draft.targets.kcal + " kcal · P " + parsed.draft.targets.protein + " g · C " + parsed.draft.targets.carbs + " g · G " + parsed.draft.targets.fat + " g.\n\nFontes recuperadas: " + (sourceNames.join("; ") || "nenhuma fonte externa recuperada") + ".", [...documents, ...literature]);
}


async function loadGenerator(modelKey, onProgress, forceWasm = false) {
  if (generatorPromise && activeModelKey === modelKey && (!forceWasm || activeDevice === "wasm")) return generatorPromise;
  generatorPromise = null;
  activeModelKey = modelKey;
  const model = MODELS[modelKey] || MODELS.small;
  generatorPromise = (async () => {
    onProgress("Carregando o mecanismo gratuito de IA…");
    const { pipeline, env } = await import(TRANSFORMERS_URL);
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    if (env.backends?.onnx?.wasm) {
      env.backends.onnx.wasm.numThreads = Math.max(1, Math.min(2, Number(navigator.hardwareConcurrency || 2)));
    }
    const memoryGb = Number(navigator.deviceMemory || 0);
    const cpuCores = Number(navigator.hardwareConcurrency || 0);
    const constrainedDevice = (memoryGb > 0 && memoryGb <= 4) || (cpuCores > 0 && cpuCores <= 4);
    let device = forceWasm || constrainedDevice ? "wasm" : (navigator.gpu ? "webgpu" : "wasm");
    activeDevice = device;
    try {
      onProgress("Preparando o modelo " + model.label + ". O primeiro download pode ser grande…");
      return await pipeline("text-generation", model.id, {
        dtype: device === "webgpu" ? "q4f16" : "q4",
        device,
        progress_callback: (progress) => {
          if (progress?.status === "progress" && Number.isFinite(progress.progress)) {
            onProgress("Baixando modelo: " + Math.round(progress.progress) + "%");
          } else if (progress?.status === "downloading") {
            onProgress("Baixando arquivos do modelo gratuito…");
          }
        },
      });
    } catch (error) {
      if (device !== "webgpu") throw error;
      onProgress("Acelerador gráfico indisponível; tentando modo compatível…");
      device = "wasm";
      activeDevice = device;
      return pipeline("text-generation", model.id, { dtype: "q4", device });
    }
  })().catch((error) => {
    generatorPromise = null;
    activeModelKey = null;
    activeDevice = null;
    throw error;
  });
  return generatorPromise;
}

async function generateAnswer(question, sources, modelKey, maxNewTokens = 280, structuredOutput = false) {
  let model = await loadGenerator(modelKey, setStatus);
  const prompt = structuredOutput ? String(question) : buildGroundedPrompt(question, sources, chatHistory);
  let formattedPrompt = prompt;
  try {
    if (typeof model.tokenizer?.apply_chat_template === "function") {
      formattedPrompt = await model.tokenizer.apply_chat_template([
        { role: "system", content: "Você é ORBE Nutri. Siga as instruções incluídas no prompt." },
        { role: "user", content: prompt },
      ], { tokenize: false, add_generation_prompt: true });
    }
  } catch {}
  const generationOptions = {
    max_new_tokens: Math.min(maxNewTokens, 700),
    do_sample: false,
    repetition_penalty: 1.08,
    return_full_text: false,
  };
  let output;
  try {
    output = await model(formattedPrompt, generationOptions);
  } catch (error) {
    if (activeDevice !== "webgpu") throw error;
    setStatus("O acelerador gráfico falhou durante a resposta. Mudando para o modo compatível…");
    generatorPromise = null;
    activeModelKey = null;
    activeDevice = null;
    model = await loadGenerator(modelKey, setStatus, true);
    output = await model(formattedPrompt, generationOptions);
  }
  const answer = output?.[0]?.generated_text;
  if (typeof answer !== "string" || !answer.trim()) {
    throw new Error("O modelo não conseguiu gerar uma resposta. Tente novamente.");
  }
  return answer.trim();
}

function renderMessage(role, content, sources = []) {
  const list = document.getElementById("orbeAiMessages");
  const article = makeElement("article", role === "user"
    ? "ml-5 rounded-2xl rounded-br-md bg-violet-600/20 border border-violet-400/20 p-3"
    : "mr-2 rounded-2xl rounded-bl-md bg-slate-900/80 border border-slate-700/70 p-3");
  const label = makeElement("p", "text-[10px] uppercase tracking-wider font-bold mb-1 " +
    (role === "user" ? "text-violet-200" : "text-amber-200"),
  role === "user" ? "Você" : "ORBE Nutri");
  const body = makeElement("p", "text-sm leading-relaxed text-slate-200 whitespace-pre-wrap", content);
  article.append(label, body);
  if (sources.length) {
    const sourceBox = makeElement("div", "mt-3 pt-2 border-t border-slate-700/70 space-y-1");
    sourceBox.append(makeElement("p", "text-[10px] uppercase tracking-wider text-slate-400 font-semibold", "Trechos recuperados"));
    sources.forEach((source, index) => {
      const label = "[Fonte " + (index + 1) + "] " + source.name;
      const link = source.url && /^https:\/\//.test(source.url)
        ? makeElement("a", "block text-[11px] text-amber-200 underline", label)
        : makeElement("p", "text-[11px] text-amber-200", label);
      if (source.url && link.tagName === "A") {
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
      sourceBox.append(link);
    });
    article.append(sourceBox);
  }
  list.append(article);
  list.scrollTop = list.scrollHeight;
}

function isUsableLocalAnswer(answer, sources = []) {
  const text = String(answer || "").trim();
  const words = text.match(/\p{L}{2,}/gu) || [];
  if (text.length < 45 || text.length > 2400 || words.length < 10) return false;
  const uniqueRatio = new Set(words.map(word => word.toLocaleLowerCase("pt-BR"))).size / words.length;
  if (uniqueRatio < 0.38) return false;
  if (sources.length) {
    const citations = [...text.matchAll(/\[Fonte\s+(\d+)\]/gi)].map(match => Number(match[1]));
    if (!citations.length || citations.some(index => !Number.isInteger(index) || index < 1 || index > sources.length)) return false;
  }
  return true;
}

async function sendQuestion(questionOverride = null) {
  if (busy) return;
  const input = document.getElementById("orbeAiQuestion");
  const send = document.getElementById("orbeAiSend");
  const modelSelect = document.getElementById("orbeAiModel");
  // Eventos de clique não são texto: converte somente mensagens explícitas e lê o textarea nos demais casos.
  const question = (typeof questionOverride === "string" ? questionOverride : input.value || "").trim().slice(0, MAX_QUESTION_CHARS);
  if (question.length < 3) {
    setStatus("Escreva uma pergunta com pelo menos três caracteres.", true);
    return;
  }
  busy = true;
  send.disabled = true;
  input.disabled = true;
  document.getElementById("orbeAiWelcome")?.remove();
  renderMessage("user", question);
  input.value = "";
  try {
    if (isDietCreationRequest(question)) {
      await createDietFromLatestAssessment(question, modelSelect.value);
      chatHistory.push({ role: "user", content: question }, { role: "assistant", content: "Rascunho de dieta preparado para revisão; ainda não aplicado." });
    } else {
      setStatus("Recebendo sua mensagem e consultando a biblioteca…");
      let sources = [];
      try {
        sources = await searchLibrary(question);
        setStatus(sources.length
          ? sources.length + " trechos relevantes encontrados. Preparando a IA local…"
          : "Nenhum trecho relevante encontrado. A IA responderá com seu conhecimento geral.");
      } catch (libraryError) {
        setStatus("A biblioteca está indisponível (" + (libraryError?.message || "falha de conexão") + "). Vou responder sem os PDFs.");
      }
      let answer = await generateAnswer(question, sources, modelSelect.value, 180);
      if (!isUsableLocalAnswer(answer, sources)) {
        setStatus("A resposta do modelo não passou na checagem de clareza e referências. Vou priorizar os trechos reais da biblioteca…");
        answer = buildEvidenceFallback(question, sources);
      }
      renderMessage("assistant", answer, sources);
      chatHistory.push({ role: "user", content: question }, { role: "assistant", content: answer });
      setStatus("Resposta gerada no seu dispositivo. Nenhuma API paga foi utilizada.");
    }
    chatHistory = chatHistory.slice(-MAX_HISTORY_MESSAGES);
  } catch (error) {
    setStatus(error?.message || "Não foi possível responder agora.", true);
    renderMessage("assistant", "Não consegui concluir esta resposta. " + (error?.message || "Tente novamente."));
  } finally {
    busy = false;
    send.disabled = false;
    input.disabled = false;
    input.focus();
  }
}

function mountAssistant() {
  const host = document.getElementById("evolutionNutriHost");
  if (!host || document.getElementById("orbeNutriAiCard")) return;
  const card = makeElement("section", "mt-4 bg-card border border-violet-400/20 rounded-3xl p-4 sm:p-5 space-y-4");
  card.id = "orbeNutriAiCard";
  const header = makeElement("div", "space-y-1");
  header.append(
    makeElement("p", "text-[11px] uppercase tracking-wider text-violet-300 font-semibold", "Inteligência local · sem API paga"),
    makeElement("h2", "text-lg font-bold text-white", "ORBE Nutri"),
    makeElement("p", "text-xs text-slate-400 leading-relaxed", "O modelo de IA é baixado uma vez e executado neste dispositivo. As perguntas consultam sua biblioteca privada no ORBE.")
  );
  const createDietButton = makeElement("button", "w-full rounded-xl border border-amber-300/40 bg-amber-400/10 px-4 py-3 text-sm font-bold text-amber-100");
  createDietButton.type = "button";
  createDietButton.textContent = "Criar dieta com a avaliação mais recente";
  const modelLabel = makeElement("label", "block text-xs font-semibold text-slate-300");
  modelLabel.htmlFor = "orbeAiModel";
  modelLabel.textContent = "Modelo local";
  const modelSelect = makeElement("select", "w-full rounded-xl bg-slate-900 border border-slate-700 p-3 text-sm text-white");
  modelSelect.id = "orbeAiModel";
  const memoryGb = Number(navigator.deviceMemory || 0);
  const cpuCores = Number(navigator.hardwareConcurrency || 0);
  const constrainedDevice = (memoryGb > 0 && memoryGb <= 4) || (cpuCores > 0 && cpuCores <= 4);
  for (const [value, model] of Object.entries(MODELS)) {
    const option = makeElement("option", "", model.label);
    option.value = value;
    if (value === "standard" && constrainedDevice) {
      option.disabled = true;
      option.textContent += " · indisponível neste aparelho";
    }
    modelSelect.append(option);
  }
  modelSelect.value = "small";
  const privacy = makeElement("p", "text-[10px] text-slate-500", "O modelo responde localmente. Para buscar fontes, sua pergunta é enviada ao Worker privado do ORBE. O primeiro download pode consumir centenas de MB ou mais; desempenho depende do aparelho e do navegador.");
  const messages = makeElement("div", "max-h-[420px] min-h-[96px] overflow-y-auto space-y-3 rounded-2xl bg-slate-950/50 p-3");
  messages.id = "orbeAiMessages";
  const welcome = makeElement("div", "space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3");
  welcome.id = "orbeAiWelcome";
  welcome.append(
    makeElement("p", "text-sm font-semibold text-slate-200", "Olá! Sou o ORBE Nutri."),
    makeElement("p", "text-xs text-slate-400", "Faça sua primeira pergunta. Depois disso, esta tela inicial desaparece e fica somente a conversa.")
  );
  messages.append(welcome);
  const question = makeElement("textarea", "w-full min-h-[88px] rounded-xl bg-slate-900 border border-slate-700 p-3 text-sm text-white placeholder:text-slate-500");
  question.id = "orbeAiQuestion";
  question.maxLength = MAX_QUESTION_CHARS;
  question.placeholder = "Ex.: Como a ingestão de proteína influencia a hipertrofia?";
  const send = makeElement("button", "w-full rounded-xl px-4 py-3 bg-violet-600 text-white font-bold text-sm disabled:opacity-50");
  send.id = "orbeAiSend";
  send.type = "button";
  send.textContent = "Perguntar ao ORBE Nutri";
  const status = makeElement("p", "text-xs text-slate-400");
  status.id = "orbeAiStatus";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.textContent = "Aguardando sua pergunta. Nenhum modelo foi baixado ainda.";
  const content = makeElement("div", "space-y-4");
  content.id = "orbeAiCardContent";
  content.append(modelLabel, modelSelect, privacy, messages, question, send, status);
  card.append(header, createDietButton, content);
  host.append(card);
  createDietButton.addEventListener("click", () => sendQuestion("Crie uma dieta usando minha avaliação física mais recente salva, consulte os PDFs e estudos científicos e prepare um rascunho para eu revisar antes de aplicar."));
  send.addEventListener("click", (event) => {
    event.preventDefault();
    sendQuestion();
  });
  question.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendQuestion();
    }
  });
  modelSelect.addEventListener("change", () => {
    if (activeModelKey !== modelSelect.value) {
      generatorPromise = null;
      activeModelKey = null;
      activeDevice = null;
      setStatus("Modelo alterado. O novo modelo será carregado quando você enviar a próxima pergunta.");
    }
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("DOMContentLoaded", mountAssistant, { once: true });
  window.addEventListener("orbe:nutrition-assessment", (event) => {
    const question = buildAssessmentDietQuestion(event.detail || {});
    const input = document.getElementById("orbeAiQuestion");
    if (!input || !document.getElementById("orbeAiSend")) {
      setStatus("Não encontrei o orientador nesta tela. Atualize o aplicativo e abra novamente a avaliação.", true);
      return;
    }
    input.value = question;
    if (event.detail?.autoStart) {
      // A avaliação pode preencher o contexto, mas nunca deve iniciar download/inferência sem ação do usuário.
      setStatus("Avaliação recebida. A pergunta está pronta. Toque em “Perguntar ao ORBE Nutri” para iniciar o processamento quando quiser.");
      return;
    }
    setStatus("Avaliação recebida. Confira a pergunta e toque em “Perguntar ao ORBE Nutri” quando quiser iniciar a análise.");
  });
}

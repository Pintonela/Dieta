const WORKER_BASE = "https://dieta-hevy-proxy.lukaobr45.workers.dev";
const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2";
const MODELS = {
  small: { id: "onnx-community/Qwen2.5-0.5B-Instruct", label: "Qwen 0.5B · leve" },
  standard: { id: "onnx-community/Qwen2.5-1.5B-Instruct", label: "Qwen 1.5B · melhor qualidade" },
};
const MAX_QUESTION_CHARS = 1200;
const MAX_HISTORY_MESSAGES = 6;
const MAX_CONTEXT_CHARS = 7600;

let generatorPromise = null;
let activeModelKey = null;
let chatHistory = [];
let busy = false;

export function rankRetrievedChunks(results, query, limit = 5) {
  const terms = [...new Set(String(query || "").toLocaleLowerCase("pt-BR")
    .split(/[^\p{L}\p{N}]+/u).filter((term) => term.length >= 3))];
  return (Array.isArray(results) ? results : [])
    .map((item) => {
      const content = String(item?.content || "");
      const name = String(item?.name || "Documento");
      const haystack = (name + " " + content).toLocaleLowerCase("pt-BR");
      const score = terms.reduce((total, term) => {
        const inTitle = name.toLocaleLowerCase("pt-BR").includes(term) ? 3 : 0;
        const occurrences = haystack.split(term).length - 1;
        return total + inTitle + Math.min(occurrences, 5);
      }, 0);
      return { ...item, name, content, score };
    })
    .filter((item) => item.score > 0 && item.content.trim())
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "pt-BR"))
    .slice(0, limit);
}

export function buildGroundedPrompt(question, sources, history = []) {
  const context = sources.map((source, index) =>
    "[Fonte " + (index + 1) + "] " + source.name + "\n" +
    String(source.content).slice(0, 1500)
  ).join("\n\n").slice(0, MAX_CONTEXT_CHARS);
  const recent = history.slice(-MAX_HISTORY_MESSAGES)
    .map((message) => (message.role === "assistant" ? "ORBE Nutri: " : "Usuário: ") + message.content)
    .join("\n");
  return [
    "Você é ORBE Nutri, um assistente de nutrição esportiva e saúde. Você não é nem representa autores dos documentos.",
    "Responda em português brasileiro, com clareza, precisão e prudência. Priorize os trechos recuperados quando forem pertinentes.",
    "Não invente citações, números, estudos ou recomendações. Cite documentos usados como [Fonte 1], [Fonte 2] etc.",
    "Se os trechos não responderem à pergunta, diga claramente que a biblioteca não trouxe evidência suficiente; separe conhecimento geral de conteúdo dos documentos.",
    "Explique incertezas e diferenças entre evidência científica, opinião de autor e hipótese. Não trate um único e-book como consenso científico.",
    "Não diagnostique nem prescreva medicamentos, hormônios, esteroides, ciclos ou doses. Explique riscos em nível educativo e recomende profissional habilitado para decisões clínicas.",
    "Não altere dieta, metas ou dados do aplicativo. Esta conversa é apenas informativa.",
    context ? "TRECHOS DA BIBLIOTECA:\n" + context : "BIBLIOTECA: nenhum trecho relevante foi recuperado para esta pergunta.",
    recent ? "CONTEXTO RECENTE:\n" + recent : "",
    "PERGUNTA ATUAL: " + question,
    "Responda de forma útil e objetiva. Quando usar a biblioteca, inclua uma seção curta 'Fontes consultadas' com os nomes dos documentos e as referências [Fonte N].",
    "ORBE Nutri:",
  ].filter(Boolean).join("\n\n");
}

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
  const response = await fetch(workerUrl("/api/drive/search?q=" + encodeURIComponent(question)), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Acesso à biblioteca não autorizado. Confira se você está conectado ao ORBE.");
    }
    throw new Error("Não foi possível consultar a biblioteca (" + response.status + ").");
  }
  const payload = await response.json();
  return rankRetrievedChunks(payload.results, question, 5);
}

async function loadGenerator(modelKey, onProgress) {
  if (generatorPromise && activeModelKey === modelKey) return generatorPromise;
  generatorPromise = null;
  activeModelKey = modelKey;
  const model = MODELS[modelKey] || MODELS.small;
  generatorPromise = (async () => {
    onProgress("Carregando o mecanismo gratuito de IA…");
    const { pipeline, env } = await import(TRANSFORMERS_URL);
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    let device = navigator.gpu ? "webgpu" : "wasm";
    try {
      onProgress("Preparando o modelo " + model.label + ". O primeiro download pode ser grande…");
      return await pipeline("text-generation", model.id, {
        dtype: "q4",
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
      return pipeline("text-generation", model.id, { dtype: "q4", device });
    }
  })().catch((error) => {
    generatorPromise = null;
    activeModelKey = null;
    throw error;
  });
  return generatorPromise;
}

async function generateAnswer(question, sources, modelKey) {
  const model = await loadGenerator(modelKey, setStatus);
  const prompt = buildGroundedPrompt(question, sources, chatHistory);
  let formattedPrompt = prompt;
  try {
    if (typeof model.tokenizer?.apply_chat_template === "function") {
      formattedPrompt = await model.tokenizer.apply_chat_template([
        { role: "system", content: "Você é ORBE Nutri. Siga as instruções incluídas no prompt." },
        { role: "user", content: prompt },
      ], { tokenize: false, add_generation_prompt: true });
    }
  } catch {}
  const output = await model(formattedPrompt, {
    max_new_tokens: 280,
    do_sample: true,
    temperature: 0.25,
    repetition_penalty: 1.12,
    return_full_text: false,
  });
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
      sourceBox.append(makeElement("p", "text-[11px] text-amber-200", "[Fonte " + (index + 1) + "] " + source.name));
    });
    article.append(sourceBox);
  }
  list.append(article);
  list.scrollTop = list.scrollHeight;
}

async function sendQuestion() {
  if (busy) return;
  const input = document.getElementById("orbeAiQuestion");
  const send = document.getElementById("orbeAiSend");
  const modelSelect = document.getElementById("orbeAiModel");
  const question = input.value.trim().slice(0, MAX_QUESTION_CHARS);
  if (question.length < 3) {
    setStatus("Escreva uma pergunta com pelo menos três caracteres.", true);
    return;
  }
  busy = true;
  send.disabled = true;
  input.disabled = true;
  renderMessage("user", question);
  input.value = "";
  try {
    setStatus("Pesquisando nos documentos indexados…");
    const sources = await searchLibrary(question);
    setStatus(sources.length
      ? sources.length + " trechos relevantes encontrados. Preparando resposta local…"
      : "Nenhum trecho relevante encontrado. A resposta será baseada no conhecimento geral do modelo.");
    const answer = await generateAnswer(question, sources, modelSelect.value);
    renderMessage("assistant", answer, sources);
    chatHistory.push({ role: "user", content: question }, { role: "assistant", content: answer });
    chatHistory = chatHistory.slice(-MAX_HISTORY_MESSAGES);
    setStatus("Resposta gerada no seu dispositivo. Nenhuma API paga foi utilizada.");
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
  const host = document.getElementById("resumo-visao");
  if (!host || document.getElementById("orbeNutriAiCard")) return;
  const card = makeElement("section", "mt-4 bg-card border border-violet-400/20 rounded-3xl p-4 sm:p-5 space-y-4");
  card.id = "orbeNutriAiCard";
  const header = makeElement("div", "space-y-1");
  header.append(
    makeElement("p", "text-[11px] uppercase tracking-wider text-violet-300 font-semibold", "Inteligência local · sem API paga"),
    makeElement("h2", "text-lg font-bold text-white", "ORBE Nutri"),
    makeElement("p", "text-xs text-slate-400 leading-relaxed", "O modelo de IA é baixado uma vez e executado neste dispositivo. As perguntas consultam sua biblioteca privada no ORBE.")
  );
  const modelLabel = makeElement("label", "block text-xs font-semibold text-slate-300");
  modelLabel.htmlFor = "orbeAiModel";
  modelLabel.textContent = "Modelo local";
  const modelSelect = makeElement("select", "w-full rounded-xl bg-slate-900 border border-slate-700 p-3 text-sm text-white");
  modelSelect.id = "orbeAiModel";
  for (const [value, model] of Object.entries(MODELS)) {
    const option = makeElement("option", "", model.label);
    option.value = value;
    modelSelect.append(option);
  }
  const privacy = makeElement("p", "text-[10px] text-slate-500", "O modelo responde localmente. Para buscar fontes, sua pergunta é enviada ao Worker privado do ORBE. O primeiro download pode consumir centenas de MB ou mais; desempenho depende do aparelho e do navegador.");
  const messages = makeElement("div", "max-h-[420px] min-h-[96px] overflow-y-auto space-y-3 rounded-2xl bg-slate-950/50 p-3");
  messages.id = "orbeAiMessages";
  messages.append(makeElement("p", "text-xs text-slate-400", "Olá! Sou o ORBE Nutri. Posso ajudar a interpretar conteúdos da biblioteca e explicar conceitos de nutrição. Faça uma pergunta para começar."));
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
  card.append(header, modelLabel, modelSelect, privacy, messages, question, send, status);
  host.append(card);
  send.addEventListener("click", sendQuestion);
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
      setStatus("Modelo alterado. O novo modelo será carregado quando você enviar a próxima pergunta.");
    }
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("DOMContentLoaded", mountAssistant, { once: true });
}

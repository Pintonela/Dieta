const WORKER_BASE = "https://dieta-hevy-proxy.lukaobr45.workers.dev";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const FOLDER_STORAGE_KEY = "orbe_nutri_drive_folder_v1";

let accessToken = null;
let accessTokenExpiresAt = 0;
let pdfjsPromise = null;

function element(tag, attributes = {}, text = "") {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([key, value]) => {
    if (key === "className") node.className = value;
    else node.setAttribute(key, value);
  });
  if (text) node.textContent = text;
  return node;
}

function setStatus(message, isError = false) {
  const status = document.getElementById("orbeDriveStatus");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("text-rose-300", isError);
  status.classList.toggle("text-slate-300", !isError);
}

function folderIdFromInput(value) {
  const input = String(value || "").trim();
  const match = input.match(/\/folders\/([A-Za-z0-9_-]{10,200})/);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]{10,200}$/.test(input) ? input : null;
}

async function workerRequest(path, options = {}) {
  if (accessToken && accessTokenExpiresAt && Date.now() >= accessTokenExpiresAt) {
    accessToken = null;
    accessTokenExpiresAt = 0;
  }
  const headers = new Headers(options.headers || {});
  if (accessToken) headers.set("Authorization", "Bearer " + accessToken);
  if (options.body) headers.set("Content-Type", "application/json");
  const response = await fetch(WORKER_BASE + path, {
    credentials: "include",
    cache: "no-store",
    ...options,
    headers,
  });
  if (!response.ok) {
    let message = "Falha na comunicação com a biblioteca.";
    try {
      const payload = await response.json();
      if (payload && typeof payload.error === "string") message = payload.error;
    } catch {}
    if (response.status === 401) {
      accessToken = null;
      accessTokenExpiresAt = 0;
      message += " Conecte novamente sua conta Google.";
    } else if (response.status === 503) {
      message += " Verifique a configuração do Worker e a migration do D1.";
    }
    throw new Error(message);
  }
  return response;
}

async function loadGoogleIdentity() {
  if (window.google?.accounts?.oauth2) return;
  await new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-orbe-google-identity]');
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", () => reject(new Error("Não foi possível carregar a autenticação Google.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.dataset.orbeGoogleIdentity = "true";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Não foi possível carregar a autenticação Google."));
    document.head.appendChild(script);
  });
  if (!window.google?.accounts?.oauth2) throw new Error("A autenticação Google não ficou disponível.");
}

async function connectGoogle() {
  const configResponse = await workerRequest("/api/drive/config");
  const config = await configResponse.json();
  if (!config.clientId) throw new Error("Client ID do Google não configurado no Worker.");
  await loadGoogleIdentity();
  return new Promise((resolve, reject) => {
    const codeClient = window.google.accounts.oauth2.initCodeClient({
      client_id: config.clientId,
      scope: DRIVE_SCOPE,
      ux_mode: "popup",
      callback: async (response) => {
        if (response.error || !response.code) {
          reject(new Error("O Google não autorizou o acesso ao Drive."));
          return;
        }
        try {
          const tokenResponse = await workerRequest("/api/drive/oauth/exchange", {
            method: "POST",
            headers: { "X-Requested-With": "XmlHttpRequest" },
            body: JSON.stringify({ code: response.code }),
          });
          const tokenPayload = await tokenResponse.json();
          if (!tokenPayload.accessToken || !Number.isFinite(tokenPayload.expiresIn)) {
            throw new Error("O Worker não recebeu um token válido do Google.");
          }
          accessToken = tokenPayload.accessToken;
          accessTokenExpiresAt = Date.now() + tokenPayload.expiresIn * 1000 - 60000;
          resolve();
        } catch (error) {
          reject(error);
        }
      },
      error_callback: (error) => reject(new Error(error?.message || "A janela de autorização do Google foi bloqueada.")),
    });
    codeClient.requestCode();
  });
}
async function loadPdfJs() {
  if (window.pdfjsLib) return window.pdfjsLib;
  if (!pdfjsPromise) {
    pdfjsPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-orbe-pdfjs]');
      if (existing) {
        existing.addEventListener("load", () => resolve(window.pdfjsLib), { once: true });
        existing.addEventListener("error", () => reject(new Error("Não foi possível carregar o leitor de PDF.")), { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
      script.async = true;
      script.dataset.orbePdfjs = "true";
      script.onload = () => {
        if (!window.pdfjsLib) reject(new Error("Leitor de PDF indisponível."));
        else {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
          resolve(window.pdfjsLib);
        }
      };
      script.onerror = () => reject(new Error("Não foi possível carregar o leitor de PDF."));
      document.head.appendChild(script);
    }).catch((error) => {
      pdfjsPromise = null;
      throw error;
    });
  }
  return pdfjsPromise;
}

function makeChunks(text) {
  const normalized = text.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!normalized) return [];
  const max = 1400;
  const overlap = 120;
  const chunks = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + max, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(" ", end);
      if (boundary > start + 900) end = boundary;
    }
    const chunk = normalized.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

async function extractPdfText(file) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  if (pdf.numPages > 1000) {
    await pdf.destroy();
    throw new Error("PDF com mais de 1.000 páginas; arquivo ignorado nesta versão.");
  }
  const pages = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      if (pageNumber === 1 || pageNumber % 25 === 0) {
        setStatus("Extraindo texto: página " + pageNumber + " de " + pdf.numPages + " de " + file.name);
      }
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items.map((item) => typeof item.str === "string" ? item.str : "").filter(Boolean).join(" ");
      if (text.trim()) pages.push("[Página " + pageNumber + "] " + text);
    }
    return { text: pages.join("\n\n"), pageCount: pdf.numPages };
  } finally {
    await pdf.destroy();
  }
}

async function listDriveFiles(folderId) {
  const all = [];
  let pageToken = null;
  do {
    const query = new URLSearchParams({ folderId });
    if (pageToken) query.set("pageToken", pageToken);
    const response = await workerRequest("/api/drive/files?" + query.toString());
    const payload = await response.json();
    all.push(...(payload.files || []));
    pageToken = payload.nextPageToken || null;
  } while (pageToken && all.length < 1000);
  return all;
}

async function downloadDrivePdf(fileId) {
  const response = await workerRequest("/api/drive/file/" + encodeURIComponent(fileId));
  const blob = await response.blob();
  if (blob.size > 25 * 1024 * 1024) throw new Error("PDF maior que 25 MB; arquivo ignorado.");
  return new File([blob], "documento.pdf", { type: "application/pdf" });
}

async function sendDocumentChunks(metadata, chunks) {
  const batchSize = 40;
  for (let start = 0; start < chunks.length; start += batchSize) {
    const batch = chunks.slice(start, start + batchSize);
    await workerRequest("/api/drive/index", {
      method: "POST",
      body: JSON.stringify({
        document: metadata,
        chunks: batch,
        reset: start === 0,
        startIndex: start,
        expectedChunks: chunks.length,
      }),
    });
  }
}

async function syncLibrary() {
  const folderInput = document.getElementById("orbeDriveFolder");
  const folderId = folderIdFromInput(folderInput?.value);
  if (!folderId) throw new Error("Cole o link completo da pasta do Google Drive ou o ID dela.");
  localStorage.setItem(FOLDER_STORAGE_KEY, folderId);
  const files = await listDriveFiles(folderId);
  const indexedResponse = await workerRequest("/api/drive/indexed");
  const indexedPayload = await indexedResponse.json();
  const indexed = new Map((indexedPayload.documents || []).map((doc) => [doc.id, doc]));
  const pending = files.filter((file) => {
    const previous = indexed.get(file.id);
    return !previous || Number(previous.size) !== file.size || previous.modifiedTime !== file.modifiedTime;
  });
  if (!files.length) {
    setStatus("Nenhum PDF encontrado diretamente nesta pasta. Confira o link e as permissões.");
    return;
  }
  if (!pending.length) {
    setStatus(files.length + " PDF(s) encontrados. A biblioteca já está atualizada.");
    return;
  }

  let completed = 0;
  let failed = 0;
  for (const item of pending) {
    setStatus("Importando " + (completed + failed + 1) + " de " + pending.length + ": " + item.name);
    try {
      const file = await downloadDrivePdf(item.id);
      const extracted = await extractPdfText(file);
      const chunks = makeChunks(extracted.text);
      const metadata = {
        id: item.id,
        name: item.name,
        mimeType: "application/pdf",
        size: item.size,
        modifiedTime: item.modifiedTime,
      };
      if (!chunks.length) {
        await workerRequest("/api/drive/index", {
          method: "POST",
          body: JSON.stringify({ document: metadata, chunks: [], reset: true, startIndex: 0, expectedChunks: 0 }),
        });
        failed += 1;
        continue;
      }
      await sendDocumentChunks(metadata, chunks);
      completed += 1;
    } catch (error) {
      failed += 1;
      console.warn("ORBE Nutri: falha ao importar PDF", item.name, error);
    }
  }
  setStatus("Importação concluída: " + completed + " documento(s) indexado(s), " + failed + " com falha ou sem texto. Total na pasta: " + files.length + ".");
}

function renderSearchResults(results) {
  const target = document.getElementById("orbeDriveSearchResults");
  target.replaceChildren();
  if (!results.length) {
    target.append(element("p", { className: "text-xs text-slate-400" }, "Nenhum trecho encontrado. Tente outros termos."));
    return;
  }
  for (const result of results) {
    const card = element("article", { className: "rounded-xl border border-slate-700/70 bg-slate-900/50 p-3 space-y-1.5" });
    card.append(
      element("p", { className: "text-xs font-bold text-amber-200" }, result.name || "Documento"),
      element("p", { className: "text-xs leading-relaxed text-slate-300" }, result.content || "")
    );
    target.append(card);
  }
}

function mountCard() {
  const host = document.getElementById("resumo-visao");
  if (!host || document.getElementById("orbeNutriDriveCard")) return;
  const card = element("section", { id: "orbeNutriDriveCard", className: "bg-card border border-slate-700/70 rounded-3xl p-5 space-y-4" });
  const heading = element("div", { className: "space-y-1" });
  heading.append(
    element("p", { className: "text-[11px] uppercase tracking-wider text-amber-300 font-semibold" }, "Conhecimento privado"),
    element("h2", { className: "text-lg font-bold text-white" }, "Biblioteca ORBE Nutri"),
    element("p", { className: "text-xs text-slate-400 leading-relaxed" }, "Conecte uma pasta do Google Drive para importar e pesquisar o texto dos seus PDFs. Os arquivos originais continuam no seu Drive.")
  );
  const connect = element("button", { id: "orbeDriveConnect", type: "button", className: "w-full rounded-xl px-4 py-3 bg-emerald-500 text-slate-950 font-bold text-sm" }, "Conectar conta Google");
  const folder = element("input", { id: "orbeDriveFolder", type: "url", placeholder: "Cole o link da pasta do Google Drive", className: "w-full rounded-xl bg-slate-900 border border-slate-700 p-3 text-sm text-white" });
  const sync = element("button", { id: "orbeDriveSync", type: "button", className: "w-full rounded-xl px-4 py-3 bg-slate-700 text-white font-semibold text-sm" }, "Importar / sincronizar PDFs");
  const status = element("p", { id: "orbeDriveStatus", className: "text-xs text-slate-300", role: "status", "aria-live": "polite" }, "Aguardando conexão.");
  const divider = element("div", { className: "border-t border-slate-700/70 pt-3 space-y-2" });
  const searchLabel = element("label", { for: "orbeDriveSearch", className: "text-xs font-semibold text-slate-200" }, "Pesquisar na biblioteca");
  const searchInput = element("input", { id: "orbeDriveSearch", type: "search", placeholder: "Ex.: hipertrofia, déficit calórico, proteína", className: "w-full rounded-xl bg-slate-900 border border-slate-700 p-3 text-sm text-white" });
  const searchButton = element("button", { id: "orbeDriveSearchButton", type: "button", className: "w-full rounded-xl px-4 py-2.5 bg-violet-600 text-white font-semibold text-sm" }, "Buscar trechos");
  const results = element("div", { id: "orbeDriveSearchResults", className: "space-y-2" });
  divider.append(searchLabel, searchInput, searchButton, results);
  card.append(heading, connect, folder, sync, status, divider);
  host.append(card);

  const savedFolder = localStorage.getItem(FOLDER_STORAGE_KEY);
  if (savedFolder) folder.value = savedFolder;

  connect.addEventListener("click", async () => {
    connect.disabled = true;
    try {
      setStatus("Aguardando autorização do Google…");
      await connectGoogle();
      setStatus("Conta Google conectada nesta sessão. Agora sincronize a pasta.");
    } catch (error) {
      setStatus(error.message || "Não foi possível conectar ao Google.", true);
    } finally {
      connect.disabled = false;
    }
  });

  sync.addEventListener("click", async () => {
    sync.disabled = true;
    try {
      if (!accessToken) await connectGoogle();
      await syncLibrary();
    } catch (error) {
      setStatus(error.message || "Não foi possível sincronizar a biblioteca.", true);
    } finally {
      sync.disabled = false;
    }
  });

  searchButton.addEventListener("click", async () => {
    const query = searchInput.value.trim();
    if (query.length < 3) {
      setStatus("Digite pelo menos três caracteres para pesquisar.", true);
      return;
    }
    searchButton.disabled = true;
    try {
      const response = await workerRequest("/api/drive/search?q=" + encodeURIComponent(query));
      const payload = await response.json();
      renderSearchResults(payload.results || []);
      setStatus((payload.results || []).length + " trecho(s) encontrado(s).");
    } catch (error) {
      setStatus(error.message || "Falha na pesquisa.", true);
    } finally {
      searchButton.disabled = false;
    }
  });
}

window.addEventListener("DOMContentLoaded", mountCard, { once: true });

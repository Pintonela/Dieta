/**
 * Importa um PDF do aparelho para a biblioteca do Norbi, no mesmo formato que o site grava.
 * O PDF é lido em uma página isolada (READER_HTML), que não tem a sessão da pessoa.
 * Só o texto pronto segue para a página autenticada, como dado.
 */

/** Limites do site e do Worker. */
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_PAGES = 1000;
const MAX_CHUNKS = 100_000;
const BATCH_SIZE = 40;
/** Pedidos por visita à página autenticada: poucos, para mostrar o andamento e não estourar o tempo. */
const BATCHES_PER_SCRIPT = 5;
export const SEND_TIMEOUT_MS = 90_000;
/** Múltiplo de 3, para cada pedaço virar base64 sem sobra no meio. */
export const SLICE_BYTES = 768 * 1024;

export type LibraryDocument = { id: string; name: string; mimeType: 'application/pdf'; size: number; modifiedTime: null };

export function problemOfFile(size: number | null | undefined) {
  if (!size) return 'O arquivo está vazio ou não pôde ser lido. Baixe-o no aparelho e tente de novo.';
  return size > MAX_PDF_BYTES ? 'Este PDF passa de 25 MB, o limite da biblioteca. Divida o arquivo e tente de novo.' : null;
}

/** Igual a `makeChunks` de orbe-nutri-drive.js; o teste compara os dois. */
export function makeChunks(text: string) {
  const normalized = text.replace(/\u0000/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const max = 1400;
  const overlap = 120;
  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + max, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(' ', end);
      if (boundary > start + 900) end = boundary;
    }
    const chunk = normalized.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

/** O mesmo PDF recebe sempre o mesmo código: tentar de novo substitui, nunca duplica. */
function idFor(text: string, size: number) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  const hex = (value: number) => (value >>> 0).toString(16).padStart(8, '0');
  return `app-${hex(a ^ (b >>> 16))}${hex(b ^ (a >>> 13))}-${size}`;
}

/** Junta as páginas e prepara o documento. Lança um erro já explicado quando não há o que importar. */
export function prepareDocument(name: string, size: number, pages: { page: number; text: string }[]) {
  const text = pages.filter((entry) => entry.text.trim()).map((entry) => `[Página ${entry.page}] ${entry.text}`).join('\n\n');
  const chunks = makeChunks(text);
  if (!chunks.length) throw new Error('Este PDF não tem texto: parece ser só de imagens, como um documento escaneado. Nada foi enviado.');
  if (chunks.length > MAX_CHUNKS) throw new Error('Este PDF tem texto demais para a biblioteca. Divida o arquivo e tente de novo.');
  const document: LibraryDocument = { id: idFor(text, size), name: name.trim().slice(0, 240) || 'Documento.pdf', mimeType: 'application/pdf', size, modifiedTime: null };
  return { document, chunks };
}

/** O Android às vezes entrega só um número no lugar do nome; nesse caso a pessoa escreve. */
export function nameFromUri(uri: string) {
  let name = uri.split('/').pop() ?? '';
  try {
    name = decodeURIComponent(name);
  } catch {
    // Nome com `%` solto: fica como veio.
  }
  name = name.split(/[/:]/).pop() ?? '';
  return /\.pdf$/i.test(name) ? name.slice(0, 240) : '';
}

/**
 * Procura o mesmo PDF na biblioteca. `same` é certeza (mesmo texto); sem ela, só o tamanho em bytes é igual,
 * como acontece com o arquivo que o site já trouxe do Google Drive com outro código.
 */
export function findImported(body: string, document: LibraryDocument) {
  const { documents } = JSON.parse(body) as { documents?: { id?: unknown; name?: unknown; size?: unknown }[] };
  if (!Array.isArray(documents)) throw new Error('A biblioteca respondeu de um jeito inesperado. Tente de novo.');
  const found = documents.find(({ id }) => id === document.id) ?? documents.find(({ size }) => Number(size) === document.size);
  return found ? { name: String(found.name), same: found.id === document.id } : null;
}

const run = (body: string, input: unknown) => `(async function (input, send) {
  const call = (path, options) => fetch(path, { mode: 'same-origin', credentials: 'same-origin', redirect: 'manual', cache: 'no-store', ...options });
  const refused = (response) => {
    if (response.type === 'opaqueredirect' || response.status === 401) return { type: 'login' };
    return response.ok ? null : { type: 'failed', status: response.status, error: 'library' };
  };
  try {
    ${body}
  } catch (_) {
    send({ type: 'failed', status: 0, error: 'network' });
  }
})(${JSON.stringify(input)}, (result) => window.ReactNativeWebView.postMessage(JSON.stringify(result))); true;`;

export const READ_LIBRARY_SCRIPT = run(`
    const response = await call('/api/drive/indexed');
    send(refused(response) || { type: 'loaded', body: await response.text() });`, null);

/** Um script por parte do documento, para rodar em ordem. Só o primeiro limpa uma tentativa anterior. */
export function buildSendScripts(document: LibraryDocument, chunks: string[]) {
  const step = BATCH_SIZE * BATCHES_PER_SCRIPT;
  return Array.from({ length: Math.ceil(chunks.length / step) }, (_, index) => run(`
    for (let at = 0; at < input.chunks.length; at += ${BATCH_SIZE}) {
      const startIndex = input.start + at;
      const response = await call('/api/drive/index', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        document: input.document, chunks: input.chunks.slice(at, at + ${BATCH_SIZE}), reset: startIndex === 0, startIndex, expectedChunks: input.total,
      }) });
      const problem = refused(response);
      if (problem) return send(problem);
    }
    send({ type: 'loaded', body: '' });`, { document, start: index * step, total: chunks.length, chunks: chunks.slice(index * step, (index + 1) * step) }));
}

export function describeLibraryFailure({ type, status }: { type: string; status?: number }) {
  if (type === 'login') return 'Sua sessão terminou. Entre de novo em Mais.';
  if (status === 403 || status === 404) return 'O servidor ainda não aceita PDFs enviados pelo app.';
  if (status === 503) return 'A biblioteca está indisponível no servidor.';
  if (status === 409) return 'A sua biblioteca está cheia. Toque em “Preciso de ajuda”, em Mais, para liberar espaço.';
  if (status === 400 || status === 413) return 'O servidor não aceitou este documento.';
  return 'Não foi possível falar com o servidor. Confira a internet e tente de novo.';
}

/** Base64 em blocos: `apply` com um arquivo inteiro estouraria a pilha. */
export function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 8192) binary += String.fromCharCode.apply(null, bytes.subarray(at, at + 8192) as unknown as number[]);
  return btoa(binary);
}

export type ReaderMessage =
  | { type: 'ready' | 'next' | 'done' }
  | { type: 'page'; page: number; total: number; text: string }
  | { type: 'error'; code: string };

export function parseReaderMessage(data: string): ReaderMessage {
  const invalid: ReaderMessage = { type: 'error', code: 'invalid' };
  try {
    const message = JSON.parse(data);
    if (message?.type === 'ready' || message?.type === 'next' || message?.type === 'done') return { type: message.type };
    if (message?.type === 'error') return { type: 'error', code: String(message.code) };
    const { type, page, total, text } = message ?? {};
    return type === 'page' && Number.isSafeInteger(page) && Number.isSafeInteger(total) && typeof text === 'string' ? { type, page, total, text } : invalid;
  } catch {
    return invalid;
  }
}

export function describeReaderFailure(code: string) {
  if (code === 'reader') return 'Não foi possível abrir o leitor de PDF. Confira a internet e tente de novo.';
  if (code === 'password') return 'Este PDF tem senha. Salve uma cópia sem senha e tente de novo.';
  if (code === 'pages') return 'Este PDF tem mais de 1.000 páginas. Divida o arquivo e tente de novo.';
  if (code === 'timeout') return 'A leitura demorou demais e foi interrompida. Tente um arquivo menor.';
  if (code === 'memory') return 'O aparelho ficou sem memória para ler este PDF. Tente um arquivo menor.';
  if (code === 'file') return 'Não consegui ler o arquivo. Baixe-o no aparelho e escolha de novo.';
  return 'Este arquivo não parece ser um PDF válido.';
}

export const sliceScript = (base64: string) => `window.orbeReader.add(${JSON.stringify(base64)}); true;`;
export const READ_SCRIPT = 'window.orbeReader.read(); true;';

/** Roda na página isolada. Recebe o arquivo em pedaços e devolve o texto de uma página por vez. */
export const READER_SCRIPT = `(function () {
  const send = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
  const parts = [];
  let started = false;
  window.orbeReader = {
    add(base64) {
      try {
        parts.push(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
        send({ type: 'next' });
      } catch (_) { send({ type: 'error', code: 'file' }); }
    },
    async read() {
      if (started) return;
      started = true;
      let pdf = null;
      try {
        const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
        let at = 0;
        for (const part of parts.splice(0)) { data.set(part, at); at += part.length; }
        pdf = await window.pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
        if (pdf.numPages > ${MAX_PAGES}) return send({ type: 'error', code: 'pages' });
        for (let page = 1; page <= pdf.numPages; page += 1) {
          const current = await pdf.getPage(page);
          const content = await current.getTextContent();
          current.cleanup();
          const text = content.items.map((item) => typeof item.str === 'string' ? item.str : '').filter(Boolean).join(' ');
          send({ type: 'page', page, total: pdf.numPages, text });
        }
        send({ type: 'done' });
      } catch (error) {
        send({ type: 'error', code: error && error.name === 'PasswordException' ? 'password' : 'invalid' });
      } finally {
        if (pdf) pdf.destroy();
      }
    },
  };
  send(window.pdfjsLib && window.pdfjsWorker ? { type: 'ready' } : { type: 'error', code: 'reader' });
})();`;

/** A mesma versão do leitor que o site usa. O navegador recusa o arquivo se ele não bater com o código `integrity`. */
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
// Conferidos em 23/12/2026 com os códigos publicados pelo cdnjs e com os próprios arquivos.
const PDFJS_INTEGRITY = 'sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==';
const WORKER_INTEGRITY = 'sha512-BbrZ76UNZq5BhH7LL7pn9A4TKQpQeNCHOo65/akfelcIBbcVvYWOFQKPXIrykE3qZxYjmDX573oa4Ywsc7rpTw==';

/**
 * Página sem endereço: não pertence ao Norbi e não lê a sessão. A regra de segurança só deixa carregar
 * o leitor e proíbe qualquer outra conexão, então nem um PDF malicioso consegue mandar dados para fora.
 * `pdf.worker` entra como script comum porque o código `integrity` não vale para arquivos de Web Worker.
 */
export const READER_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-orbe'; base-uri 'none'; form-action 'none'">
<script nonce="orbe" crossorigin="anonymous" src="${PDFJS}pdf.min.js" integrity="${PDFJS_INTEGRITY}"></script>
<script nonce="orbe" crossorigin="anonymous" src="${PDFJS}pdf.worker.min.js" integrity="${WORKER_INTEGRITY}"></script>
</head><body><script nonce="orbe">${READER_SCRIPT}</script></body></html>`;

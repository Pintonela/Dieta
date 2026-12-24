import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import {
  buildSendScripts, describeLibraryFailure, findImported, makeChunks, MAX_PDF_BYTES, nameFromUri, parseReaderMessage, prepareDocument, problemOfFile,
  READ_LIBRARY_SCRIPT, READ_SCRIPT, READER_HTML, READER_SCRIPT, SLICE_BYTES, sliceScript, toBase64,
} from '../src/data/cloud-library.ts';

const site = readFileSync(new URL('../../orbe-nutri-drive.js', import.meta.url), 'utf8');
const longText = (words: number) => Array.from({ length: words }, (_, index) => `palavra${index}`).join(' ');

test('corta o texto exatamente como o site', () => {
  const start = site.indexOf('function makeChunks');
  const siteChunks = vm.runInNewContext(`(${site.slice(start, site.indexOf('\nasync function extractPdfText'))})`) as (text: string) => string[];
  for (const text of ['', ' \n\t ', 'curto', longText(5000), 'x'.repeat(5000), `a\u0000b\t\tc\n\n\n\n${longText(400)}  `]) {
    assert.deepEqual(makeChunks(text), [...siteChunks(text)]);
  }
});

test('confere o tamanho antes de ler', () => {
  assert.equal(problemOfFile(MAX_PDF_BYTES), null);
  assert.match(problemOfFile(MAX_PDF_BYTES + 1) ?? '', /25 MB/);
  assert.match(problemOfFile(0) ?? '', /vazio/);
});

test('monta o documento com páginas marcadas, código estável e aviso para PDF só de imagens', () => {
  const pages = [{ page: 1, text: 'Proteína' }, { page: 2, text: '  ' }, { page: 3, text: 'Sono' }];
  const { document, chunks } = prepareDocument(' Livro inventado.pdf ', 1234, pages);
  assert.deepEqual(chunks, ['[Página 1] Proteína\n\n[Página 3] Sono']);
  assert.equal(document.name, 'Livro inventado.pdf');
  assert.match(document.id, /^[A-Za-z0-9_-]{10,200}$/);
  assert.equal(prepareDocument('Outro nome.pdf', 1234, pages).document.id, document.id);
  assert.notEqual(prepareDocument('Livro inventado.pdf', 1234, pages.slice(1)).document.id, document.id);
  assert.throws(() => prepareDocument('foto.pdf', 10, [{ page: 1, text: ' ' }]), /não tem texto/);
  const find = (...documents: unknown[]) => findImported(JSON.stringify({ documents }), document);
  assert.deepEqual(find({ id: 'do-google-drive', name: 'Do Drive.pdf', size: 1234 }, { id: document.id, name: 'Do app.pdf', size: 1234 }), { name: 'Do app.pdf', same: true });
  assert.deepEqual(find({ id: 'do-google-drive', name: 'Do Drive.pdf', size: 1234 }), { name: 'Do Drive.pdf', same: false });
  assert.equal(find({ id: 'do-google-drive', name: document.name, size: 99 }), null);
});

test('aproveita o nome do arquivo só quando ele existe', () => {
  assert.equal(nameFromUri('content://documentos/document/primary%3ADownload%2FSono%20e%20treino.pdf'), 'Sono e treino.pdf');
  assert.equal(nameFromUri('content://documentos/document/msf%3A123'), '');
  assert.equal(nameFromUri('file:///pasta/100%.pdf'), '100%.pdf');
});

/** Roda o script como a página autenticada rodaria e devolve a única resposta. */
function runScript(script: string, fetch: (path: string, options: any) => Promise<unknown>) {
  return new Promise<any>((resolve) => {
    vm.runInNewContext(script, { fetch, window: { ReactNativeWebView: { postMessage: (data: string) => resolve(JSON.parse(data)) } } });
  });
}

test('envia em lotes de 40, em ordem, limpando só no primeiro', async () => {
  const chunks = Array.from({ length: 450 }, (_, index) => `trecho ${index} "</script>" \u2028`);
  const { document } = prepareDocument('Livro.pdf', 10, [{ page: 1, text: 'x' }]);
  const sent: any[] = [];
  const scripts = buildSendScripts(document, chunks);
  assert.equal(scripts.length, 3);
  for (const script of scripts) {
    const answer = await runScript(script, async (path, options) => {
      assert.equal(path, '/api/drive/index');
      assert.equal(options.mode, 'same-origin');
      sent.push(JSON.parse(options.body));
      return new Response('{}');
    });
    assert.equal(answer.type, 'loaded');
  }
  assert.deepEqual(sent.flatMap((body) => body.chunks), chunks);
  assert.ok(sent.every((body) => body.chunks.length <= 40 && body.expectedChunks === 450));
  assert.deepEqual(sent.map((body) => body.startIndex), Array.from({ length: 12 }, (_, index) => index * 40).filter((start) => start < 450));
  assert.deepEqual(sent.map((body) => body.reset), sent.map((_, index) => index === 0));
});

test('para no primeiro erro e explica', async () => {
  const [script] = buildSendScripts(prepareDocument('Livro.pdf', 10, [{ page: 1, text: 'x' }]).document, Array(100).fill('a'));
  let calls = 0;
  const refused = await runScript(script, async () => { calls++; return new Response('{}', { status: 403 }); });
  assert.equal(calls, 1);
  assert.match(describeLibraryFailure(refused), /ainda não aceita/);
  assert.equal((await runScript(READ_LIBRARY_SCRIPT, async () => ({ type: 'opaqueredirect', status: 0 }))).type, 'login');
  assert.equal((await runScript(READ_LIBRARY_SCRIPT, async () => { throw new Error('sem rede'); })).error, 'network');
});

/** Leitor com um pdf.js de mentira: confere só a nossa parte da conversa. */
function reader(pdfjsLib: unknown) {
  const messages: any[] = [];
  const window: any = { pdfjsLib, pdfjsWorker: {}, ReactNativeWebView: { postMessage: (data: string) => messages.push(parseReaderMessage(data)) } };
  const context = vm.createContext({ window, atob });
  vm.runInContext(READER_SCRIPT, context);
  return { messages, run: (script: string) => vm.runInContext(script, context), window };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('o leitor recebe o arquivo em pedaços e devolve o texto por página', async () => {
  const bytes = Uint8Array.from({ length: 20_000 }, (_, index) => index % 256);
  let received: any;
  const page = (words: unknown[]) => ({ getTextContent: async () => ({ items: words.map((str) => ({ str })) }), cleanup() {} });
  const { messages, run } = reader({ getDocument: (options: any) => {
    received = options;
    return { promise: Promise.resolve({ numPages: 2, getPage: async (number: number) => (number === 1 ? page(['Olá', '', undefined, 'mundo']) : page([])), destroy() {} }) };
  } });
  run(sliceScript(toBase64(bytes.subarray(0, 9000))));
  run(sliceScript(toBase64(bytes.subarray(9000))));
  run(READ_SCRIPT);
  run(READ_SCRIPT);
  await settle();
  assert.deepEqual([...received.data], [...bytes]);
  assert.equal(received.isEvalSupported, false);
  assert.deepEqual(messages, [{ type: 'ready' }, { type: 'next' }, { type: 'next' }, { type: 'page', page: 1, total: 2, text: 'Olá mundo' }, { type: 'page', page: 2, total: 2, text: '' }, { type: 'done' }]);
  assert.equal(SLICE_BYTES % 3, 0);
});

test('o leitor explica senha, excesso de páginas, arquivo inválido e falta do pdf.js', async () => {
  const codeOf = async (promise: () => Promise<unknown>) => {
    const { messages, run } = reader({ getDocument: () => ({ promise: promise() }) });
    run(READ_SCRIPT);
    await settle();
    return messages.at(-1).code;
  };
  assert.equal(await codeOf(async () => { throw Object.assign(new Error(), { name: 'PasswordException' }); }), 'password');
  assert.equal(await codeOf(async () => { throw new Error(); }), 'invalid');
  assert.equal(await codeOf(async () => ({ numPages: 1001, destroy() {} })), 'pages');
  assert.deepEqual(reader(undefined).messages, [{ type: 'error', code: 'reader' }]);
  assert.deepEqual(parseReaderMessage('{"type":"page","page":"1"}'), { type: 'error', code: 'invalid' });
});

test('a página do leitor não abre conexões e só aceita o pdf.js conferido', () => {
  assert.match(READER_HTML, /default-src 'none'; script-src 'nonce-orbe'/);
  assert.doesNotMatch(READER_HTML, /connect-src|unsafe-|workers\.dev/);
  const external = READER_HTML.match(/<script[^>]* src=[^>]*>/g) ?? [];
  assert.equal(external.length, 2);
  for (const tag of external) assert.match(tag, /src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/pdf\.js\/3\.11\.174\/[^"]+" integrity="sha512-[A-Za-z0-9+/]{86}=="/);
  // O script embutido não pode fechar a própria marcação.
  assert.doesNotMatch(READER_SCRIPT, /<\/script/i);
});

import type { Topic } from '@/domain/goals';
import type { Note } from '@/domain/nutri-brain';

/** Conversa do Norbi com o Worker, usando a sessão do Access. */
const run = (body: string, input: unknown) => `(async function (input, send) {
  const call = (path, options) => fetch(path, { mode: 'same-origin', credentials: 'same-origin', redirect: 'manual', cache: 'no-store', ...options });
  const post = (path, value) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  const login = (response) => response.type === 'opaqueredirect' || response.status === 401;
  try {
    ${body}
  } catch (_) {
    send({ type: 'failed', status: 0, error: 'network' });
  }
})(${JSON.stringify(input)}, (result) => window.ReactNativeWebView.postMessage(JSON.stringify(result))); true;`;

/** Lê estudos, caderno e PDFs. Uma parte que falha não derruba as outras. */
export const buildGatherScript = (topics: Topic[], question = '') => run(`
    const failed = [];
    let expired = false;
    const read = async (name, path) => {
      const response = await call(path);
      if (login(response)) { expired = true; return null; }
      if (response.ok) return response.json();
      failed.push(name);
      return null;
    };
    const [notes, results, indexed] = await Promise.all([
      read('caderno', '/api/nutri/notes'),
      input.question ? read('pdfs', '/api/drive/search?q=' + encodeURIComponent(input.question)) : null,
      read('pdfs', '/api/drive/indexed'),
    ]);
    const evidence = [];
    // Um tema por vez: o PubMed limita pedidos seguidos.
    for (const topic of input.topics) { if (expired) break; const found = await read('estudos', '/api/nutri/evidence?topic=' + topic); if (found) evidence.push(found); }
    if (expired) return send({ type: 'login' });
    send({ type: 'loaded', body: JSON.stringify({ evidence, notes: notes ? notes.notes : [], library: indexed || results ? { documents: indexed ? indexed.documents : [], results: results ? results.results : [] } : null, failed: [...new Set(failed)] }) });`, { topics, question: question.trim().slice(0, 160) });

const answer = `
    if (login(response)) return send({ type: 'login' });
    if (!response.ok) return send({ type: 'failed', status: response.status, error: 'nutri' });
    send({ type: 'loaded', body: await response.text() });`;
export const buildAiScript = (prompt: string) => run(`const response = await post('/api/nutri/ai', input);${answer}`, { prompt });
/** Só os nomes de alimentos vão junto: nada da conta da pessoa. */
export const buildPlateScript = (image: string, foods: string[]) => run(`const response = await post('/api/nutri/plate', input);${answer}`, { image, foods });
/** Print da dieta escrita: também só a imagem e os nomes de alimentos. */
export const buildDietPrintScript = (image: string, foods: string[]) => run(`const response = await post('/api/nutri/plate', input);${answer}`, { image, foods, kind: 'diet' });
export const buildNoteScript = (change: Note | { id: string; remove: true }) => run(`const response = await post('/api/nutri/notes', input);${answer}`, change);

export const AI_TIMEOUT_MS = 90_000;

export function describeNutriFailure({ type, status }: { type: string; status?: number }) {
  if (type === 'login') return 'Sua sessão terminou. Entre de novo em Mais.';
  if (status === 404 || status === 503) return 'Esta parte ainda não foi ligada no servidor.';
  if (status === 429) return 'O limite de pedidos à IA de hoje acabou. Ela volta às 21h, no horário de Brasília.';
  if (status === 422) return 'Tem comida demais em uma imagem só. Mande em duas ou mais imagens.';
  if (status === 409) return 'O caderno está cheio. Apague uma anotação antiga.';
  if (status === 400) return 'O servidor não aceitou o texto. Confira o tamanho.';
  return 'Não foi possível falar com o servidor. Confira a internet e tente de novo.';
}

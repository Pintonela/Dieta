/** Interpreta a biblioteca de PDFs: documentos já importados e trechos que tratam da pergunta. */
import { rankRetrievedChunks } from './nutri-core.mjs';
import { normalize } from './nutri-foods.ts';

export type LibraryDocument = { id: string; name: string };
export type Passage = {
  id: string; title: string; text: string;
  /** Página de onde o texto saiu; null quando o trecho começa no meio de uma página sem marca. */
  page: number | null;
  /** Sem página exata, a próxima marca diz até onde procurar. */
  before: number | null;
};
export type Library = { documents: LibraryDocument[]; passages: Passage[] };

const MAX_EXCERPT = 420;
const STOP_WORDS = new Set('para com sem uma uns umas dos das que qual quais como quando onde sobre isso essa esse mais menos muito muita meu minha seu sua the and for with from this that quantidade quantidades'.split(' '));

/** Mesmo recorte do Worker: palavras com 3 letras ou mais, comparadas pelo começo. */
export const searchTerms = (question: string) => [...new Set(question.trim().slice(0, 160).toLowerCase().split(/[^\p{L}\p{N}]+/u)
  .filter((term) => term.length >= 3 && !STOP_WORDS.has(term)).map((term) => normalize(term).slice(0, 5)))].slice(0, 5);

/** O texto traz `[Página N]` no começo de cada página; o corte em pedaços pode partir a primeira marca. */
function pagesOf(content: string) {
  const parts = content.replace(/^P?á?g?i?n?a (\d+)\]/, '[Página $1]').replace(/^\s*\d*\]/, '').split(/\[Página (\d+)\]/);
  const pages: { page: number | null; before: number | null; text: string }[] = [];
  for (let index = 0; index < parts.length; index += 2) {
    pages.push({ page: index ? Number(parts[index - 1]) : null, before: !index && parts[1] ? Number(parts[1]) : null, text: parts[index].replace(/\[P?á?g?i?n?a?\s?\d*$/, '').trim() });
  }
  return pages.filter(({ text }) => text);
}

/** Frases vizinhas que mais citam a pergunta, sempre de uma única página, para a fonte não ficar errada. */
function bestExcerpt(content: string, terms: string[]) {
  let best = { score: 0, page: null as number | null, before: null as number | null, text: '' };
  for (const { page, before, text } of pagesOf(content)) {
    const sentences = text.split(/(?<=[.!?])\s+/);
    sentences.forEach((_, start) => {
      let excerpt = '';
      for (let end = start; end < sentences.length && (!excerpt || excerpt.length + sentences[end].length < MAX_EXCERPT); end++) excerpt = `${excerpt} ${sentences[end]}`.trim();
      const plain = normalize(excerpt);
      const score = terms.filter((term) => plain.includes(term)).length + terms.filter((term) => normalize(sentences[start]).includes(term)).length / 10;
      if (score > best.score) best = { score, page, before, text: excerpt };
    });
  }
  return best.text.length > MAX_EXCERPT ? { ...best, text: `${best.text.slice(0, MAX_EXCERPT).replace(/\s\S*$/, '')}…` } : best;
}

type Result = { name: string; content: string; documentId?: string; chunkIndex?: number };

export function parseLibrary(body: string, question = ''): Library {
  const raw = JSON.parse(body) as { documents?: unknown; results?: unknown };
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'object' && entry && typeof entry.name === 'string') : []);
  const documents = list(raw.documents).map(({ id, name }) => ({ id: String(id), name }));
  const results: Result[] = list(raw.results).filter(({ content }) => typeof content === 'string');
  const terms = searchTerms(question);
  // A ordem do site exige a palavra inteira; "proteínas" não acharia "proteína". Aí vale a ordem do Worker.
  const ranked: Result[] = rankRetrievedChunks(results, question);
  const passages = (ranked.length ? ranked : results.slice(0, 4)).flatMap((result) => {
    const { text, page, before } = bestExcerpt(result.content, terms);
    // Só o título combina: o trecho não responde nada.
    return text ? [{ id: `${result.documentId}:${result.chunkIndex}`, title: result.name, text, page, before }] : [];
  });
  return { documents, passages };
}

export function sourceLabel({ title, page, before }: Passage) {
  return `${title} · ${page ? `página ${page}` : before ? `antes da página ${before}` : 'página não identificada'}`;
}

/**
 * Baixa a lista aberta de exercícios (Open Exercises Dataset, CC BY 4.0) para `src/data/exercise-library.json`.
 * Rode `node scripts/atualizar-exercicios.mjs` para trazer exercícios novos; ele mostra o que entrou e o que saiu.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const SITE = 'https://laurentwu.github.io/open-exercises-dataset/data/';
const REPO = 'laurentwu/open-exercises-dataset';
const file = new URL('../src/data/exercise-library.json', import.meta.url);
const get = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} respondeu ${response.status}`);
  return response.json();
};

const commit = execFileSync('git', ['ls-remote', `https://github.com/${REPO}.git`, 'refs/heads/main'], { encoding: 'utf8' }).slice(0, 40);
const [index, english] = await Promise.all([get(`${SITE}index.json`), get(`${SITE}en.json`)]);
// A licença pode mudar numa versão futura: sem conferir de novo, nada é trocado.
if (index.license !== 'CC-BY-4.0') throw new Error(`A licença mudou para ${index.license}. A lista atual foi mantida.`);
if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('Versão da lista não reconhecida.');
if (english.exercises.length < 1000) throw new Error('A lista veio menor que o esperado. A atual foi mantida.');

const exercises = english.exercises.filter(({ deprecated }) => !deprecated).map(({ id, name, aliases, category, equipment, muscles, metrics, steps, tips, media }) => (
  { id, name, aliases, category, equipment, primary: muscles.primary, secondary: muscles.secondary, metrics, steps, tips, animated: Boolean(media?.webp) }));
const before = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).exercises.map(({ id }) => id) : [];
const now = new Set(exercises.map(({ id }) => id));
const old = new Set(before);
// As animações ficam presas a esta versão: mudanças lá não alteram o app sem revisão.
writeFileSync(file, `${JSON.stringify({ version: index.version, commit, exercises })}\n`);
console.log(`${exercises.length} exercícios (versão ${index.version}).`);
console.log('Novos:', exercises.filter(({ id }) => !old.has(id)).length, '· Saíram:', before.filter((id) => !now.has(id)).join(', ') || 'nenhum');

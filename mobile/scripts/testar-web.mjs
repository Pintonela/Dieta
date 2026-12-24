/**
 * Teste do app no navegador: sobe uma nuvem simulada (Worker real, banco em memória, Hevy inventado) e abre o Expo web.
 * Só escuta neste computador e nunca acessa a nuvem de verdade. Tudo volta ao começo quando o comando é reiniciado.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

import worker from '../../hevy-worker/src/index.js';
import { createTrainingDatabase } from '../../hevy-worker/test-support/d1-sqlite.js';

const [CLOUD_PORT, WEB_PORT] = [8787, 8090];
const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (days, hour = 18) => { const date = new Date(Date.now() - days * DAY_MS); date.setHours(hour, 15, 0, 0); return date; };
const dateOf = (days) => ago(days, 12).toISOString().slice(0, 10);

const food = (name, key, grams, qty, kcal, p, c, g, f = 0) => ({ name, key, grams, qty, kcal, p, c, g, f, cl: c - f });
const meals = (extra) => [
  { id: 'cafe', title: 'Café da manhã', time: '07:30', items: [
    food('Aveia em flocos', 'aveia', 45 + extra, `${45 + extra} g`, 3.94 * (45 + extra), 0.139 * (45 + extra), 0.666 * (45 + extra), 0.085 * (45 + extra), 0.091 * (45 + extra)),
    food('Ovo inteiro', 'ovo', 120, '2 ovos', 175, 16, 0.7, 11.4),
    food('Morango', 'morango', 90, '90 g', 27, 0.8, 6.1, 0.3, 1.5) ] },
  { id: 'almoco', title: 'Almoço', time: '12:30', items: [
    food('Peito de frango grelhado', 'frango', 150, '150 g', 238.5, 48, 0, 3.75),
    food('Arroz branco cozido', 'arroz', 150, '150 g', 192, 3.8, 42.2, 0.3, 2.4),
    food('Feijão carioca cozido', 'feijao', 100, '100 g', 76, 4.8, 13.6, 0.5, 8.5) ] },
  { id: 'jantar', title: 'Jantar', time: '20:00', items: [food('Peito de frango grelhado', 'frango', 120, '120 g', 190.8, 38.4, 0, 3), food('Legumes cozidos', 'legumes', 150, '150 g', 41, 2.2, 8.3, 0.5, 4.5)] },
];
const row = { version: 1, state_json: JSON.stringify({
  mealsByDay: Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((day, index) => [day, meals(index * 5)])),
  checks: {}, checkDates: {}, macroDietBaseByDay: {}, photos: [], exams: [],
  measurements: [[13, 79.4, 17.2, 85], [48, 80.1, null, 86.5], [95, 81.6, 18.9, 88]].map(([days, weight, bf, waist], index) => ({ id: `teste-${index}`, date: dateOf(days), weight, bf, waist,
    sex: 'male', age: 35, metrics: { height: 178 }, energy: { status: 'calculated', tmb: 1700, get: 2400 },
    dietaryFocus: { primary: 'recomposição corporal', secondary: 'hipertrofia', tertiary: 'ganho de massa muscular', trainingDays: 'seg,ter,qui,sex', trainingLevel: 'intermediário', trainingType: 'musculação', mealCount: '4' } })),
}) };

const stateDb = { prepare: () => ({ bind: (_owner, json, version) => ({
  first: async () => ({ ...row }),
  run: async () => {
    if (row.version !== version) return { meta: { changes: 0 } };
    Object.assign(row, { state_json: json, version: version + 1 });
    return { meta: { changes: 1 } };
  },
}) }) };
// Treinos usam um SQLite em memória, com a migração de verdade. Sem ele (Node antigo), o app cai na leitura direta.
const trainingDb = await createTrainingDatabase();
const DB = {
  prepare: (sql) => (/training_|orbe_nutri_/.test(sql) && trainingDb ? trainingDb : stateDb).prepare(sql),
  batch: (statements) => trainingDb.batch(statements),
};
const env = { ALLOWED_ORIGIN: 'https://pintonela.github.io', ALLOWED_EMAIL: 'teste@example.com', HEVY_API_KEY: 'teste', DB };
// IA inventada: responde com um texto fixo que cita a primeira fonte e, no pedido de dieta, falha de propósito para mostrar o caminho das regras.
env.AI = { run: async (_, { messages }) => ({ choices: [{ message: { content: messages[1].content.startsWith('TAREFA') ? 'sem dieta' : 'Resposta inventada para teste: comece por cerca de 1,6 g por kg [Fonte 1]. Esta citação não existe [Fonte 99].' } }] }) };
const ctx = { access: { getIdentity: async () => ({ email: 'teste@example.com' }) } };

const set = (type, weight_kg, reps, rpe = null) => ({ type, weight_kg, reps, rpe });
const TITLES = ['Peito e tríceps', 'Costas e bíceps', 'Pernas', 'Ombros'];
const kg = (index) => 40 + Math.round((90 - index) / 5) * 2.5;
const workouts = Array.from({ length: 90 }, (_, index) => ({
  id: `treino-${index}`, title: TITLES[index % TITLES.length], updated_at: ago(1 + index * 2).toISOString(), start_time: ago(1 + index * 2).toISOString(), end_time: new Date(ago(1 + index * 2).getTime() + 3_600_000).toISOString(),
  exercises: [
    { title: 'Supino da casa', exercise_template_id: 'SUPINO', sets: [set('warmup', 20, 15), set('normal', kg(index), 10), set('normal', kg(index), 8, 8.5), set('failure', kg(index), 6, 10)] },
    { title: 'Barra da praça', exercise_template_id: 'BARRA', sets: [set('normal', null, 12), set('normal', null, 1)] },
    { title: 'Prancha do tapete', exercise_template_id: 'PRANCHA', sets: [{ type: 'normal', duration_seconds: 45 }, { type: 'normal', duration_seconds: 90 }] },
    { title: 'Esteira', sets: [{ type: 'normal', distance_meters: 5250, duration_seconds: 1830 }] },
    { title: 'Exercício sem registro', sets: [{ type: 'normal' }] },
  ],
}));
const template = (id, title, muscle, equipment, type = 'weight_reps', others = []) =>
  ({ id, title, type, primary_muscle_group: muscle, secondary_muscle_groups: others, equipment, is_custom: false, thumbnail_url: null });
const templates = [
  template('SUPINO', 'Supino da casa', 'chest', 'barbell', 'weight_reps', ['triceps', 'shoulders']), template('BARRA', 'Barra da praça', 'lats', 'none', 'bodyweight_reps', ['biceps']),
  template('PRANCHA', 'Prancha do tapete', 'abdominals', 'none', 'duration'), { ...template('CUSTOM', 'Remada do quintal', 'upper_back', 'dumbbell'), is_custom: true },
  ...['chest', 'lats', 'quadriceps', 'shoulders', 'biceps', 'glutes'].flatMap((muscle, group) => Array.from({ length: 40 }, (_, index) =>
    template(`INV${group}X${index}`, `Exercício inventado ${group + 1}.${index + 1}`, muscle, ['barbell', 'dumbbell', 'machine'][index % 3]))),
];
const target = (weight_kg, start, end) => ({ type: 'normal', weight_kg, reps: null, rep_range: { start, end }, distance_meters: null, duration_seconds: null, custom_metric: null });
const routines = [
  { id: 'rotina-a', title: 'Peito inventado', folder_id: null, updated_at: ago(20).toISOString(), created_at: ago(40).toISOString(), exercises: [
    { index: 0, title: 'Supino da casa', exercise_template_id: 'SUPINO', superset_id: null, rest_seconds: 90, pinned_notes: [], sets: [{ ...target(20, null, null), type: 'warmup', reps: 15, rep_range: null }, target(60, 8, 12), target(60, 8, 12)] },
    { index: 1, title: 'Prancha do tapete', exercise_template_id: 'PRANCHA', superset_id: null, rest_seconds: null, pinned_notes: [], sets: [{ type: 'normal', duration_seconds: 60 }] }] },
  // Campo que o PUT não aceita: serve para ver o aviso de perda.
  { id: 'rotina-b', title: 'Costas inventadas', folder_id: 3, updated_at: ago(10).toISOString(), created_at: ago(40).toISOString(), exercises: [
    { index: 0, title: 'Barra da praça', exercise_template_id: 'BARRA', superset_id: null, rest_seconds: 120, pinned_notes: [{ id: 'n1', content: 'Sem balanço' }], campo_inventado: 'x', sets: [target(null, 6, 10)] }] },
];

const article = (id, title, type, year) => `<PubmedArticle><PMID Version="1">${id}</PMID><PubDate><Year>${year}</Year></PubDate><ISOAbbreviation>Rev Teste</ISOAbbreviation><ArticleTitle>${title}</ArticleTitle><AbstractText Label="CONCLUSIONS">Invented conclusion for tests.</AbstractText><Author ValidYN="Y"><LastName>Phillips</LastName><Initials>SM</Initials></Author><PublicationType UI="D">${type}</PublicationType></PubmedArticle>`;

/** Hevy e PubMed inventados: nada sai deste computador. */
globalThis.fetch = async (input, { method = 'GET', body } = {}) => {
  const { hostname, pathname, searchParams } = new URL(String(input));
  if (hostname === 'eutils.ncbi.nlm.nih.gov') return pathname.endsWith('esearch.fcgi') ? Response.json({ esearchresult: { idlist: ['1', '2', '3'] } })
    : new Response(article(1, 'Invented meta-analysis of protein', 'Meta-Analysis', 2024) + article(2, 'Invented trial', 'Randomized Controlled Trial', 2023) + article(3, 'Invented opinion', 'Editorial', 2024));
  const [page, size] = [Number(searchParams.get('page')), Number(searchParams.get('pageSize'))];
  const list = (name, items) => Response.json({ page, page_count: Math.max(1, Math.ceil(items.length / size)), [name]: items.slice((page - 1) * size, page * size) });
  if (method === 'POST' && pathname === '/v1/exercise_templates') {
    const { exercise } = JSON.parse(body);
    templates.push({ ...template(`NOVO${templates.length}`, exercise.title, exercise.muscle_group, exercise.equipment_category, exercise.exercise_type, exercise.other_muscles), is_custom: true });
    return Response.json({ id: templates.length });
  }
  const routine = routines.find(({ id }) => pathname === `/v1/routines/${id}`);
  if (method === 'PUT' && routine) {
    const sent = JSON.parse(body).routine;
    const exercises = sent.exercises.map((exercise, index) => ({ ...exercise, index, title: templates.find(({ id }) => id === exercise.exercise_template_id)?.title ?? 'Desconhecido' }));
    Object.assign(routine, sent, { exercises, updated_at: new Date().toISOString() });
    return Response.json({ routine });
  }
  if (method !== 'GET') return new Response('', { status: 404 });
  if (routine) return Response.json({ routine });
  if (pathname === '/v1/workouts') return list('workouts', workouts);
  if (pathname === '/v1/workouts/count') return Response.json({ workout_count: workouts.length });
  if (pathname === '/v1/workouts/events') return list('events', []);
  if (pathname === '/v1/routines') return list('routines', routines);
  if (pathname === '/v1/exercise_templates') return list('exercise_templates', templates);
  return new Response('', { status: 404 });
};

// Um PDF inventado na biblioteca, importado pela mesma rota que o site usa.
if (trainingDb) await worker.fetch(new Request('https://orbe.example.workers.dev/api/drive/index', { method: 'POST', headers: { Origin: env.ALLOWED_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({
  document: { id: 'pdf-teste-0001', name: 'Guia de teste.pdf', mimeType: 'application/pdf', size: 1000 }, reset: true, startIndex: 0, expectedChunks: 1, chunks: ['[Página 3] Texto inventado: a proteína ajuda na recuperação muscular.'] }) }), env, ctx);

createServer(async (request, response) => {
  const cors = { 'Access-Control-Allow-Origin': `http://localhost:${WEB_PORT}`, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST' };
  if (request.method === 'OPTIONS') return response.writeHead(204, cors).end();
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const origin = 'https://orbe.example.workers.dev';
  const headers = new Headers({ 'Content-Type': request.headers['content-type'] ?? 'application/json' });
  if (request.method !== 'GET') headers.set('Origin', origin);
  headers.set('Sec-Fetch-Site', 'same-origin');
  const result = await worker.fetch(new Request(origin + request.url, { method: request.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), env, ctx);
  response.writeHead(result.status, { ...cors, 'Content-Type': 'application/json' }).end(await result.text());
}).listen(CLOUD_PORT, '127.0.0.1');

const expo = spawn('npx', ['expo', 'start', '--web', '--port', String(WEB_PORT)], { cwd: new URL('..', import.meta.url), stdio: 'inherit', shell: true });
expo.on('exit', (code) => process.exit(code ?? 0));

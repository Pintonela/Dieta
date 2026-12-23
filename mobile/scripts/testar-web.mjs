/**
 * Teste do app no navegador: sobe uma nuvem simulada (Worker real, banco em memória, Hevy inventado) e abre o Expo web.
 * Só escuta neste computador e nunca acessa a nuvem de verdade. Tudo volta ao começo quando o comando é reiniciado.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

import worker from '../../hevy-worker/src/index.js';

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
  measurements: [[13, 79.4, 17.2, 85], [48, 80.1, null, 86.5], [95, 81.6, 18.9, 88]].map(([days, weight, bf, waist], index) => ({ id: `teste-${index}`, date: dateOf(days), weight, bf, waist })),
}) };

const DB = { prepare: () => ({ bind: (_owner, json, version) => ({
  first: async () => ({ ...row }),
  run: async () => {
    if (row.version !== version) return { meta: { changes: 0 } };
    Object.assign(row, { state_json: json, version: version + 1 });
    return { meta: { changes: 1 } };
  },
}) }) };
const env = { ALLOWED_ORIGIN: 'https://pintonela.github.io', ALLOWED_EMAIL: 'teste@example.com', HEVY_API_KEY: 'teste', DB };
const ctx = { access: { getIdentity: async () => ({ email: 'teste@example.com' }) } };

const set = (type, weight_kg, reps, rpe = null) => ({ type, weight_kg, reps, rpe });
const workouts = ['Peito e tríceps', 'Costas e bíceps', 'Pernas', 'Ombros', 'Peito', 'Costas', 'Pernas'].map((title, index) => ({
  id: `treino-${index}`, title, start_time: ago(1 + index * 2).toISOString(), end_time: new Date(ago(1 + index * 2).getTime() + 3_600_000).toISOString(),
  exercises: [
    { title: 'Supino reto com barra', sets: [set('warmup', 40, 15), set('normal', 82.5 - index * 2.5, 10), set('normal', 82.5 - index * 2.5, 8, 8.5), set('failure', 82.5 - index * 2.5, 6, 10)] },
    { title: 'Barra fixa', sets: [set('normal', null, 12), set('normal', null, 1)] },
    { title: 'Prancha', sets: [{ type: 'normal', duration_seconds: 45 }, { type: 'normal', duration_seconds: 90 }] },
    { title: 'Esteira', sets: [{ type: 'normal', distance_meters: 5250, duration_seconds: 1830 }] },
    { title: 'Exercício sem registro', sets: [{ type: 'normal' }] },
  ],
}));
globalThis.fetch = async (input) => {
  const { searchParams } = new URL(String(input));
  const [page, size] = [Number(searchParams.get('page')), Number(searchParams.get('pageSize'))];
  return Response.json({ workouts: workouts.slice((page - 1) * size, page * size) });
};

createServer(async (request, response) => {
  const cors = { 'Access-Control-Allow-Origin': `http://localhost:${WEB_PORT}`, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT' };
  if (request.method === 'OPTIONS') return response.writeHead(204, cors).end();
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const origin = 'https://orbe.example.workers.dev';
  const headers = new Headers({ 'Content-Type': request.headers['content-type'] ?? 'application/json' });
  if (request.method === 'PUT') headers.set('Origin', origin);
  const result = await worker.fetch(new Request(origin + request.url, { method: request.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), env, ctx);
  response.writeHead(result.status, { ...cors, 'Content-Type': 'application/json' }).end(await result.text());
}).listen(CLOUD_PORT, '127.0.0.1');

const expo = spawn('npx', ['expo', 'start', '--web', '--port', String(WEB_PORT)], { cwd: new URL('..', import.meta.url), stdio: 'inherit', shell: true });
expo.on('exit', (code) => process.exit(code ?? 0));

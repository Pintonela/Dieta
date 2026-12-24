import assert from 'node:assert/strict';
import test from 'node:test';

import worker from '../../hevy-worker/src/index.js';
import { READ_WORKOUTS_SCRIPT } from '../src/data/cloud-workouts.ts';
import { parseBackup } from '../src/domain/orbe-state.ts';
import { changeOf, seriesOf } from '../src/domain/progress.ts';
import { describeSet, lastSevenDays, parseTraining, previousTop, type SetDetail, topSet } from '../src/domain/workouts.ts';

const ORIGIN = 'https://dieta-hevy-proxy.example.workers.dev';
const wednesday = new Date(2026, 11, 23, 12);
const at = (daysAgo: number, hour = 8) => new Date(2026, 11, 23 - daysAgo, hour).toISOString();
const workout = (id: string, daysAgo: number, extra = {}) => ({ id, title: 'Treino', startTime: at(daysAgo), durationSeconds: 3600, exercises: [{ title: 'Supino', sets: 3 }], ...extra });

const set = (values: Partial<SetDetail>): SetDetail => ({ type: null, weightKg: null, reps: null, distanceMeters: null, durationSeconds: null, rpe: null, ...values });

test('descreve cada tipo de série sem inventar o que falta', () => {
  assert.equal(describeSet(set({ weightKg: 82.5, reps: 10 })), '82,5 kg × 10');
  assert.equal(describeSet(set({ weightKg: 0, reps: 10 })), '0 kg × 10');
  assert.equal(describeSet(set({ weightKg: 20, durationSeconds: 45 })), '20 kg · 45 s');
  assert.equal(describeSet(set({ reps: 1 })), '1 repetição');
  assert.equal(describeSet(set({ distanceMeters: 5250, durationSeconds: 1830 })), '5,25 km · 30:30 min');
  assert.equal(describeSet(set({ distanceMeters: 400, durationSeconds: 3725 })), '400 m · 1:02:05');
  assert.equal(describeSet(set({})), null);
});

test('a maior carga ignora aquecimento e séries sem peso', () => {
  const top = (details: SetDetail[] | null) => topSet({ title: 'Supino', sets: null, details });
  assert.equal(top([set({ type: 'warmup', weightKg: 100, reps: 1 }), set({ weightKg: 80, reps: 8 }), set({ weightKg: 80, reps: 10 })])?.reps, 10);
  assert.equal(top([set({ reps: 12 }), set({ weightKg: 0, reps: 5 })]), null);
  assert.equal(top(null), null);
});

test('funciona com o Worker antigo, que só informa a quantidade', () => {
  const [{ exercises }] = parseTraining(JSON.stringify({ workouts: [workout('a', 0)] }), wednesday).workouts;
  assert.deepEqual(exercises, [{ title: 'Supino', sets: 3, details: null }]);
});

/** Script real do app contra o Worker real, com o Hevy simulado. */
async function read(pages: (page: number) => Response, access = true) {
  const original = globalThis.fetch;
  const log = console.error;
  console.error = () => {};
  const asked: number[] = [];
  globalThis.fetch = (async (input: any) => {
    const page = Number(new URL(String(input)).searchParams.get('page'));
    asked.push(page);
    return pages(page);
  }) as typeof fetch;
  const env = { ALLOWED_ORIGIN: 'https://pintonela.github.io', ALLOWED_EMAIL: 'dono@example.com', HEVY_API_KEY: 'teste' };
  const ctx = access ? { access: { getIdentity: async () => ({ email: 'dono@example.com' }) } } : {};
  try {
    const result = await new Promise<any>((resolve) => {
      new Function('fetch', 'window', READ_WORKOUTS_SCRIPT)(
        (path: string, { method = 'GET' }: RequestInit) => worker.fetch(new Request(ORIGIN + path, { method, headers: method === 'GET' ? {} : { Origin: ORIGIN } }), env, ctx),
        { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } },
      );
    });
    return { result, asked };
  } finally {
    globalThis.fetch = original;
    console.error = log;
  }
}
const hevy = (ids: number[]) => Response.json({ workouts: ids.map((id) => ({ id: `w${id}`, title: `Treino ${id}`, start_time: at(id), end_time: at(id, 9), exercises: [{ title: 'Supino', sets: [{ type: 'warmup', weight_kg: 40, reps: 12 }, { type: 'normal', weight_kg: 80 - id, reps: 10, rpe: 8 }], notes: 'SEGREDO' }], note: 'SEGREDO' })) });

test('busca as páginas até acabar e entrega só o necessário', async () => {
  const { result, asked } = await read((page) => hevy(page === 1 ? [0, 1, 2, 3, 4] : [5]));
  assert.equal(result.type, 'loaded');
  assert.deepEqual(asked, [1, 2]);
  assert.doesNotMatch(result.body, /SEGREDO/);
  const training = parseTraining(result.body, wednesday);
  assert.equal(training.workouts.length, 6);
  assert.equal(training.more, false);
  assert.deepEqual(training.workouts[0], { id: 'w0', title: 'Treino 0', startTime: at(0), durationSeconds: 3600, exercises: [{ title: 'Supino', sets: 2, details: [
    set({ type: 'warmup', weightKg: 40, reps: 12 }), set({ type: 'normal', weightKg: 80, reps: 10, rpe: 8 }),
  ] }] });
  const before = previousTop(training, training.workouts[0], 'Supino');
  assert.deepEqual([before?.set.weightKg, before?.startTime], [79, at(1)]);
  assert.equal(previousTop(training, training.workouts[5], 'Supino'), null);
  assert.equal(previousTop(training, training.workouts[0], 'Remada'), null);
});

test('mantém a primeira página quando a seguinte falha', async () => {
  const { result } = await read((page) => (page === 1 ? hevy([0, 1, 2, 3, 4]) : new Response('', { status: 404 })));
  const training = parseTraining(result.body, wednesday);
  assert.equal(training.workouts.length, 5);
  assert.equal(training.more, true);
  assert.equal(lastSevenDays(training, wednesday).complete, false);
});

test('avisa quando a sessão terminou ou o Hevy falhou', async () => {
  assert.equal((await read(() => hevy([0]), false)).result.type, 'login');
  assert.equal((await read(() => new Response('', { status: 500 }))).result.type, 'failed');
});

test('resume hoje e os seis dias anteriores', () => {
  const training = parseTraining(JSON.stringify({ more: true, workouts: [
    workout('a', 0), workout('b', 0, { startTime: at(0, 9), durationSeconds: null }), workout('c', 6, { exercises: [{ title: 'Corrida', sets: null }] }), workout('d', 7),
  ] }), wednesday);
  const week = lastSevenDays(training, wednesday);
  assert.deepEqual([week.sessions, week.trainedDays, week.durationSeconds, week.sets, week.complete], [3, 2, 7200, 6, true]);
  assert.deepEqual(week.days.map((day) => day.trained), [true, false, false, false, false, false, true]);
});

test('dado ausente não vira zero e resposta inválida é recusada', () => {
  const week = lastSevenDays(parseTraining(JSON.stringify({ workouts: [workout('a', 0, { durationSeconds: null, exercises: [] })] }), wednesday), wednesday);
  assert.deepEqual([week.durationSeconds, week.sets], [null, null]);
  assert.throws(() => parseTraining('<html>'), /Hevy/);
  assert.equal(parseTraining(JSON.stringify({ workouts: [null, { id: 1 }, workout('a', 1), workout('a', 1)] })).workouts.length, 1);
});

test('a evolução usa só medidas informadas e não completa a última avaliação', () => {
  const { measurements } = parseBackup(JSON.stringify({ mealsByDay: {}, measurements: [
    { id: '1', date: '2026-10-01', weight: 82, bf: 20 },
    { id: '2', date: '2026-11-01', weight: 81 },
    { id: '3', date: '2026-12-01', weight: 80, bf: 18, waist: 86 },
    { id: 'm-init', date: '2026-12-20', weight: 50 },
  ] }));
  assert.deepEqual(seriesOf(measurements, 'bodyFat'), [{ date: '2026-10-01', value: 20 }, { date: '2026-12-01', value: 18 }]);
  assert.deepEqual(changeOf(measurements, 'bodyFat'), { difference: -2, since: '2026-10-01' });
  assert.equal(changeOf(measurements, 'waist'), null);
  assert.equal(changeOf(measurements.slice(1), 'bodyFat'), null);
});

import assert from 'node:assert/strict';
import test from 'node:test';

import worker from '../../hevy-worker/src/index.js';
import { createTrainingDatabase } from '../../hevy-worker/test-support/d1-sqlite.js';
import { BRING_EXERCISES_SCRIPT, BRING_HISTORY_SCRIPT, buildReadScript, buildSendScript, READ_CATALOG_SCRIPT, READ_ROUTINES_SCRIPT, READ_WORKOUTS_SCRIPT } from '../src/data/cloud-workouts.ts';
import { EQUIPMENT, EXERCISE_TYPES, filterExercises, mergeExercises, MUSCLES, outcomeOf, parseCatalog, problemOf } from '../src/domain/training-catalog.ts';
import { addExercise, finish, payloadOf, setField, startEmpty, toggleSet } from '../src/domain/live-workout.ts';
import { exercisesOf, groupTargets, historyOf, parseExercises, parseHistory, parseRoutines, progressOf } from '../src/domain/training.ts';
import { isOwn, joinWorkouts, parseTraining, type Workout } from '../src/domain/workouts.ts';

const ORIGIN = 'https://dieta-hevy-proxy.example.workers.dev';
const at = (day: number, hour = 12) => new Date(2026, 5, day, hour).toISOString();
const hevyWorkout = (index: number) => ({ id: `w${index}`, title: `Treino ${index}`, start_time: at(1 + index), updated_at: at(1 + index),
  exercises: [{ title: 'Supino', exercise_template_id: 'ABC', sets: [{ type: 'normal', weight_kg: 50 + index, reps: 10 }] }] });

/** Scripts reais do app contra o Worker real, com Hevy inventado. */
async function cloud(migrated = true) {
  const DB = await createTrainingDatabase({ migrated });
  const env: Record<string, unknown> = { ALLOWED_ORIGIN: 'https://pintonela.github.io', ALLOWED_EMAIL: 'dono@example.com', HEVY_API_KEY: 'teste', DB };
  const hevy = {
    workouts: Array.from({ length: 45 }, (_, index) => hevyWorkout(index)).reverse(),
    templates: [{ id: 'ABC', title: 'Supino', type: 'weight_reps', primary_muscle_group: 'chest', equipment: 'barbell', is_custom: false }] as Record<string, unknown>[],
    routine: { id: 'r1', title: 'Peito', exercises: [{ title: 'Supino', exercise_template_id: 'ABC', sets: [{ type: 'normal', reps: 10 }] }] },
    writes: [] as string[], down: false,
  };
  const run = async (script: string, access = true) => {
    const [original, log] = [globalThis.fetch, console.error];
    console.error = () => {};
    globalThis.fetch = (async (input: unknown, options: RequestInit = {}) => {
      const url = new URL(String(input));
      if (hevy.down) return new Response('', { status: 500 });
      if (options.method === 'POST' || options.method === 'PUT') { hevy.writes.push(String(options.body)); return Response.json({}); }
      if (url.pathname.endsWith('/count')) return Response.json({ workout_count: hevy.workouts.length });
      if (url.pathname === '/v1/routines/r1') return Response.json({ routine: hevy.routine });
      const [page, size] = [Number(url.searchParams.get('page')), Number(url.searchParams.get('pageSize'))];
      const [name, list] = url.pathname === '/v1/workouts' ? ['workouts', hevy.workouts] : url.pathname === '/v1/routines' ? ['routines', [hevy.routine]]
        : url.pathname === '/v1/exercise_templates' ? ['exercise_templates', hevy.templates] : ['events', []];
      return Response.json({ page, page_count: Math.max(1, Math.ceil(list.length / size)), [name as string]: list.slice((page - 1) * size, page * size) });
    }) as typeof fetch;
    const ctx = access ? { access: { getIdentity: async () => ({ email: 'dono@example.com' }) } } : {};
    try {
      return await new Promise<any>((resolve) => {
        new Function('fetch', 'window', script)(
          (path: string, { method = 'GET', headers, body }: RequestInit) => worker.fetch(new Request(ORIGIN + path, { method, headers: { ...(headers as object), ...(method === 'GET' ? {} : { Origin: ORIGIN }) }, body }), env, ctx),
          { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } },
        );
      });
    } finally {
      globalThis.fetch = original;
      console.error = log;
    }
  };
  return { run, hevy, supported: DB !== null };
}

test('importa o histórico, continua a leitura pelas páginas e mostra a evolução', async (t) => {
  const { run, hevy, supported } = await cloud();
  if (!supported) return t.skip('Node sem SQLite');
  // Abrir o app não fala com o Hevy; só o botão de trazer.
  assert.equal(parseTraining((await run(READ_WORKOUTS_SCRIPT)).body).workouts.length, 0);
  for (let sync = { done: false }; !sync.done;) ({ sync } = JSON.parse((await run(BRING_HISTORY_SCRIPT)).body));
  const first = parseTraining((await run(READ_WORKOUTS_SCRIPT)).body);
  assert.deepEqual([first.workouts.length, first.more, first.sync?.done, first.sync?.stored, first.sync?.expected, first.sync?.paused], [20, true, true, 45, 45, false]);
  assert.equal(first.workouts[0].exercises[0].templateId, 'ABC');
  let all = first.workouts;
  for (let next = first.next; next;) {
    const page = parseTraining((await run(buildReadScript(`workouts?limit=20&before=${encodeURIComponent(next)}`))).body);
    all = joinWorkouts(all, page.workouts);
    next = page.next;
  }
  assert.deepEqual([all.length, all[0].id, all[44].id], [45, 'w44', 'w0']);
  assert.deepEqual(parseExercises((await run(buildReadScript('exercises'))).body).map(({ id, sessions }) => [id, sessions]), [['ABC', 45]]);
  const progress = progressOf(parseHistory((await run(buildReadScript('exercise?id=ABC'))).body));
  assert.deepEqual([progress?.latest.value, progress?.first.value, progress?.difference, progress?.points.length], [94, 50, 44, 45]);
  // Hevy fora do ar: o que já está guardado continua abrindo.
  hevy.down = true;
  const paused = parseTraining((await run(READ_WORKOUTS_SCRIPT)).body);
  assert.deepEqual([paused.workouts.length, paused.sync?.paused], [20, false]);
  assert.equal((await run(BRING_HISTORY_SCRIPT)).type, 'failed');
  assert.equal((await run(READ_WORKOUTS_SCRIPT, false)).type, 'login');
});

test('sem a migração, a leitura avisa que falta', async (t) => {
  const { run, supported } = await cloud(false);
  if (!supported) return t.skip('Node sem SQLite');
  assert.equal((await run(READ_WORKOUTS_SCRIPT)).status, 503);
  assert.equal((await run(READ_CATALOG_SCRIPT)).status, 503);
});

test('exercícios e rotinas vêm uma vez e ficam guardados', async (t) => {
  const { run, hevy, supported } = await cloud();
  if (!supported) return t.skip('Node sem SQLite');
  assert.equal(parseCatalog((await run(READ_CATALOG_SCRIPT)).body).exercises.length, 0);
  assert.equal(JSON.parse((await run(BRING_EXERCISES_SCRIPT)).body).sync.done, true);
  assert.equal(parseRoutines((await run(READ_ROUTINES_SCRIPT)).body).routines.length, 1);
  hevy.down = true;
  const catalog = parseCatalog((await run(READ_CATALOG_SCRIPT)).body);
  assert.deepEqual([catalog.done, catalog.exercises.map(({ id }) => id)], [true, ['ABC']]);
  assert.equal(hevy.writes.length, 0);
});

test('só trata como não enviado o que com certeza não foi', () => {
  const loaded = (status: number, code: string | null = null) => outcomeOf({ type: 'loaded', body: JSON.stringify({ status, code }) });
  assert.deepEqual([loaded(200), loaded(404), loaded(503), loaded(400), loaded(422, 'limit'), loaded(502, 'unknown'), loaded(524), outcomeOf({ type: 'failed' }), outcomeOf({ type: 'login' })],
    ['ok', 'missing', 'missing', 'rejected', 'limit', 'unknown', 'unknown', 'unknown', 'login']);
});

const set = (values: object) => ({ type: 'normal', ...values });
const session = (id: string, day: number, sets: object[] | null, hour = 12) => ({ workoutId: id, startTime: at(day, hour), workoutTitle: 'Treino', setDetails: sets });
const progressFrom = (sessions: object[]) => progressOf(parseHistory(JSON.stringify({ title: 'X', more: false, sessions })));

test('a evolução escolhe a medida que existe e não transforma ausência em zero', () => {
  const load = progressFrom([session('d', 4, [set({ reps: 8 })]), session('c', 3, [set({ weightKg: 60, reps: 5 })]), session('b', 2, null), session('a', 1, [set({ weightKg: 60, reps: 8 }), { type: 'warmup', weightKg: 200, reps: 1 }])]);
  assert.deepEqual([load?.label, load?.latest.session.workoutId, load?.record.session.workoutId, load?.difference, load?.points.length], ['Carga', 'c', 'c', 0, 2]);
  assert.deepEqual([progressFrom([session('a', 1, [set({ reps: 12 })])])?.label, progressFrom([session('a', 1, [set({ reps: 12 })])])?.difference], ['Repetições', null]);
  assert.equal(progressFrom([session('a', 1, [set({ distanceMeters: 5250, durationSeconds: 1800 })])])?.latest.value, 5.25);
  assert.equal(progressFrom([session('a', 1, [set({ durationSeconds: 90 })])])?.latest.value, 1.5);
  assert.equal(progressFrom([session('a', 1, [set({ reps: 0, weightKg: 0 })]), session('b', 2, null)]), null);
  // Dois treinos no mesmo dia viram um ponto, e o exercício repetido no treino, uma sessão.
  const day = progressFrom([session('b', 1, [set({ weightKg: 50 })], 18), session('b', 1, [set({ weightKg: 70 })], 18), session('a', 1, [set({ weightKg: 60 })], 8)]);
  assert.deepEqual([day?.points.map(({ value }) => value), day?.marks.length], [[70], 2]);
});

test('sem histórico no servidor, usa os treinos do aparelho', () => {
  const workouts: Workout[] = parseTraining(JSON.stringify({ workouts: [2, 1].map((day) => ({ id: day, startTime: at(day), exercises: [{ title: 'Supino', setDetails: [set({ weightKg: 40 + day })] }] })) })).workouts;
  assert.deepEqual(exercisesOf(workouts), [{ id: 'Supino', title: 'Supino', sessions: 2, lastTime: at(2) }]);
  assert.equal(progressOf(historyOf(workouts, 'Supino'))?.difference, 1);
  assert.equal(historyOf(workouts, 'Outro').sessions.length, 0);
});

test('busca e filtros do catálogo', () => {
  const entry = (id: string, title: string, muscle: string, otherMuscles: string[] = [], equipment = 'barbell') => ({ id, title, custom: false, type: null, muscle, otherMuscles, equipment, image: null });
  const items = mergeExercises([entry('1', 'Tríceps na polia', 'triceps', [], 'machine'), entry('2', 'Supino', 'chest', ['triceps'])], [
    { id: '2', title: 'Supino', sessions: 3, lastTime: at(1) }, { id: 'velho', title: 'Apagado', sessions: 1, lastTime: at(2) }]);
  const ids = (filter: object) => filterExercises(items, { query: '', onlyDone: false, muscle: '', equipment: '', ...filter }).map(({ id }) => id);
  assert.deepEqual(ids({}), ['velho', '2', '1']);
  assert.deepEqual(ids({ query: ' POLIA triceps ' }), ['1']);
  assert.deepEqual(ids({ muscle: 'triceps' }), ['1', '2']);
  assert.deepEqual(ids({ equipment: 'machine' }), ['1']);
  assert.deepEqual(ids({ onlyDone: true }), ['velho', '2']);
  assert.deepEqual([Object.keys(MUSCLES).length, Object.keys(EQUIPMENT).length, Object.keys(EXERCISE_TYPES).length], [20, 9, 8]);
  assert.match(problemOf({ title: ' ', type: '', muscle: '', equipment: '', otherMuscles: [] }) ?? '', /nome/);
  assert.equal(problemOf({ title: 'A', type: 'duration', muscle: 'other', equipment: 'none', otherMuscles: [] }), null);
});

test('séries iguais da rotina viram uma linha, com faixa de repetições', () => {
  const { routines } = parseRoutines(JSON.stringify({ more: false, routines: [{ id: 'r', title: '', exercises: [{ title: 'Supino', sets: [
    { type: 'warmup', weightKg: 20, reps: 15 }, set({ weightKg: 60, repsFrom: 8, repsTo: 12 }), set({ weightKg: 60, repsFrom: 8, repsTo: 12 }), set({ repsFrom: 10, repsTo: null }), set({}),
  ] }, { title: 'Sem séries', sets: null }] }] }));
  assert.equal(routines[0].title, 'Rotina sem nome');
  assert.deepEqual(groupTargets(routines[0].exercises[0].sets!).map(({ label, target }) => [label, target]), [
    ['Aquecimento', '20 kg × 15'], ['Séries 1 a 2', '60 kg × 8 a 12'], ['Série 3', '10 ou mais repetições'], ['Série 4', null]]);
  assert.equal(routines[0].exercises[1].sets, null);
});

test('o treino concluído no app é guardado no Norbi e aparece no histórico, mesmo com o Hevy fora do ar', async (t) => {
  const { run, hevy, supported } = await cloud();
  if (!supported) return t.skip('Node sem SQLite');
  for (let sync = { done: false }; !sync.done;) ({ sync } = JSON.parse((await run(BRING_HISTORY_SCRIPT)).body));
  hevy.down = true;
  let live = startEmpty(new Date('2026-08-01T10:00:00Z'));
  for (const [index, id] of ['ABC', 'aberta:teste'].entries()) {
    live = addExercise(live, { id, title: `Exercício ${id}`, type: 'weight_reps' }, null);
    live = toggleSet(setField(setField(live, index, 0, 'weight', '100'), index, 0, 'reps', '5'), index, 0);
  }
  const send = buildSendScript('workout/save', payloadOf(finish(live, Date.parse('2026-08-01T11:00:00Z'))));
  assert.deepEqual([outcomeOf(await run(send)), outcomeOf(await run(send)), hevy.writes.length], ['ok', 'ok', 0]);
  const saved = parseTraining((await run(READ_WORKOUTS_SCRIPT)).body);
  assert.deepEqual([saved.workouts[0].exercises.length, saved.workouts.filter(isOwn).length, saved.sync?.own, saved.sync?.stored], [2, 1, 1, 45]);
  assert.equal(progressOf(parseHistory((await run(buildReadScript('exercise?id=ABC'))).body))?.latest.value, 100);
  assert.equal(outcomeOf(await run(buildSendScript('workout/delete', { id: saved.workouts[0].id }))), 'ok');
  assert.equal(parseTraining((await run(READ_WORKOUTS_SCRIPT)).body).sync?.own, 0);
});

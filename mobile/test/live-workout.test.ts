import assert from 'node:assert/strict';
import test from 'node:test';

import * as live from '../src/domain/live-workout.ts';
import type { Routine } from '../src/domain/training.ts';
import { setNames, type Training } from '../src/domain/workouts.ts';

const start = new Date('2026-12-24T10:00:00.000Z');
const blank = { weightKg: null, reps: null, distanceMeters: null, durationSeconds: null };
const target = (extra = {}) => ({ type: 'normal' as const, ...blank, repsFrom: null, repsTo: null, ...extra });
const routine: Routine = { id: 'r', title: 'PUSH', exercises: [
  { templateId: 'BENCH', title: 'Bench Press (Barbell)', restSeconds: 60, sets: [target({ type: 'warmup', weightKg: 20, reps: 15 }), target({ weightKg: 60, repsFrom: 8, repsTo: 12 })] },
  { templateId: 'PLANK', title: 'Plank', restSeconds: null, sets: [target({ durationSeconds: 60 })] },
  { templateId: null, title: 'Sem código', restSeconds: null, sets: null },
] };
const training = { workouts: [{ id: 'w', title: 'PUSH', startTime: '2026-12-20T10:00:00.000Z', durationSeconds: 60, exercises: [
  { title: 'Bench Press (Barbell)', templateId: 'BENCH', sets: 2, details: [{ type: 'warmup', ...blank, weightKg: 20, reps: 12, rpe: null }, { type: 'normal', ...blank, weightKg: 57.5, reps: 9, rpe: null }] }] }] } as Pick<Training, 'workouts'>;
const begin = () => live.startRoutine(routine, [{ id: 'BENCH', type: 'weight_reps' }], training, start);

test('começa pela rotina e completa o que falta com a última vez', () => {
  const workout = begin();
  assert.deepEqual(workout.exercises.map(({ title, fields, restSeconds }) => [title, fields, restSeconds]), [['Bench Press (Barbell)', ['weight', 'reps'], 60], ['Plank', ['duration'], 90]]);
  assert.deepEqual(workout.exercises[0].sets.map(({ weight, reps, hint }) => [weight, reps, hint]), [['20', '15', ''], ['60', '9', 'Meta: 8 a 12 repetições']]);
  const unknown = live.startRoutine(routine, [], null, start);
  assert.deepEqual([unknown.exercises[0].sets[1].reps, unknown.exercises[0].fields], ['', ['weight', 'reps']], 'sem última vez, fica vazio');
  assert.throws(() => live.startRoutine({ ...routine, exercises: [] }, [], null), /não tem exercícios/);
});

test('marcar a série começa o descanso, e a última não', () => {
  let workout = live.toggleSet(begin(), 0, 0, 1000);
  assert.equal(workout.restUntil, 61_000);
  assert.deepEqual([live.restLeft(workout, 1000), live.restLeft(workout, 60_500), live.restLeft(workout, 90_000)], [60, 1, 0]);
  assert.equal(live.restLeft(live.changeRest(workout, 15, 1000), 1000), 75);
  assert.equal(live.changeRest(workout, -90, 1000).restUntil, null);
  assert.equal(live.toggleSet(workout, 0, 0, 5000).restUntil, 61_000, 'desmarcar não reinicia');
  assert.equal(live.currentExercise(workout), 0);
  workout = live.toggleSet(workout, 0, 1, 2000);
  assert.equal(live.currentExercise(workout), 1);
  assert.equal(live.toggleSet(workout, 1, 0, 3000).restUntil, null);
  assert.equal(live.toggleSet(live.setRest(begin(), 0, 0), 0, 0, 1000).restUntil, null, 'descanso desligado');
});

test('séries: mudar, somar, tirar e recusar o que não é número', () => {
  let workout = live.stepField(begin(), 0, 1, 'weight', 1);
  assert.equal(workout.exercises[0].sets[1].weight, '62,5');
  assert.equal(live.stepField(live.setField(workout, 0, 1, 'reps', ''), 0, 1, 'reps', -1).exercises[0].sets[1].reps, '0');
  workout = live.addSet(workout, 0);
  assert.deepEqual([workout.exercises[0].sets.length, workout.exercises[0].sets[2].weight, workout.exercises[0].sets[2].done], [3, '62,5', false]);
  assert.equal(live.removeSet(workout, 0, 0).exercises[0].sets.length, 2);
  for (const reps of ['', '0', '8,5', 'oito']) assert.throws(() => live.toggleSet(live.setField(workout, 0, 1, 'reps', reps), 0, 1), /repeti/i);
  assert.throws(() => live.toggleSet(live.setField(workout, 0, 1, 'weight', '1.000,5'), 0, 1), /peso/);
  assert.equal(live.setField(live.toggleSet(workout, 0, 0), 0, 0, 'reps', '3').exercises[0].sets[0].done, false, 'mudar desmarca');
});

test('trocar o exercício guarda as séries já feitas no antigo', () => {
  const picked = { id: 'DUMB', title: 'Bench Press (Dumbbell)', type: 'weight_reps' };
  assert.deepEqual(live.swapExercise(begin(), 0, picked, null).exercises.map(({ title, sets }) => [title, sets.length]), [['Bench Press (Dumbbell)', 2], ['Plank', 1]]);
  const half = live.swapExercise(live.toggleSet(begin(), 0, 0), 0, picked, training);
  assert.deepEqual(half.exercises.map(({ title, sets }) => [title, sets.length]), [['Bench Press (Barbell)', 1], ['Bench Press (Dumbbell)', 1], ['Plank', 1]]);
  assert.equal(half.exercises[1].sets[0].weight, '', 'a carga do outro exercício não é copiada');
  assert.equal(live.addExercise(live.startEmpty(start), picked, null).exercises[0].sets.length, 3);
});

test('só o que foi feito vai para o Hevy, com o mesmo fim em cada tentativa', () => {
  assert.throws(() => live.finish(begin()), /pelo menos uma série/);
  const end = start.getTime() + 45 * 60_000;
  const done = live.finish(live.toggleSet(begin(), 0, 1), end);
  assert.deepEqual(live.payloadOf(done, true), { title: 'PUSH', startTime: start.toISOString(), endTime: new Date(end).toISOString(), isPrivate: true,
    exercises: [{ templateId: 'BENCH', sets: [{ type: 'normal', weightKg: 60, reps: 9, distanceMeters: null, durationSeconds: null }] }] });
  assert.equal(live.elapsedSeconds(live.changeDuration(done, -5, end), end), 40 * 60);
  assert.equal(live.elapsedSeconds(live.changeDuration(done, 5, end), end), 45 * 60, 'não termina no futuro');
  assert.equal(live.elapsedSeconds(live.finish(live.toggleSet(begin(), 0, 1), start.getTime() + 40 * 3_600_000), 0), 86_400);
  assert.deepEqual([live.clock(65), live.clock(3725)], ['1:05', '1:02:05']);
});

test('o treino guardado no aparelho volta igual, e conteúdo estragado é ignorado', () => {
  const workout = begin();
  assert.deepEqual(live.parseLive(JSON.stringify(workout)), workout);
  for (const content of [null, '', '{', '{"version":1}', '{"version":1,"startedAt":"x","exercises":[]}', JSON.stringify({ ...workout, exercises: [{}] })]) assert.equal(live.parseLive(content), null);
});

test('o esforço vale para a última série de trabalho e só vai ao Hevy de 6 a 10', () => {
  let now = live.addExercise(live.startEmpty(start), { id: 'ABC', title: 'Teste', type: 'weight_reps' }, null);
  for (const set of [0, 1, 2]) now = live.toggleSet(live.setField(now, 0, set, 'reps', '8'), 0, set);
  assert.ok(live.asksEffort(now.exercises[0]));
  const sent = (effort: number | null) => live.payloadOf(live.finish(live.setEffort(now, 0, effort), start.getTime() + 3_600_000), true).exercises[0].sets.map((set) => ('rpe' in set ? set.rpe : null));
  assert.deepEqual([sent(8.5), sent(5), sent(null)], [[null, null, 8.5], [null, null, null], [null, null, null]]);
  const undone = live.toggleSet(live.setEffort(now, 0, 9), 0, 2);
  assert.equal(undone.exercises[0].effort, undefined);
  assert.ok(!live.asksEffort(undone.exercises[0]));
});

test('o aquecimento não herda a carga cheia, e a distância antiga não vira a de hoje', () => {
  const target = { weightKg: null, reps: null, distanceMeters: null, durationSeconds: null, repsFrom: 8, repsTo: 12 };
  const done = (type: 'normal' | 'warmup', weightKg: number | null, rest = {}) => ({ type, weightKg, reps: 8, distanceMeters: null, durationSeconds: null, rpe: null, ...rest });
  const before = (details: ReturnType<typeof done>[]) => ({ workouts: [{ id: 'w', title: 'A', startTime: '2026-12-20T10:00:00Z', exercises: [{ templateId: 'X', title: 'X', sets: details.length, details }] }] }) as unknown as Parameters<typeof live.startRoutine>[2];
  const routine = { id: 'r', title: 'R', exercises: [{ templateId: 'X', title: 'X', restSeconds: 60, sets: [{ ...target, type: 'warmup' as const }, { ...target, type: 'normal' as const }, { ...target, type: 'normal' as const }] }] };
  const weights = (details: ReturnType<typeof done>[]) => live.startRoutine(routine, [{ id: 'X', type: 'weight_reps' }], before(details)).exercises[0].sets.map(({ weight }) => weight);
  assert.deepEqual(weights([done('normal', 80), done('normal', 82.5)]), ['', '80', '82,5']);
  assert.deepEqual(weights([done('warmup', 40), done('normal', 80)]), ['40', '80', '']);
  const run = { ...routine, exercises: [{ ...routine.exercises[0], sets: [{ ...target, repsFrom: null, repsTo: null, durationSeconds: 180, type: 'normal' as const }] }] };
  const [set] = live.startRoutine(run, [{ id: 'X', type: 'distance_duration' }], before([done('normal', null, { reps: null, distanceMeters: 5000, durationSeconds: 1800 })])).exercises[0].sets;
  assert.deepEqual([set.distance, set.duration], ['', '180']);
});

test('aquecimento e preparatórias seguem a carga da Série 1 até a pessoa escrever a dela', () => {
  const picked = { id: 'X', title: 'X', type: 'weight_reps' };
  const { addExercise, addLadder, finish, hintOf, lastOf, payloadOf, setField, startEmpty, swapExercise, takesLadder, toggleSet } = live;
  let now = addLadder(addExercise(startEmpty(), picked, null), 0, true);
  const weights = () => now.exercises[0].sets.map(({ weight }) => weight);
  assert.deepEqual(setNames(now.exercises[0].sets), ['Aquecimento', 'Preparatória 1', 'Preparatória 2', 'Preparatória 3', 'Série 1', 'Série 2', 'Série 3']);
  assert.match(hintOf(now.exercises[0], now.exercises[0].sets[1]), /60%.*Escreva a carga/);
  now = setField(now, 0, 4, 'weight', '100');
  assert.deepEqual(weights(), ['40', '60', '80', '92,5', '100', '', '']);
  now = setField(now, 0, 2, 'weight', '70');
  now = toggleSet(now, 0, 0, 0);
  assert.equal(now.restUntil, 45_000);
  now = setField(now, 0, 4, 'weight', '6');
  assert.deepEqual(weights().slice(0, 5), ['40', '4', '70', '5', '6']);
  assert.equal(takesLadder(now.exercises[0]), false);
  assert.equal(lastOf(now.exercises[0], 1), undefined);
  now = swapExercise(now, 0, { ...picked, id: 'Y', title: 'Y' }, null);
  assert.deepEqual(setNames(now.exercises[1].sets), ['Preparatória 1', 'Preparatória 2', 'Preparatória 3', 'Série 1', 'Série 2', 'Série 3']);
  now = setField(now, 1, 3, 'weight', '50');
  now = finish(toggleSet(now, 1, 0));
  assert.deepEqual(payloadOf(now, true).exercises[1].sets.map(({ type, weightKg, reps }) => [type, weightKg, reps]), [['warmup', 30, 3]]);
});

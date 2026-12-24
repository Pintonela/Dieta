import assert from 'node:assert/strict';
import test from 'node:test';

import { startRoutine } from '../src/domain/live-workout.ts';
import { addToRoutine, changeReps, changeSeconds, changeSets, checkRoutine, copyRoutine, goalNumbers, goalOf, moveIn, newRoutine, readOwnRoutine, removeFrom, swapIn, workSets } from '../src/domain/routines.ts';
import { changePlans, changeRoutines, mergeSaved, parseSaved, plansOf, routinesOf, staysHere, syncRequest, waiting, writeSaved, type SavedItem } from '../src/domain/saved-items.ts';
import type { Routine } from '../src/domain/training.ts';
import type { WorkoutPlan } from '../src/domain/workout-plan.ts';

const bench = { id: 'BENCH', title: 'Bench Press', type: 'weight_reps' };
const plank = { id: 'aberta:plank', title: 'Plank', type: 'duration' };
const routine = (title = 'Peito'): Routine => ({ ...addToRoutine(addToRoutine(newRoutine(), bench), plank), title });

test('monta e edita uma rotina, e ela vira treino com o que cada exercício anota', () => {
  let now = routine();
  assert.deepEqual([goalOf(now.exercises[0]), goalOf(now.exercises[1]), workSets(now.exercises[0])], ['reps', 'tempo', 3]);
  now = changeReps(changeSets(now, 0, 1), 0, 'from', 1);
  assert.deepEqual([workSets(now.exercises[0]), goalNumbers(now.exercises[0]).from, goalNumbers(now.exercises[0]).to], [4, 9, 12]);
  for (let i = 0; i < 5; i += 1) now = changeReps(now, 0, 'from', 1);
  assert.deepEqual([goalNumbers(now.exercises[0]).from, goalNumbers(now.exercises[0]).to], [14, 14], 'o mínimo empurra o máximo');
  for (let i = 0; i < 9; i += 1) now = changeSets(now, 1, -1);
  assert.equal(workSets(now.exercises[1]), 1, 'sempre sobra uma série');
  now = changeSeconds(now, 1, 1);
  assert.equal(goalNumbers(now.exercises[1]).seconds, 35);
  const swapped = swapIn(now, 0, { id: 'FLY', title: 'Fly', type: 'weight_reps' }).exercises[0];
  assert.deepEqual([swapped.templateId, workSets(swapped), goalNumbers(swapped).from], ['FLY', 4, 14]);
  const timed = swapIn(now, 0, plank).exercises[0];
  assert.deepEqual([goalOf(timed), workSets(timed), goalNumbers(timed).seconds], ['tempo', 4, 30]);
  now = moveIn(now, 0, 1);
  assert.deepEqual(now.exercises.map(({ templateId }) => templateId), ['aberta:plank', 'BENCH']);
  assert.equal(moveIn(now, 0, -1), now);
  const live = startRoutine(now, [], null);
  assert.deepEqual(live.exercises.map(({ fields, sets }) => [fields, sets.length]), [[['duration'], 1], [['weight', 'reps'], 4]]);
  assert.deepEqual(readOwnRoutine(JSON.parse(JSON.stringify(now))), now, 'guardar e ler não muda nada');
  assert.throws(() => checkRoutine({ ...now, title: ' ' }), /nome/);
  assert.throws(() => checkRoutine(removeFrom(removeFrom(now, 0), 0)), /exercício/);
});

test('a cópia do Hevy mantém aquecimento e carga, e trazer de novo dá o mesmo id', () => {
  const empty = { reps: null, distanceMeters: null, durationSeconds: null, repsFrom: null, repsTo: null };
  const hevy: Routine = { id: 'r1', title: 'PUSH', exercises: [
    { templateId: 'BENCH', title: 'Bench Press', restSeconds: 120, sets: [{ ...empty, type: 'warmup', weightKg: 20, reps: 12 }, { ...empty, type: 'normal', weightKg: 60, reps: 10 }] },
    { templateId: null, title: 'Stretching', restSeconds: null, sets: null }] };
  const copy = copyRoutine(hevy);
  assert.equal(copy.id, copyRoutine(hevy).id);
  assert.deepEqual([copy.exercises[1].templateId, copy.exercises[1].sets?.length], ['Stretching', 1]);
  const edited = changeReps(changeSets(copy, 0, 1), 0, 'to', 1);
  assert.deepEqual(edited.exercises[0].sets?.map(({ type, weightKg, reps, repsTo }) => [type, weightKg, reps, repsTo]), [['warmup', 20, 12, null], ['normal', 60, null, 11], ['normal', 60, null, 11]]);
  assert.ok(readOwnRoutine(copy));
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 24, 10, minute));
const plan = (id: string, care?: object) => ({ id, title: id, answers: { ...(care ? { care } : {}) }, notes: [], sources: [], createdAt: at(0).toISOString(), exercises: [{ id: 'X', title: 'X', sets: [{}] }] }) as unknown as WorkoutPlan;

/** Nuvem mínima com a mesma regra do Worker: vale a versão mais nova e volta só o que falta. */
function fakeCloud() {
  const rows = new Map<string, SavedItem>();
  return { rows, sync(items: SavedItem[]) {
    const request = syncRequest(items);
    for (const item of request.items) if (item.updatedAt > (rows.get(item.id)?.updatedAt ?? '')) rows.set(item.id, item as SavedItem);
    const known: Record<string, string> = { ...request.known, ...Object.fromEntries(request.items.map(({ id, updatedAt }) => [id, updatedAt])) };
    return mergeSaved(items, request, JSON.stringify({ items: [...rows.values()].filter(({ id, updatedAt }) => known[id] !== updatedAt) }));
  } };
}

test('dois aparelhos ficam iguais: criar, editar, apagar e conflito', () => {
  const cloud = fakeCloud();
  const mine = routine();
  let one = changeRoutines(parseSaved(null), () => [mine], at(1));
  assert.equal(waiting(one), 1);
  one = cloud.sync(parseSaved(writeSaved(one)));
  assert.equal(waiting(one), 0);
  let two = cloud.sync([]);
  assert.deepEqual(routinesOf(two), [mine]);
  // Os dois mudam sem internet: vale a mudança mais nova.
  one = changeRoutines(one, ([entry]) => [{ ...entry, title: 'Do primeiro' }], at(2));
  two = changeRoutines(two, ([entry]) => [{ ...entry, title: 'Do segundo' }], at(3));
  two = cloud.sync(two);
  one = cloud.sync(one);
  assert.deepEqual([routinesOf(one)[0].title, routinesOf(two)[0].title], ['Do segundo', 'Do segundo']);
  two = cloud.sync(changeRoutines(two, () => [], at(4)));
  one = cloud.sync(one);
  assert.deepEqual([routinesOf(one), routinesOf(two), waiting(one)], [[], [], 0]);
  // Relógio atrasado não faz a edição perder para a versão anterior.
  two = cloud.sync(changeRoutines(two, () => [mine], at(0)));
  assert.equal(routinesOf(cloud.sync(one)).length, 1);
});

test('mudança feita durante o envio continua pendente e lista igual não gera envio', () => {
  let items = changeRoutines([], () => [routine('A')], at(1));
  const request = syncRequest(items);
  items = changeRoutines(items, ([entry]) => [{ ...entry, title: 'B' }], at(2));
  items = mergeSaved(items, request, '{"items":[]}');
  assert.deepEqual([waiting(items), routinesOf(items)[0].title], [1, 'B']);
  const synced = mergeSaved(items, syncRequest(items), '{"items":[]}');
  assert.equal(waiting(changeRoutines(synced, (list) => list, at(3))), 0);
  assert.throws(() => mergeSaved(items, request, '{}'));
});

test('treinos antigos do aparelho são aproveitados, e os com cuidado do corpo não saem dele', () => {
  const careful = plan('dor', { areas: ['joelho'], paused: [] });
  const items = parseSaved(JSON.stringify([plan('livre'), careful, { id: 'ruim' }]));
  assert.deepEqual([items.length, waiting(items), items.filter(staysHere).length], [2, 1, 1]);
  assert.ok(!JSON.stringify(syncRequest(items)).includes('joelho'));
  const after = changePlans(items, () => [], at(5));
  assert.deepEqual(after.map(({ id, content }) => [id, content]), [['livre', null]], 'o que nunca foi enviado não deixa rastro');
  assert.equal(plansOf(parseSaved(writeSaved(items))).length, 2);
  assert.deepEqual(parseSaved('{'), []);
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCloudState } from '../src/domain/orbe-state.ts';
import { summarizeWeek } from '../src/domain/week-summary.ts';
import { parseTraining } from '../src/domain/workouts.ts';

// Quarta-feira, 23/12/2026: a janela vai de quinta, 17/12, até hoje.
const now = new Date(2026, 11, 23, 20);
const food = (kcal: number, p: number) => ({ name: 'Alimento', qty: '1', kcal, p, c: 0, g: 0 });
const DAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
const read = (checks: Record<string, [boolean, string]>, measurements: unknown[] = []) => parseCloudState(JSON.stringify({ state: {
  mealsByDay: Object.fromEntries(DAYS.map((day) => [day, day === 'dom' ? [] : [{ id: 'cafe', title: 'Café', items: [food(1000, 50), food(1000, 50)] }]])),
  checks: Object.fromEntries(Object.entries(checks).map(([key, [done]]) => [key, done])), checkDates: Object.fromEntries(Object.entries(checks).map(([key, [, date]]) => [key, date])), measurements,
} }), now);
const day = (id: string, date: string, first = true, second = true) => ({ [`${id}:cafe:0`]: [first, date] as [boolean, string], [`${id}:cafe:1`]: [second, date] as [boolean, string] });
const workout = (id: string, date: Date, exercises: [string, number | null, number, string?][]) => ({
  id, title: id, startTime: date.toISOString(), exercises: exercises.map(([title, weightKg, reps, type = 'normal']) => ({ title, sets: 1, setDetails: [{ type, weightKg, reps }] })) });
const training = (...workouts: unknown[]) => parseTraining(JSON.stringify({ workouts }), now);

test('a média usa só dias registrados por inteiro, e a semana passada não conta', () => {
  const { diet } = summarizeWeek(read({ ...day('qui', '2026-12-17'), ...day('sex', '2026-12-18', true, false), 'sab:cafe:0': [true, '2026-12-19'], ...day('seg', '2026-12-14') }), null, now);
  assert.deepEqual(diet.days.map(({ day: id, status }) => `${id} ${status}`), ['qui full', 'sex full', 'sab part', 'dom empty', 'seg none', 'ter none', 'qua none']);
  assert.equal(diet.full, 2);
  assert.deepEqual([diet.average!.eaten, diet.average!.planned, diet.average!.protein], [1500, 2000, { eaten: 75, planned: diet.average!.protein!.planned, days: 2 }]);
  assert.equal(summarizeWeek(read({}), null, now).diet.average, null);
});

test('as cargas comparam com a última vez antes da semana', () => {
  const { loads, training: week } = summarizeWeek(read({}, [{ id: 'm', date: '2026-12-20', weight: 80, dietaryFocus: { trainingDays: 'seg,qua,sex' } }]), training(
    workout('a', new Date(2026, 11, 22, 18), [['Supino', 80, 8], ['Remada', 60, 10], ['Rosca', 20, 8], ['Leg press', 200, 10], ['Novo', 10, 10], ['Barra assistida (Assisted)', 30, 8], ['Prancha', null, 1]]),
    workout('b', new Date(2026, 11, 18, 18), [['Supino', 82.5, 5], ['Supino', 100, 1, 'warmup']]),
    workout('c', new Date(2026, 11, 16, 18), [['Supino', 80, 10], ['Remada', 60, 8], ['Rosca', 20, 8], ['Leg press', 220, 10], ['Barra assistida (Assisted)', 40, 8], ['Prancha', null, 1]]),
    workout('d', new Date(2026, 11, 10, 18), [['Supino', 120, 1]]),
  ), now);
  assert.deepEqual(loads.map(({ title, trend }) => `${title} ${trend}`), ['Supino up', 'Remada up', 'Rosca same', 'Leg press down']);
  assert.deepEqual([loads[0].now.weightKg, loads[0].before.weightKg, loads[0].since], [82.5, 80, '2026-12-16']);
  assert.deepEqual([week!.trainedDays, week!.planned], [2, 3]);
});

test('os destaques não elogiam nem cobram o que não foi registrado', () => {
  const empty = summarizeWeek(read({}), null, now);
  assert.match(empty.highlights[0], /Nenhum dia foi registrado/);
  assert.equal(empty.highlights.length, 1);
  assert.deepEqual([empty.training, empty.measures], [null, null]);
  const full = { ...day('qui', '2026-12-17'), ...day('sex', '2026-12-18'), ...day('sab', '2026-12-19') };
  assert.deepEqual(summarizeWeek(read(full), null, now).highlights, ['Nos dias registrados, a dieta ficou dentro do plano.']);
  const low = { ...day('qui', '2026-12-17', true, false), ...day('sex', '2026-12-18', true, false), ...day('sab', '2026-12-19') };
  assert.match(summarizeWeek(read(low), null, now).highlights.join(' '), /abaixo do plano.*proteína ficou abaixo/);
  const cared = summarizeWeek(read(low, [{ id: 'm', date: '2026-12-20', weight: 60, dietaryFocus: { health: 'eating' } }]), null, now).highlights.join(' ');
  assert.match(cared, /Leve este resumo/);
  assert.doesNotMatch(cared, /abaixo/, 'quem tem transtorno alimentar não é cobrado por números');
});

test('as medidas trazem a data e dizem quando são antigas', () => {
  const { measures, highlights } = summarizeWeek(read({}, [{ id: 'a', date: '2026-11-01', weight: 80, waist: 85 }, { id: 'b', date: '2026-10-01', weight: 82 }, { id: 'm-init', date: '2026-12-22', weight: 1 }]), null, now);
  assert.deepEqual([measures!.date, measures!.age, measures!.inWeek], ['2026-11-01', 52, false]);
  assert.deepEqual(measures!.items.map(({ value, change }) => [value, change?.difference ?? null]), [[80, -2], [null, null], [85, null]]);
  assert.match(highlights.join(' '), /52 dias/);
});

test('treinos desatualizados não viram falta', () => {
  const measure = [{ id: 'm', date: '2026-12-20', weight: 80, dietaryFocus: { trainingDays: 'seg,qua,sex' } }];
  const old = { ...training(workout('a', new Date(2026, 11, 8, 18), [['Supino', 80, 8]])), fetchedAt: new Date(2026, 11, 9, 20).toISOString() };
  const result = summarizeWeek(read({}, measure), old, now);
  assert.deepEqual([result.training!.known, result.training!.complete, result.training!.staleSince], [false, false, '2026-12-09']);
  assert.ok(!result.highlights.some((note) => /Você treinou/.test(note)));
  assert.equal(summarizeWeek(read({}, measure), { ...old, fetchedAt: now.toISOString() }, now).training!.staleSince, null);
});

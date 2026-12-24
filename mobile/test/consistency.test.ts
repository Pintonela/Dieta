import assert from 'node:assert/strict';
import test from 'node:test';

import { consistencyOf } from '../src/domain/consistency.ts';
import type { Measurement } from '../src/domain/orbe-state.ts';
import { parseTraining } from '../src/domain/workouts.ts';

const now = new Date(2026, 11, 23, 20); // quarta-feira; a semana começou em 21/12
const training = (dates: [number, number][], more = false) => parseTraining(JSON.stringify({ more, workouts: dates.map(([month, day]) => ({ id: `${month}-${day}`, title: 'T', startTime: new Date(2026, month - 1, day, 18).toISOString(), exercises: [] })) }), now);
const assessment = (trainingDays: string) => ({ focus: { trainingDays } }) as unknown as Measurement;
const DATES: [number, number][] = [[12, 21], [12, 14], [12, 16], [12, 18], [12, 7], [12, 9], [12, 11], [12, 2], [11, 25]];

test('a semana em andamento não quebra a sequência, e semana sem histórico não vira zero', () => {
  const result = consistencyOf(training(DATES), assessment('seg,qua,sex'), now)!;
  assert.deepEqual(result.weeks.map(({ days }) => days), [null, null, null, 1, 1, 3, 3, 1]);
  assert.deepEqual([result.goal, result.metWeeks, result.knownWeeks, result.streak], [3, 2, 4, 2]);
  assert.equal(result.weeks[7].start, '2026-12-21');
});

test('com páginas por ler, a semana mais antiga fica ausente; sem dias escolhidos vale a referência do site', () => {
  const result = consistencyOf(training(DATES, true), undefined, now)!;
  assert.deepEqual(result.weeks.map(({ days }) => days), [null, null, null, null, 1, 3, 3, 1]);
  assert.deepEqual([result.goal, result.chosen], [2, false]);
  assert.equal(consistencyOf(training([]), undefined, now), null);
});

test('a semana atual entra quando a meta já foi cumprida, e uma falha encerra a sequência', () => {
  assert.equal(consistencyOf(training([...DATES, [12, 22], [12, 23]]), assessment('seg,qua,sex'), now)!.streak, 3);
  assert.equal(consistencyOf(training(DATES.filter(([, day]) => day !== 18)), assessment('seg,qua,sex'), now)!.streak, 0);
});

test('semana que não foi lida do Hevy fica ausente, e não zerada', () => {
  const stale = { ...training(DATES.filter(([month, day]) => month < 12 || day <= 9)), fetchedAt: new Date(2026, 11, 9, 20).toISOString() };
  const result = consistencyOf(stale, assessment('seg,qua,sex'), now)!;
  assert.deepEqual(result.weeks.slice(-3).map(({ days }) => days), [null, null, null]);
  assert.equal(result.streak, null);
  const paused = { ...training(DATES), sync: { done: true, stored: 9, expected: 9, syncedAt: stale.fetchedAt, paused: true } };
  assert.equal(consistencyOf(paused, undefined, now)!.weeks[7].days, null, 'vale a última leitura do servidor, não a do celular');
});

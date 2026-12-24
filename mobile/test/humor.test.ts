import assert from 'node:assert/strict';
import test from 'node:test';

import { humorOf } from '../src/domain/humor.ts';
import { parseCloudState } from '../src/domain/orbe-state.ts';
import { parseTraining } from '../src/domain/workouts.ts';

// Quarta-feira, 23/12/2026.
const now = new Date(2026, 11, 23, 20);
const DAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
const DATES: Record<string, string> = { qui: '2026-12-17', sex: '2026-12-18', sab: '2026-12-19', dom: '2026-12-20', seg: '2026-12-21', ter: '2026-12-22', qua: '2026-12-23' };
const read = (checks: Record<string, [boolean, string]>, kcal = 500, diet = true) => parseCloudState(JSON.stringify({ state: {
  mealsByDay: Object.fromEntries(DAYS.map((day) => [day, diet ? [{ id: 'cafe', title: 'Café', items: [1, 2].map(() => ({ name: 'Alimento', qty: '1', kcal, p: 1, c: 0, g: 0 })) }] : []])),
  checks: Object.fromEntries(Object.entries(checks).map(([key, [done]]) => [key, done])), checkDates: Object.fromEntries(Object.entries(checks).map(([key, [, date]]) => [key, date])), measurements: [],
} }), now);
const days = (list: string[], done = true, items = [0, 1]) => Object.fromEntries(list.flatMap((day) => items.map((item) => [`${day}:cafe:${item}`, [done, DATES[day]] as [boolean, string]])));
const trainedOn = (...list: number[]) => parseTraining(JSON.stringify({ workouts: list.map((date) => ({ id: String(date), title: 'Treino', startTime: new Date(2026, 11, date, 18).toISOString(), exercises: [{ title: 'Supino', sets: 1, setDetails: [{ type: 'normal', weightKg: 50, reps: 8 }] }] })) }), now);
const mood = (...args: Parameters<typeof humorOf>) => humorOf(args[0], args[1], args[2] ?? now).humor;

test('fica feliz com o dia completo ou com treino hoje', () => {
  assert.equal(mood(read(days(['qua'])), null), 'feliz');
  assert.equal(mood(read({}), trainedOn(23)), 'feliz');
});

test('dois dias sem nada deixam bravo; cinco congelam; voltar resolve na hora', () => {
  assert.equal(mood(read(days(['qui', 'sex', 'sab', 'dom', 'seg', 'ter'])), null), 'bem');
  assert.equal(mood(read(days(['qui', 'sex', 'sab', 'dom', 'seg'])), null), 'bravo');
  assert.equal(mood(read(days(['qui', 'sex'])), null), 'gelado');
  assert.equal(humorOf(read(days(['qui', 'sex'])), null, now, true).humor, 'bem');
  assert.equal(mood(read({ ...days(['qui', 'sex']), ...days(['qua'], true, [0]) }), null), 'bem');
});

test('nunca olha o que nem quanto a pessoa comeu', () => {
  const all = Object.keys(DATES);
  const ate = humorOf(read(days(all)), null, now);
  assert.deepEqual(humorOf(read(days(all, false)), null, now), ate);
  assert.deepEqual(humorOf(read(days(all), 9000), null, now), ate);
  assert.equal(ate.score, 100);
});

test('junta dieta e treino, e o que não se conhece fica fora em vez de virar zero', () => {
  const diet = read(days(['qui', 'sex', 'sab', 'dom', 'seg', 'ter']));
  assert.deepEqual([humorOf(diet, null, now).score, humorOf(diet, null, now).training], [100, null]);
  const both = humorOf(diet, trainedOn(21, 10), now);
  assert.deepEqual([both.score, both.training, both.diet], [75, { done: 1, goal: 2 }, { done: 6, days: 6 }]);
});

test('quem acabou de chegar, usa backup ou só treina não leva bronca à toa', () => {
  assert.equal(mood(read({}), null), 'bem');
  assert.deepEqual(humorOf(read(days(['ter'])), null, now).diet, { done: 1, days: 1 });
  assert.equal(mood({ ...read(days(['qui'])), source: 'backup' }, null), 'bem');
  const only = read({}, 500, false);
  assert.equal(mood(only, trainedOn(21, 19, 10)), 'bem');
  assert.equal(mood(only, trainedOn(16, 10)), 'bravo');
  assert.equal(mood(only, trainedOn(5, 1)), 'gelado');
});

test('a ofensiva conta dias seguidos, junta treino e diário, e acende o Norbi', () => {
  const on = humorOf(read(days(['seg', 'ter', 'qua'])), null, now);
  assert.deepEqual([on.humor, on.streak], ['fogo', 3]);
  // Hoje ainda sem registro: a contagem continua de pé, mas ele só pega fogo quando a pessoa aparece.
  const waiting = humorOf(read(days(['dom', 'seg', 'ter'])), null, now);
  assert.deepEqual([waiting.humor === 'fogo', waiting.streak], [false, 3]);
  assert.equal(humorOf(read(days(['qua', 'ter'])), trainedOn(21, 20), now).streak, 4);
  assert.equal(humorOf(read(days(['qua', 'seg'])), null, now).streak, 1);
  const old = { ...read(days(['qua', 'ter'])), diary: { '2026-12-21': { weight: 80 }, '2026-12-20': {} } };
  assert.equal(humorOf(old, null, now).streak, 3);
});

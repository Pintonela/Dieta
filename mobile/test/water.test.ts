import assert from 'node:assert/strict';
import test from 'node:test';

import { queueChanges, withChanges } from '../src/domain/marks.ts';
import { parseBackup, sumFiber, eatenOn } from '../src/domain/orbe-state.ts';
import { withGrams } from '../src/domain/quantity.ts';
import { addWater, waterOf } from '../src/domain/water.ts';

const now = new Date(2026, 11, 24, 10); // quinta
const state = (extra: object) => parseBackup(JSON.stringify({ mealsByDay: { qui: [{ id: 'a', items: [{ name: 'Aveia', grams: 50, kcal: 180, p: 7, c: 30, g: 4, f: 5 }, { name: 'Frango', grams: 100, kcal: 160, p: 32, c: 0, g: 3, f: 0 }, { name: 'Bolo', grams: 50, kcal: 150, p: 2, c: 25, g: 5 }] }] }, ...extra }), now);

test('a água de outra data ou sem data não conta como a de hoje', () => {
  assert.equal(waterOf(state({ water: { qui: 750 }, waterDates: { qui: '2026-12-24' } }), now), 750);
  assert.equal(waterOf(state({ water: { qui: 750 }, waterDates: { qui: '2026-12-17' } }), now), 0);
  assert.equal(waterOf(state({ water: { qui: 750 } }), now), 0);
});

test('cada toque é um acréscimo com o seu código, sem passar dos limites', () => {
  const snapshot = state({});
  let pending = queueChanges([], [addWater(snapshot, 250, now)!]);
  pending = queueChanges(pending, [addWater(withChanges(snapshot, pending), 250, now)!]);
  assert.equal(pending.length, 2);
  assert.equal(waterOf(withChanges(snapshot, pending), now), 500);
  assert.equal(addWater(snapshot, -250, now), null);
  assert.equal(addWater(withChanges(snapshot, pending), 9000, now)!.ml, 5500);
});

test('fibra ausente é diferente de zero e acompanha a quantidade', () => {
  const items = state({}).mealsByDay.qui![0].items;
  assert.deepEqual(sumFiber(items), { grams: 5, known: true, complete: false });
  assert.deepEqual(sumFiber(items.slice(0, 2)), { grams: 5, known: true, complete: true });
  assert.equal(sumFiber(items.slice(2)).known, false);
  assert.equal(withGrams(items[0], 100).fiber, 10);
  assert.equal(withGrams(items[2], 100).fiber, null);
  assert.equal(eatenOn(state({}), now).length, 0);
});

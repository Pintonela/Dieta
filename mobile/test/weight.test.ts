import assert from 'node:assert/strict';
import test from 'node:test';

import type { Diary } from '../src/domain/diary.ts';
import { parseCloudState, type OrbeSnapshot } from '../src/domain/orbe-state.ts';
import { looksWrong, readWeight, realSpend, spendToSave, trendOf, weeklyChange, weightsOf } from '../src/domain/weight.ts';

const now = new Date(2026, 11, 23, 12);
const dateOf = (ago: number) => new Date(Date.UTC(2026, 11, 23 - ago, 12)).toISOString().slice(0, 10);
const state = (diary: Diary, measurements: unknown[] = []): OrbeSnapshot => parseCloudState(JSON.stringify({ state: { mealsByDay: {}, measurements, diary } }), now);
/** Peso que muda `perDay` por dia, com a oscilação da água, e o mesmo consumo todo dia. */
const log = (days: number, { perDay = 0, kcal = 2000, noise = 0.3, skip = (_: number) => false } = {}): Diary => Object.fromEntries(Array.from({ length: days }, (_, ago) => [dateOf(ago), {
  weight: Math.round((80 - perDay * ago + noise * Math.sin(ago * 2.4)) * 100) / 100,
  ...(skip(ago) ? {} : { total: { kcal, p: 0, c: 0, g: 0, n: 5, of: 5 } }),
}]));

test('junta o peso do dia com o das avaliações, sem trocar uma pela outra', () => {
  const snapshot = state({ [dateOf(0)]: { weight: 79 }, [dateOf(3)]: { weight: 80 } }, [{ id: 'a', date: dateOf(3), weight: 81 }, { id: 'b', date: dateOf(30), weight: 82 }, { id: 'm-init', date: dateOf(1), weight: 60 }]);
  assert.deepEqual(weightsOf(snapshot, now).map(({ value }) => value), [82, 80, 79]);
  assert.equal(snapshot.measurements[0].weight, 81, 'a avaliação continua como foi feita');
});

test('a tendência segue o rumo sem copiar um dia fora do normal', () => {
  const points = [80, 80, 80, 82, 80].map((value, index) => ({ date: dateOf(4 - index), value }));
  const trend = trendOf(points).map(({ value }) => value);
  assert.ok(Math.abs(trend[3] - 80.2) < 1e-9);
  assert.ok(trend[4] < trend[3]);
  assert.deepEqual(trendOf([]), []);
});

test('gasto real: come 2.000 e perde 0,5 kg por semana, então gasta perto de 2.550', () => {
  const spend = realSpend(state(log(28, { perDay: -0.5 / 7 })), now);
  assert.equal(spend.status, 'ready');
  if (spend.status !== 'ready') return;
  assert.ok(Math.abs(spend.kcal - 2550) <= 100, String(spend.kcal));
  assert.ok(spend.low < 2550 && spend.high > 2550);
  assert.ok(Math.abs(weeklyChange(state(log(28, { perDay: -0.5 / 7 })), now)! + 0.5) < 0.1);
});

test('gasto real: ganhando peso, o gasto é menor do que o consumo', () => {
  const spend = realSpend(state(log(28, { perDay: 0.25 / 7, kcal: 3000 })), now);
  assert.ok(spend.status === 'ready' && spend.kcal < 2850 && spend.kcal > 2600);
});

test('gasto real: com pouco registro, diz o que falta em vez de estimar', () => {
  assert.deepEqual(realSpend(state({}), now), { status: 'collecting', weights: 0, span: 0, fullDays: 0, neededDays: 8 });
  assert.equal(realSpend(state(log(10)), now).status, 'collecting');
  assert.equal(realSpend(state(log(28, { skip: (ago) => ago % 7 > 2 })), now).status, 'collecting', 'mais de três dias sem registro por semana');
  assert.equal(realSpend(state(log(28, { skip: (ago) => ago % 7 > 3 })), now).status, 'ready');
});

test('gasto real: peso oscilando demais ou conta impossível não viram número', () => {
  assert.equal(realSpend(state(log(15, { noise: 1.5 })), now).status, 'noisy');
  assert.equal(realSpend(state(log(28, { kcal: 700 })), now).status, 'odd');
  assert.equal(spendToSave(2700), 2701);
});

test('dia com caloria desconhecida não entra no consumo', () => {
  const diary = log(28);
  for (const ago of [2, 3]) diary[dateOf(ago)].extras = [{ id: `x${ago}`, name: 'Festa', key: '', qty: '', grams: null, kcal: null, p: null, c: null, g: null, f: null }];
  const spend = realSpend(state(diary), now);
  assert.equal(spend.status === 'ready' && spend.fullDays, 25);
});

test('confere o peso escrito', () => {
  assert.equal(readWeight('79,4'), 79.4);
  assert.throws(() => readWeight('794'), /79,4/);
  const snapshot = state({ [dateOf(2)]: { weight: 80 } });
  assert.equal(looksWrong(snapshot, 97, now)?.value, 80);
  assert.equal(looksWrong(snapshot, 79, now), null);
  assert.equal(looksWrong(state({ [dateOf(40)]: { weight: 80 } }), 97, now), null);
});

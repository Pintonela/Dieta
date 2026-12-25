import assert from 'node:assert/strict';
import test from 'node:test';

import { averageOf, healthWindows, measuredTotal, sleepText, stepNote, stepRange, type HealthDay } from '../src/domain/health.ts';

const day = (steps: number | null, sleepMinutes: number | null = null): HealthDay => ({ date: '2026-12-25', steps, sleepMinutes, activeKcal: null });

test('ausente nunca vira zero, e zero medido continua zero', () => {
  assert.equal(measuredTotal(0, [], 100), null);
  assert.equal(measuredTotal(0, ['relogio'], 100), 0);
  assert.equal(measuredTotal(12.6, ['relogio'], 100), 13);
  for (const value of [undefined, null, NaN, -1, 101, '5']) assert.equal(measuredTotal(value, ['relogio'], 100), null);
  assert.equal(measuredTotal(5, undefined, 100), null);
});

test('a média ignora os dias sem dado e o dia de hoje', () => {
  assert.deepEqual(averageOf([day(8000), day(null), day(6000), day(100)], 'steps'), { value: 7000, days: 2 });
  assert.equal(averageOf([day(null), day(500)], 'steps'), null);
  assert.deepEqual(averageOf([day(1, 400), day(1, 420)], 'sleepMinutes'), { value: 410, days: 2 });
});

test('são 7 dias seguidos, sem passar de agora, e a noite começa às 18h da véspera', () => {
  const now = new Date(2027, 0, 3, 9, 30);
  const windows = healthWindows(now);
  assert.deepEqual([windows.length, windows[0].date, windows[6].date], [7, '2026-12-28', '2027-01-03']);
  assert.deepEqual(windows[6].day.map(String), [new Date(2027, 0, 3), now].map(String));
  assert.deepEqual(windows[6].night.map(String), [new Date(2027, 0, 2, 18), now].map(String));
  assert.equal(String(windows[5].day[1]), String(windows[6].day[0]));
});

test('a faixa de passos segue a idade e não é inventada sem ela', () => {
  assert.deepEqual([stepRange(59), stepRange(60), stepRange(null), stepRange(12)], [[8000, 10000], [6000, 8000], null, null]);
  assert.match(stepNote(5000, [6000, 8000]), /começa em 6\.000/);
  assert.match(stepNote(8000, [8000, 10000]), /^Dentro/);
  assert.match(stepNote(12000, [8000, 10000]), /^Acima/);
  assert.match(stepNote(9000, null), /idade/);
  assert.equal(sleepText(425), '7 h 05 min');
});

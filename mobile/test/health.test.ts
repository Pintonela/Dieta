import assert from 'node:assert/strict';
import test from 'node:test';

import { averageOf, energyScore, healthWindows, measuredTotal, metricOf, nightOf, NO_SIGNALS, signalIn, signalsOf, tirednessOf, sleepRange, sleepScore, sleepText, stageMinutes, stageOf, stepNote, stepRange, type HealthDay, type Signals, type SleepSession, type Stage } from '../src/domain/health.ts';

const MINUTE = 60_000;
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const night = (day: number, minutes = 480, extra: { late?: number; awake?: number; heart?: number | null; signals?: Partial<Signals> } = {}) => {
  const from = at(day - 1, 23) + (extra.late ?? 0) * MINUTE;
  const awake = extra.awake ?? 0;
  const to = from + (minutes + awake) * MINUTE;
  const stages = [{ stage: 'light' as Stage, from, to: from + minutes * MINUTE }, ...(awake ? [{ stage: 'awake' as Stage, from: from + minutes * MINUTE, to }] : [])];
  return { ...nightOf([{ from, to, origin: 'a', stages }], [new Date(at(day - 1, 18)), new Date(at(day, 18))])!, heart: extra.heart ?? null, signals: { ...NO_SIGNALS, ...extra.signals } };
};
const day = (number: number, data: Partial<HealthDay> = {}): HealthDay => ({ date: `2026-12-${String(number).padStart(2, '0')}`, steps: null, activeKcal: null, night: null, ...data });
const run = (count: number, make: (number: number) => Partial<HealthDay>) => Array.from({ length: count }, (_, index) => day(index + 1, make(index + 1)));

test('ausente nunca vira zero, e zero medido continua zero', () => {
  assert.equal(measuredTotal(0, [], 100), null);
  assert.equal(measuredTotal(0, ['relogio'], 100), 0);
  assert.equal(measuredTotal(12.6, ['relogio'], 100), 13);
  for (const value of [undefined, null, NaN, -1, 101, '5']) assert.equal(measuredTotal(value, ['relogio'], 100), null);
  assert.equal(measuredTotal(5, undefined, 100), null);
});

test('a média ignora os dias sem dado e, nos passos, o dia de hoje', () => {
  const days = [day(1, { steps: 8000 }), day(2), day(3, { steps: 6000 }), day(4, { steps: 100, night: night(4, 400) })];
  assert.deepEqual(averageOf(days, 'steps', null), { value: 7000, days: 2 });
  assert.deepEqual(averageOf(days, 'steps', null, [0, 3]), { value: 7000, days: 2 });
  assert.deepEqual(averageOf(days, 'sleep', null), { value: 400, days: 1 });
  assert.equal(averageOf([day(1), day(2, { steps: 500 })], 'steps', null), null);
});

test('são 30 dias seguidos, sem passar de agora, e a noite começa às 18h da véspera', () => {
  const now = new Date(2027, 0, 3, 9, 30);
  const windows = healthWindows(now);
  assert.deepEqual([windows.length, windows[0].date, windows[29].date], [30, '2026-12-05', '2027-01-03']);
  assert.deepEqual(windows[29].day.map(String), [new Date(2027, 0, 3), now].map(String));
  assert.deepEqual(windows[29].night.map(String), [new Date(2027, 0, 2, 18), now].map(String));
  assert.equal(String(windows[28].day[1]), String(windows[29].day[0]));
  assert.deepEqual(healthWindows(now, 2), windows.slice(-2));
});

test('a noite desconta o tempo acordado e não soma dois apps nem trecho repetido', () => {
  const range = [new Date(at(9, 18)), new Date(at(10, 18))] as const;
  const session = (from: number, to: number, origin: string, stages: SleepSession['stages'] = []): SleepSession => ({ from, to, origin, stages });
  const main = session(at(9, 23), at(10, 7), 'relogio', [{ stage: 'deep', from: at(9, 23), to: at(10, 1) }, { stage: 'awake', from: at(10, 1), to: at(10, 2) }, { stage: 'rem', from: at(10, 2), to: at(10, 7) }]);
  const found = nightOf([session(at(9, 23), at(10, 5), 'celular'), main, session(at(9, 23), at(10, 3), 'relogio'), session(at(10, 14), at(10, 14, 30), 'relogio')], range)!;
  assert.deepEqual([found.minutes, found.awakeMinutes, found.efficiency], [450, 60, 7 / 8]);
  assert.deepEqual([found.from, found.to], [main.from, main.to]);
  assert.deepEqual(stageMinutes(found).map(({ minutes }) => minutes), [120, 0, 300, 60]);
  assert.equal(nightOf([], range), null);
  assert.equal(nightOf([session(at(8, 23), at(9, 7), 'relogio')], range), null);
  const plain = nightOf([session(at(9, 23), at(10, 6), 'relogio')], range)!;
  assert.deepEqual([plain.minutes, plain.efficiency, stageMinutes(plain)], [420, null, []]);
  assert.deepEqual([1, 3, 7, 5, 99].map(stageOf), ['awake', 'awake', 'awake', 'deep', 'asleep']);
});

test('a nota do sono só usa o que existe', () => {
  assert.equal(sleepScore([day(1)], 0, 30), null);
  const only = sleepScore([day(1, { night: { ...night(1), efficiency: null } })], 0, 30)!;
  assert.deepEqual([only.value, only.parts.map(({ score }) => score)], [100, [100, null, null, null]]);
  const steady = run(5, (number) => ({ night: night(number) }));
  assert.equal(sleepScore(steady, 4, 30)!.value, 100);
  const late = [...steady.slice(0, 4), day(5, { night: night(5, 300, { late: 150, awake: 60 }) })];
  const poor = sleepScore(late, 4, 30)!;
  assert.deepEqual(poor.parts.map(({ score }) => score), [33, 93, 0, null]);
  assert.equal(poor.value, 40);
  assert.deepEqual([sleepRange(30), sleepRange(70), sleepRange(16), sleepRange(null)], [[420, 540], [420, 480], [480, 600], [420, 540]]);
});

test('os sinais do corpo só contam contra o normal da própria pessoa', () => {
  const usual: Signals = { hrv: 50, breath: 14, oxygen: 96, skin: 0 };
  const base = run(6, (number) => ({ night: night(number, 480, { signals: usual }) }));
  assert.equal(sleepScore(base, 5, 30)!.parts[3].score, 100);
  assert.deepEqual(signalsOf(base, 2).map(({ usual: normal, score }) => [normal, score]), [[null, null], [null, null], [null, null], [null, null]]);
  assert.equal(sleepScore(base, 2, 30)!.parts[3].score, null);
  const off = [...base.slice(0, 5), day(6, { night: night(6, 480, { signals: { hrv: 25, breath: 18, oxygen: 91, skin: 1.5 } }) })];
  assert.equal(sleepScore(off, 5, 30)!.parts[3].score, 0);
  assert.equal(sleepScore(off, 5, 30)!.value, 85);
  assert.deepEqual(signalsOf(off, 5).map(({ value }) => value), ['25 ms', '18,0 por minuto', '91%', '+1,5 °C']);
  const some = [...base.slice(0, 5), day(6, { night: night(6, 480, { signals: { oxygen: 97 } }) })];
  assert.deepEqual(signalsOf(some, 5).map(({ key, score }) => [key, score]), [['oxygen', 100]]);
});

test('o sinal é a média só do que foi medido dormindo, sem falha de sensor', () => {
  const at = (from: number, value: number) => ({ from, to: from, value });
  assert.equal(signalIn([at(5, 90), at(10, 95), at(20, 97), at(15, 0), at(31, 80)], { from: 10, to: 30 }, 'oxygen'), 96);
  assert.equal(signalIn([], { from: 10, to: 30 }, 'oxygen'), null);
  assert.equal(signalIn([at(12, 0)], { from: 10, to: 30 }, 'skin'), 0);
});

test('a energia compara a pessoa com ela mesma e não nasce sem o sono', () => {
  const base = run(10, (number) => ({ night: night(number, 480, { heart: 55 }), activeKcal: 400 }));
  assert.equal(energyScore(base, 9, 30)!.value, 100);
  assert.equal(energyScore([...base, day(11, { steps: 9000 })], 10, 30), null);
  const tired = [...base.slice(0, 8), day(9, { ...base[8], activeKcal: 1300 }), day(10, { night: night(10, 480, { heart: 67 }) })];
  assert.deepEqual(energyScore(tired, 9, 30)!.parts.map(({ score }) => score), [100, 100, 0, 0]);
  assert.equal(energyScore(tired, 9, 30)!.value, 65);
  const first = energyScore([day(1, { night: night(1) })], 0, 30)!;
  assert.deepEqual([first.value, first.parts.slice(1).map(({ score }) => score)], [100, [null, null, null]]);
  assert.equal(metricOf(base, 9, 'energy', 30), 100);
  assert.equal(metricOf(base, 9, 'steps', 30), null);
});

test('a faixa de passos segue a idade e não é inventada sem ela', () => {
  assert.deepEqual([stepRange(59), stepRange(60), stepRange(null), stepRange(12)], [[8000, 10000], [6000, 8000], null, null]);
  assert.match(stepNote(5000, [6000, 8000]), /começa em 6\.000/);
  assert.match(stepNote(8000, [8000, 10000]), /^Dentro/);
  assert.match(stepNote(12000, [8000, 10000]), /^Acima/);
  assert.match(stepNote(9000, null), /idade/);
  assert.equal(sleepText(425), '7 h 05 min');
});

test('cansaço no relógio pede a maioria dos dias medidos, e 4 medidos no mínimo', () => {
  const tired = (minutes: (number: number) => number | null, count = 14) => tirednessOf(run(count, (number) => { const value = minutes(number); return { night: value === null ? null : night(number, value) }; }), 30);
  assert.equal(tired(() => 480), null);
  assert.deepEqual(tired(() => 200), { low: 7, measured: 7, weeks: 2 });
  assert.equal(tired((number) => (number <= 7 ? 480 : 150))?.weeks, 1);
  assert.equal(tired((number) => (number > 11 ? 150 : null)), null);
  assert.equal(tirednessOf([], 30), null);
});

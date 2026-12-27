import assert from 'node:assert/strict';
import test from 'node:test';

import { daySpend, watchSpend } from '../src/domain/watch-spend.ts';
import { averageOf, energyNow, energyScore, groupedTotal, keepRead, largest, parseStepGoal, healthWindows, measuredTotal, metricOf, nightOf, NO_SIGNALS, signalIn, signalsOf, tirednessOf, sleepRange, sleepScore, sleepText, stageMinutes, stageOf, stepNote, stepRange, type HealthDay, type Signals, type SleepSession, type Stage } from '../src/domain/health.ts';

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
  // Em grupos, o Android manda 0 no pedaço sem medida e a lista de origens vazia.
  for (const value of [0, undefined, NaN, 101]) assert.equal(groupedTotal(value, 100), null);
  assert.equal(groupedTotal(12.6, 100), 13);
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
  assert.deepEqual([found.minutes, found.core, found.awakeMinutes, found.efficiency], [450, 420, 60, 7 / 8]);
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
  assert.deepEqual([only.value, only.parts.map(({ score }) => score)], [100, [100, null, null]]);
  const steady = run(5, (number) => ({ night: night(number) }));
  assert.equal(sleepScore(steady, 4, 30)!.value, 100);
  const late = [...steady.slice(0, 4), day(5, { night: night(5, 300, { late: 150, awake: 60 }) })];
  const poor = sleepScore(late, 4, 30)!;
  assert.deepEqual(poor.parts.map(({ score }) => score), [0, 55, 93]);
  assert.equal(poor.value, 35);
  assert.deepEqual([sleepRange(30), sleepRange(70), sleepRange(16), sleepRange(null)], [[420, 540], [420, 480], [480, 600], [420, 540]]);
});

test('os sinais do corpo só contam contra o normal da própria pessoa', () => {
  const usual: Signals = { hrv: 50, breath: 14, oxygen: 96, skin: 0 };
  const base = run(6, (number) => ({ night: night(number, 480, { signals: usual }) }));
  assert.deepEqual(signalsOf(base, 2).map(({ usual: normal, score }) => [normal, score]), [[null, null], [null, null], [null, null], [null, null]]);
  const off = [...base.slice(0, 5), day(6, { night: night(6, 480, { signals: { hrv: 25, breath: 18, oxygen: 91, skin: 1.5 } }) })];
  assert.deepEqual(signalsOf(off, 5).map(({ score }) => score), [0, 0, 0, 0]);
  assert.equal(sleepScore(off, 5, 30)!.value, 100);
  assert.deepEqual(energyScore(off, 5, 30)!.parts.map(({ score }) => score), [100, 100, 0, null, 0, null]);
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
  assert.deepEqual(energyScore(tired, 9, 30)!.parts.map(({ score }) => score), [100, 100, null, 0, null, 0]);
  assert.equal(energyScore(tired, 9, 30)!.value, 69);
  const first = energyScore([day(1, { night: night(1) })], 0, 30)!;
  assert.deepEqual([first.value, first.parts.slice(1).map(({ score }) => score)], [100, [null, null, null, null, null]]);
  assert.equal(metricOf(base, 9, 'energy', 30), 100);
  assert.equal(metricOf(base, 9, 'steps', 30), null);
});

test('noites curtas seguidas pesam na energia mesmo depois de uma noite boa', () => {
  const short = run(8, (number) => ({ night: night(number, number === 8 ? 480 : 330) }));
  const score = energyScore(short, 7, 30)!;
  assert.equal(score.parts[1].score, 25);
  assert.ok(score.value < 100);
});

test('uma variação do coração que sempre oscila não vira alarme; uma queda fora do normal, sim', () => {
  const hrv = (last: number) => signalsOf(run(9, (number) => ({ night: night(number, 480, { signals: { hrv: number === 9 ? last : [40, 60][number % 2] } }) })), 8)[0].score!;
  assert.equal(hrv(48), 100);
  assert.ok(hrv(40) > 60 && hrv(40) < 100);
  assert.ok(hrv(28) < 10);
});

test('a energia cai com as horas e o movimento, nunca sobe nem passa do piso', () => {
  const base = run(10, (number) => ({ night: night(number, 480), activeKcal: number === 10 ? 200 : 400 }));
  const now = (hour: number, list = base) => energyNow(list, 30, new Date(at(10, hour)));
  assert.equal(now(7), 88);
  assert.equal(now(17), 60);
  assert.ok(now(17, [...base.slice(0, 9), { ...base[9], activeKcal: 800 }])! < 60);
  assert.equal(now(17, [...base.slice(0, 9), { ...base[9], activeKcal: null }]), 60);
  assert.equal(now(23, [...base.slice(0, 9), { ...base[9], activeKcal: 4000 }]), 11);
  assert.equal(energyNow([...base, day(11)], 30, new Date(at(11, 12))), null);
  assert.equal(energyNow(base, 30, new Date(at(11, 1))), null);
});

test('sem o gasto em movimento, o esforço vem dos passos; e o horário não quebra perto das 18h', () => {
  const walked = run(10, (number) => ({ night: night(number, 480), steps: number === 9 ? 24_000 : 8000 }));
  assert.equal(energyScore(walked, 9, 30)!.parts[5].score, 0);
  const early = run(6, (number) => ({ night: night(number, 480, { late: number % 2 ? -295 : -285 }) }));
  assert.equal(sleepScore(early, 5, 30)!.parts[1].score, 100);
});

test('o gasto do relógio é corrigido pelo peso, depois pela fórmula, e não nasce com poucos dias', () => {
  const none = { tmb: null, formula: null, real: null };
  const real = { kcal: 2400, low: 2250, high: 2550 };
  const days = run(10, () => ({ totalKcal: 3000 }));
  assert.equal(watchSpend(run(7, () => ({ totalKcal: 3000 })), none), null);
  assert.deepEqual(watchSpend(days, { tmb: 1700, formula: 2500, real }), { kcal: 2400, low: 2250, high: 2550, raw: 3000, days: 9, basis: 'weight' });
  assert.equal(watchSpend(days, { tmb: 1700, formula: 2500, real: null })!.kcal, 2650);
  assert.equal(watchSpend(days, none), null, 'sem base, o número puro não aparece');
  assert.equal(watchSpend(days, { ...none, formula: 1500 }), null, 'longe demais da fórmula');
  assert.equal(watchSpend(days, { ...none, real: { kcal: 1500, low: 1400, high: 1600 } })!.kcal, 1500, 'o peso e a comida valem sempre');
  // Com o gasto em movimento e a avaliação, o total do Android, que completa horas com um corpo médio, fica de fora.
  assert.equal(watchSpend(run(10, () => ({ activeKcal: 500, totalKcal: 3000 })), { ...none, tmb: 1700, formula: 2300 })!.raw, 2200);
  assert.equal(watchSpend(run(10, () => ({ activeKcal: 500 })), none), null);
  // Dia em que o relógio ficou na gaveta não entra na média.
  assert.equal(watchSpend([...days.slice(0, 8), day(9, { totalKcal: 900 }), day(10)], { ...none, tmb: 1700, formula: 2500 })!.raw, 3000);
  assert.equal(daySpend(day(1, { totalKcal: 900 }), 1700, watchSpend(days, { tmb: 1700, formula: null, real })), null);
  assert.equal(daySpend(day(1, { totalKcal: 3300 }), 1700, watchSpend(days, { tmb: 1700, formula: null, real })), 2640);
  assert.equal(daySpend(day(1), 1700, null), null);
});

test('noite partida conta inteira, o relógio vale mais que o celular e o cochilo não melhora a manhã', () => {
  const range = [new Date(at(9, 18)), new Date(at(10, 18))] as const;
  const session = (from: number, to: number, origin = 'relogio', stages: SleepSession['stages'] = [{ stage: 'light', from, to }]): SleepSession => ({ from, to, origin, stages });
  const split = nightOf([session(at(9, 23), at(10, 3, 10)), session(at(10, 3, 40), at(10, 7))], range)!;
  assert.deepEqual([split.minutes, split.core, split.awakeMinutes, split.from, split.to], [450, 450, 30, at(9, 23), at(10, 7)]);
  assert.equal(nightOf([session(at(9, 22), at(10, 8), 'celular', []), session(at(9, 23), at(10, 6))], range)!.minutes, 420);
  assert.equal(nightOf([session(at(9, 22), at(10, 8), 'celular', []), session(at(9, 23), at(10, 1))], range)!.minutes, 600, 'relógio tirado no meio da noite');
  assert.equal(nightOf([session(at(9, 23), at(10, 7), 'a', [{ stage: 'asleep', from: at(9, 23), to: at(10, 7) }])], range)!.efficiency, null);
  const tired = [day(10, { night: nightOf([session(at(10, 2), at(10, 7))], range) })];
  const napped = [day(10, { night: nightOf([session(at(10, 2), at(10, 7)), session(at(10, 14), at(10, 16))], range) })];
  assert.equal(napped[0].night!.minutes, 420);
  assert.equal(energyScore(napped, 0, 30)!.value, energyScore(tired, 0, 30)!.value);
});

test('noite curta limita a energia mesmo com os outros sinais bons', () => {
  const after = (minutes: number) => energyScore([...run(10, (number) => ({ night: night(number, 480, { heart: 55 }), activeKcal: 400 })), day(11, { night: night(11, minutes, { heart: 55 }) })], 10, 30)!;
  assert.equal(after(180).value, 25);
  assert.match(after(180).note!, /3 h 00 min/);
  assert.ok(after(299).value <= 45 && after(355).value < 60);
  assert.equal(after(450).note, undefined);
  const values = Array.from({ length: 40 }, (_, step) => after(120 + step * 10).value);
  assert.ok(values.slice(0, 31).every((value, at) => at === 0 || value >= values[at - 1]), values.join(' '));
});

test('horários que se compensam continuam irregulares, e a energia do dia nunca sobe', () => {
  const swing = run(7, (number) => ({ night: night(number, 480, { late: number === 7 ? 0 : number % 2 ? 150 : -150 }) }));
  assert.equal(sleepScore(swing, 6, 30)!.parts[1].score, 0);
  const base = run(10, (number) => ({ night: night(number, 480), activeKcal: number === 10 ? null : 400 }));
  let last = 100;
  for (let hour = 7; hour < 24; hour += 1) {
    const value = energyNow([...base.slice(0, 9), { ...base[9], activeKcal: hour < 10 ? null : (hour - 9) * 40 }], 30, new Date(at(10, hour)))!;
    assert.ok(value <= last, `${hour}h: ${value} depois de ${last}`);
    last = value;
  }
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

test('trechos que se cruzam se somam, o celular completa o relógio tirado e o sono longe da noite é cochilo', () => {
  const range = [new Date(at(9, 18)), new Date(at(10, 18))] as const;
  const session = (from: number, to: number, origin = 'relogio', stage: Stage = 'light'): SleepSession => ({ from, to, origin, stages: [{ stage, from, to }] });
  const minutes = (...list: SleepSession[]) => { const found = nightOf(list, range)!; return [found.minutes, found.core]; };
  assert.deepEqual(minutes(session(at(9, 23), at(10, 3, 10)), session(at(10, 3), at(10, 7))), [480, 480]);
  assert.deepEqual(minutes(session(at(9, 23), at(10, 4)), session(at(9, 23), at(10, 7), 'celular', 'asleep')), [480, 480]);
  assert.deepEqual(minutes(session(at(10, 3), at(10, 7)), session(at(9, 23), at(10, 3), 'celular', 'asleep')), [480, 480]);
  assert.deepEqual(minutes(session(at(9, 23), at(10, 6)), session(at(9, 22), at(10, 8), 'celular', 'asleep')), [420, 420], 'a cama do celular não vira sono');
  assert.deepEqual(minutes(session(at(10, 2), at(10, 6)), session(at(10, 12), at(10, 15))), [420, 240]);
  assert.deepEqual(minutes(session(at(9, 17), at(9, 19)), session(at(10, 0), at(10, 4))), [360, 240]);
});

test('gasto que chega atrasado não devolve energia, e relógio na gaveta ou falha não viram gasto', () => {
  const base = run(10, (number) => ({ night: night(number, 480), steps: number === 10 ? 16_000 : 8000, activeKcal: number === 10 ? null : 400 }));
  const now = (activeKcal: number | null) => energyNow([...base.slice(0, 9), { ...base[9], activeKcal }], 30, new Date(at(10, 14)));
  assert.equal(now(100), now(null));
  const known = { tmb: 1700, formula: 2500, real: null };
  assert.equal(watchSpend(run(15, () => ({ activeKcal: 0 })), known), null);
  assert.equal(watchSpend(run(15, (number) => ({ activeKcal: number === 5 ? 6000 : 600 })), known)!.raw, 2300);
});

test('noite partida é uma noite só, e o celular completa o buraco sem inflar a noite inteira', () => {
  const range = [new Date(at(9, 18)), new Date(at(10, 18))] as const;
  const session = (from: number, to: number, origin = 'relogio', stage: Stage = 'light'): SleepSession => ({ from, to, origin, stages: [{ stage, from, to }] });
  const of = (...list: SleepSession[]) => { const found = nightOf(list, range)!; return [found.minutes, found.core, found.awakeMinutes, found.to, Boolean(found.patched)]; };
  assert.deepEqual(of(session(at(9, 23), at(10, 3)), session(at(10, 5), at(10, 8))), [420, 420, 120, at(10, 8), false]);
  assert.deepEqual(of(session(at(9, 23), at(10, 3, 30)), session(at(10, 6, 30), at(10, 9))), [420, 420, 180, at(10, 9), false]);
  assert.deepEqual(of(session(at(9, 23, 30), at(10, 7)), session(at(9, 21), at(10, 7), 'celular', 'asleep')), [450, 450, 0, at(10, 7), false]);
  assert.deepEqual(of(session(at(9, 23), at(10, 7)), session(at(9, 20), at(10, 12), 'celular', 'asleep')), [480, 480, 0, at(10, 7), false]);
  assert.deepEqual(of(session(at(9, 23), at(10, 1)), session(at(10, 5), at(10, 7)), session(at(9, 23), at(10, 7), 'celular', 'asleep')), [480, 480, 0, at(10, 7), true]);
  // Insônia de 2h30 com o celular na cabeceira continua acordado.
  assert.deepEqual(of(session(at(9, 23), at(10, 2)), session(at(10, 4, 30), at(10, 7)), session(at(9, 23), at(10, 7), 'celular', 'asleep')), [330, 330, 150, at(10, 7), false]);
  // Cochilo longo no começo da noite não entra no sono da madrugada.
  assert.deepEqual(of(session(at(9, 19), at(9, 20, 45)), session(at(10, 0, 15), at(10, 6, 15))), [465, 360, 0, at(10, 6, 15), false]);
  // Quem dorme cedo e acorda de madrugada também tem uma noite só.
  assert.deepEqual(of(session(at(9, 20), at(9, 23, 30)), session(at(10, 2), at(10, 6))), [450, 450, 150, at(10, 6), false]);
  assert.deepEqual(of(session(at(9, 20, 30), at(9, 23)), session(at(10, 2, 30), at(10, 6))), [360, 360, 210, at(10, 6), false]);
  // Noite completada pelo celular não ganha energia cheia.
  const whole = nightOf([session(at(9, 23), at(10, 1)), session(at(10, 5), at(10, 7)), session(at(9, 23), at(10, 7), 'celular', 'asleep')], range)!;
  assert.equal(energyScore([{ date: '2026-01-10', steps: null, activeKcal: null, totalKcal: null, night: whole }], 0, 30)!.value, 75);
  // Cochilo curto antes da noite continua cochilo.
  assert.deepEqual(of(session(at(9, 20), at(9, 20, 40)), session(at(9, 23, 45), at(10, 7))).slice(1, 2), [435]);
});
test('uma média quase zero de calorias não faz um dia comum parecer esforço enorme', () => {
  const past = run(8, (number) => ({ night: night(number), steps: 7000, activeKcal: 15 }));
  const now = new Date(2026, 11, 9, 13);
  const today = (activeKcal: number) => energyNow([...past, day(9, { night: night(9), steps: 4000, activeKcal })], 30, now);
  assert.equal(today(250), today(15));
});

test('meta de passos vale só para a conta que a escolheu, dentro dos limites', () => {
  const kept = '{"account":"a","goal":7500}';
  assert.equal(parseStepGoal(kept, 'a'), 7500);
  for (const [content, account] of [[kept, 'b'], ['{"account":"a","goal":50}', 'a'], ['', 'a'], ['x', 'a'], [null, 'a']] as const) assert.equal(parseStepGoal(content, account), null);
});

test('releitura com falha mantém o que já tinha sido lido, só na mesma noite', () => {
  const before = day(5, { steps: 900, night: { ...night(5, 480, { heart: 58, signals: { hrv: 50 } }), rest: 52 } });
  const kept = keepRead(day(5, { steps: null, night: night(5, 480) }), before);
  assert.equal(keepRead(day(5, { steps: 400 }), before).steps, 900);
  assert.deepEqual([kept.steps, kept.night!.heart, kept.night!.rest, kept.night!.signals.hrv], [900, 58, 52, 50]);
  const other = keepRead(day(5, { steps: 1000, night: night(5, 420) }), before);
  assert.deepEqual([other.steps, other.night!.heart], [1000, null]);
});

test('celular e relógio: vale quem viu mais passos, sem somar', () => {
  assert.deepEqual([largest(4800, 6720), largest(null, 6720), largest(4800, null), largest(null, null)], [6720, 6720, 4800, null]);
});

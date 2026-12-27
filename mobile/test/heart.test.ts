import assert from 'node:assert/strict';
import test from 'node:test';

import { healthWindows, type HealthDay, type Night } from '../src/domain/health.ts';
import { beatSlots, heartByHour, heartOf, lastStep, onlyWorn, SLICE, slicesOn, tensionOf, withSteps, type HeartSlice } from '../src/domain/heart.ts';

const now = new Date(2026, 0, 20, 20);
const windows = healthWindows(now, 20);
const night = (index: number, more: Partial<Night> = {}, hrv: number | null = 50 + (index % 3), oxygen: number | null = 96): Night => ({
  minutes: 420, from: windows[index].day[0].getTime() - 30 * 60_000, to: windows[index].day[0].getTime() + 6.5 * 3_600_000, stages: [], awakeMinutes: 10, efficiency: 0.95, heart: 55, rest: 50 + (index % 2),
  signals: { hrv, breath: null, oxygen, skin: null }, ...more });
const days = (last: Night | null = night(19)): HealthDay[] => windows.map(({ date }, index) => ({ date, steps: 6000, activeKcal: 300, night: index === 19 ? last : night(index) }));
/** Parado a 70, dormindo a 52, uma caminhada ao meio-dia. */
const slices = (today = 70, steps: number | null = 0): HeartSlice[] => windows.flatMap(({ day: [start, end] }, index) => Array.from({ length: Math.floor((end.getTime() - start.getTime()) / SLICE) }, (_, at) => {
  const hour = at / 6;
  const bpm = hour < 6.5 || hour >= 23.5 ? 52 : hour >= 12 && hour < 13 ? 110 : index === 19 ? today : 70;
  return { from: start.getTime() + at * SLICE, bpm, low: bpm - 5, high: bpm + 5, steps: steps === null ? null : hour >= 12 && hour < 13 ? 900 : steps };
}));

test('o coração de hoje é comparado com o normal da própria pessoa', () => {
  assert.equal(heartOf(days(), 19).state, 'normal');
  assert.equal(heartOf(days(night(19, { rest: 54 })), 19).state, 'watch');
  assert.equal(heartOf(days(night(19, { rest: 58 })), 19).state, 'care');
  const two = heartOf(days(night(19, { rest: 54 }, 30)), 19);
  assert.equal(two.state, 'care');
  assert.match(two.text, /mais rápido no sono e a variação do coração caiu/);
  // Mais baixo que o normal não é alerta.
  assert.equal(heartOf(days(night(19, { rest: 44 }, 80)), 19).state, 'normal');
});

test('sem medição ou com poucas noites, o Norbi diz isso em vez de julgar', () => {
  assert.equal(heartOf(days(null), 19).state, 'missing');
  assert.equal(heartOf(days(night(19, { rest: null }, null)), 19).state, 'missing');
  assert.equal(heartOf(days(), 4).state, 'learning');
});

test('a tensão usa só os momentos acordado e parado', () => {
  const calm = tensionOf(slices(), days(), 19, [], 35)!;
  assert.ok('value' in calm);
  assert.equal(calm.value, 33);
  assert.deepEqual([calm.still, calm.usual, calm.tense, calm.peak], [70, 70, 0, null], 'sono e caminhada não entram');
  const tense = tensionOf(slices(84), days(), 19, [], 35)!;
  assert.ok('value' in tense && tense.value > 75 && tense.tense > 60 && tense.peak !== null);
  assert.ok((tensionOf(slices(62), days(), 19, [], 35) as { value: number }).value < 20);
});

test('treino e falta de dados não viram tensão', () => {
  const list = slices(80);
  const from = windows[19].day[0].getTime();
  // Um treino que cobre o dia inteiro deixa o dia sem momentos parados.
  assert.deepEqual(tensionOf(list, days(), 19, [{ from, to: from + 86_400_000 }], 35), { waiting: 'today', count: 14 });
  assert.deepEqual(tensionOf(slices(70, null), days(), 19, [], 35), { waiting: 'steps', count: 0 });
  assert.deepEqual(tensionOf(list, days(), 3, [], 35), { waiting: 'days', count: 3 });
  assert.equal(tensionOf([], days(), 19, [], 35), null);
});

test('o gráfico do dia junta por hora e deixa vazia a hora sem medição', () => {
  const hours = heartByHour(slices(), windows[19].date);
  assert.equal(hours.length, 24);
  assert.deepEqual(hours[12], { low: 105, high: 115, bpm: 110 });
  assert.equal(hours[21], null);
  assert.equal(slicesOn(slices(), windows[18].date).length, 144);
});

test('coração rápido sem passos e sem treino não vira "normal"', () => {
  const alert = tensionOf(slices(98), days(), 19, [], 75)!;
  assert.ok('waiting' in alert && alert.waiting === 'fast' && alert.count > 60);
});

test('cochilo não conta como momento calmo', () => {
  const start = windows[19].day[0].getTime();
  const nap = { from: start + 14 * 3_600_000, to: start + 17 * 3_600_000 };
  const list = slices().map((slice) => (slice.from >= nap.from && slice.from < nap.to ? { ...slice, bpm: 50 } : slice));
  assert.equal((tensionOf(list, days(night(19, { naps: [nap] })), 19, [], 35) as { value: number }).value, 33);
});

test('passo que não chegou é ausente, e não zero', () => {
  const at = (day: number, hour: number) => new Date(2026, 0, day, hour).getTime();
  const beats = [at(18, 9), at(19, 8), at(19, 9), at(19, 15), at(20, 9), at(20, 15)].map((from) => ({ from, bpm: 70, low: 65, high: 75 }));
  const walk = (from: number, count: number, origin = 'relogio') => ({ from, count, origin });
  const steps = (walks: ReturnType<typeof walk>[]) => withSteps(beats, walks, walks.filter(({ origin }) => origin === 'relogio')).map((slice) => slice.steps);
  assert.deepEqual(steps([walk(at(19, 9), 300), walk(at(20, 9), 200)]), [null, 0, 300, 0, 200, null]);
  // O atraso de ontem também é ausência, e o passo do celular não o esconde.
  assert.deepEqual(steps([walk(at(19, 9), 300), walk(at(20, 15), 40, 'celular')]), [null, 0, 300, null, null, 40]);
  // Relógio que nunca manda passos: vale o celular.
  assert.deepEqual(steps([walk(at(19, 9), 300, 'celular'), walk(at(20, 15), 40, 'celular')]), [null, 0, 300, 0, 0, 40]);
});

test('coração bem mais lento que o normal também é dito', () => {
  const slow = heartOf(days(night(19, { rest: 36 })), 19);
  assert.equal(slow.state, 'watch');
  assert.match(slow.text, /mais devagar/);
});

test('hoje, coração rápido sem os passos ainda recebidos é avisado', () => {
  const cut = windows[19].day[0].getTime() + 11 * 3_600_000;
  const late = (bpm: number) => slices().map((slice) => (slice.from >= cut ? { ...slice, bpm, steps: null } : slice));
  const alert = tensionOf(late(98), days(), 19, [], 75)!;
  assert.ok('waiting' in alert && alert.waiting === 'late');
  const calm = tensionOf(late(70), days(), 19, [], 75)!;
  assert.ok('value' in calm && calm.value === 33 && calm.until === cut);
});

test('quem sempre tem o coração mais rápido não recebe aviso todo dia', () => {
  const high = (today: number) => slices(today).map((slice) => (slice.bpm === 70 ? { ...slice, bpm: 95 } : slice));
  const usual = tensionOf(high(95), days(), 19, [], 75)!;
  assert.ok('value' in usual && usual.value === 33);
  const alert = tensionOf(high(118), days(), 19, [], 75)!;
  assert.ok('waiting' in alert && alert.waiting === 'fast');
});

test('três picos soltos não viram meia hora, e poucos batimentos não mudam a palavra', () => {
  const start = windows[19].day[0].getTime();
  const spikes = slices().map((slice) => ([9, 15, 18].some((hour) => slice.from === start + hour * 3_600_000) ? { ...slice, bpm: 120 } : slice));
  assert.ok('value' in tensionOf(spikes, days(), 19, [], 35)!);
  assert.equal((tensionOf(slices(74), days(), 19, [], 35) as { label: string }).label, 'No seu normal');
  assert.equal((tensionOf(slices(76), days(), 19, [], 35) as { label: string }).label, 'Acima do normal');
});

test('medidas perdidas não escondem o coração rápido, e uma medida normal no meio separa os trechos', () => {
  const noon = windows[19].day[0].getTime() + 12 * 3_600_000;
  const after = ({ from }: { from: number }) => from >= noon;
  const place = ({ from }: { from: number }) => Math.round((from - noon) / 600_000);
  for (const lost of [2, 3]) {
    const holes = slices().filter((slice) => !after(slice) || place(slice) % lost !== lost - 1).map((slice) => (after(slice) ? { ...slice, bpm: 98 } : slice));
    const alert = tensionOf(holes, days(), 19, [], 75)!;
    assert.ok('waiting' in alert && alert.waiting === 'fast', `falta 1 a cada ${lost}`);
  }
  const mixed = slices().map((slice) => (after(slice) && place(slice) % 2 === 0 && place(slice) < 16 ? { ...slice, bpm: 98 } : slice));
  assert.ok('value' in tensionOf(mixed, days(), 19, [], 75)!);
});

test('coração rápido picado pela tarde soma e avisa', () => {
  const start = windows[19].day[0].getTime();
  const broken = slices().map((slice) => { const at = (slice.from - start) / SLICE; return at >= 13 * 6 && at < 20 * 6 && at % 3 !== 0 ? { ...slice, bpm: 115 } : slice; });
  const alert = tensionOf(broken, days(), 19, [], 40)!;
  assert.ok('waiting' in alert && alert.waiting === 'fast' && alert.count >= 60);
});

test('relógio que espalha os passos pelo dia recebe explicação própria', () => {
  assert.deepEqual(tensionOf(slices(70, 40), days(), 19, [], 40), { waiting: 'spread', count: 0 });
});

test('noites iguais quase nunca viram alarme: menos de 10 em 100', () => {
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  let alarms = 0;
  for (let round = 0; round < 4000; round += 1) {
    const list = Array.from({ length: 29 }, (_, index) => ({ date: String(index), steps: null, activeKcal: null, night: night(1, { rest: Math.round(52 + 2 * normal()) }, Math.exp(Math.log(50) + 0.12 * normal())) }));
    if (heartOf(list, 28).state !== 'normal') alarms += 1;
  }
  assert.ok(alarms / 4000 < 0.1, String(alarms / 40));
});

test('bloco longo de batimentos enche todos os pedaços de 10 minutos, e não só o primeiro', () => {
  const start = new Date(2026, 0, 20, 9).getTime();
  const slots = beatSlots(start, start + 3_600_000);
  for (let minute = -30; minute < 90; minute += 1) slots.add(start + minute * 60_000, minute === 5 ? 5 : 70 + (minute % 2));
  const list = slots.list();
  assert.deepEqual(list.map(({ from }) => (from - start) / SLICE), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual([list[0].low, list[0].high, list[1].bpm], [70, 71, 71]);
});

test('na releitura, o passo do celular não esconde o atraso do relógio', () => {
  const at = (day: number, hour: number) => new Date(2026, 0, day, hour).getTime();
  const beat = (from: number) => ({ from, bpm: 95, low: 90, high: 99 });
  const phone = [{ from: at(20, 18), count: 40 }];
  const known = lastStep([], [{ from: at(18, 20), count: 90 }], null);
  assert.deepEqual(known, { at: at(18, 20), own: true });
  assert.deepEqual(withSteps([beat(at(20, 15))], phone, [], known).map(({ steps }) => steps), [null]);
  // Quem nunca mandou passos pelo relógio continua valendo pelo celular.
  assert.deepEqual(withSteps([beat(at(20, 15))], phone, []).map(({ steps }) => steps), [0]);
});

test('dia antigo não fica como atrasado depois do último passo', () => {
  const at = (day: number, hour: number) => new Date(2026, 0, day, hour).getTime();
  const walks = [{ from: at(5, 20), count: 90 }];
  const beats = [{ from: at(5, 21), bpm: 70, low: 65, high: 75 }];
  assert.deepEqual(withSteps(beats, walks, walks).map(({ steps }) => steps), [null]);
  for (const own of [true, false]) assert.deepEqual(withSteps(beats, walks, own ? walks : [], { at: at(20, 9), own }).map(({ steps }) => steps), [0]);
});

test('um só aplicativo gravando celular e relógio não esconde o atraso do relógio', () => {
  const at = (hour: number) => new Date(2026, 0, 20, hour).getTime();
  const walks = [{ from: at(13), count: 300 }, { from: at(18), count: 40 }];
  const own = onlyWorn(walks, [{ to: at(14), device: 1 }, { to: at(18) + 60_000, device: 2 }]);
  assert.deepEqual(own, [walks[0]]);
  assert.deepEqual(withSteps([{ from: at(15), bpm: 95, low: 90, high: 99 }], walks, own).map(({ steps }) => steps), [null]);
  // Sem saber de que aparelho veio, nada muda.
  assert.deepEqual(onlyWorn(walks, [{ to: at(18), device: 2 }, { to: at(18) }]), walks);
  assert.deepEqual(onlyWorn(walks, []), walks);
});

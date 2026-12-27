import assert from 'node:assert/strict';
import test from 'node:test';

import { restIn, type HealthDay, type Night } from '../src/domain/health.ts';
import { beatsWithin, dayTip, loadBalance, readinessOf, sleepMiddle, workoutHeart } from '../src/domain/readiness.ts';
import { recompositionOf } from '../src/domain/recomposition.ts';
import type { OrbeSnapshot } from '../src/domain/orbe-state.ts';

const at = (index: number, hour: number) => new Date(2026, 0, 1 + index, hour).getTime();
const night = (index: number, more: Partial<Night> = {}, hrv: number | null = 50 + (index % 3), skin: number | null = 0.1 * (index % 2)): Night =>
  ({ minutes: 460, from: at(index - 1, 23), to: at(index, 7), stages: [], awakeMinutes: 20, efficiency: 0.95, heart: 55, rest: 50 + (index % 2), signals: { hrv, breath: null, oxygen: null, skin }, ...more });
const month = (last: Night | null, kcal = (_: number) => 400): HealthDay[] => Array.from({ length: 30 }, (_, index) => ({ date: `2026-01-${String(index + 1).padStart(2, '0')}`, steps: null, activeKcal: kcal(index), night: index === 29 ? last : night(index) }));

test('a prontidão usa os pesos do dono e não nasce só com o sono', () => {
  const good = readinessOf(month(night(29)), 29, 30)!;
  assert.equal(good.value, 100);
  assert.deepEqual(good.parts.map(({ label }) => label), ['Variação do coração', 'Coração em repouso', 'Eficiência do sono', 'Temperatura da pele']);
  // Repouso 7 acima do normal zera 25 pontos; o aviso aparece a partir de 3.
  const tired = readinessOf(month(night(29, { rest: 58 })), 29, 30)!;
  assert.equal(tired.value, 75);
  assert.match(tired.parts[1].detail, /acima/);
  // Sem a variação do coração, os outros dividem a nota; sem ela e sem repouso, não há nota.
  assert.equal(readinessOf(month(night(29, { rest: 58 }, null)), 29, 30)!.value, 50);
  assert.equal(readinessOf(month(night(29, { rest: null }, null)), 29, 30), null);
  assert.equal(readinessOf(month(night(29)).slice(-5), 4, 30), null, 'poucas noites');
  assert.equal(readinessOf(month(null), 29, 30), null);
});
test('noite curta limita a prontidão', () => {
  const short = readinessOf(month(night(29, { minutes: 240 })), 29, 30)!;
  assert.ok(short.value <= 35);
  assert.match(short.note!, /4 h 00 min/);
  assert.equal(readinessOf(month(night(29, { patched: true })), 29, 30)!.value, 75);
});
test('uma semana ruim da variação do coração derruba a prontidão', () => {
  const days = month(night(29, {}, 35)).map((day, index) => (index >= 23 ? { ...day, night: night(index, {}, 35) } : day));
  assert.equal(readinessOf(days, 29, 30)!.value, 50);
});
test('o balanço compara 7 dias com 28, sem contar hoje, e pede dados bastantes', () => {
  assert.deepEqual([loadBalance(month(null))!.ratio, loadBalance(month(null))!.zone], [1, 'good']);
  const heavy = loadBalance(month(null, (index) => (index === 29 ? 5 : index >= 22 ? 900 : 300)))!;
  assert.equal(heavy.ratio, 2);
  assert.equal(heavy.zone, 'high');
  assert.equal(loadBalance(month(null, (index) => (index >= 22 ? 200 : 400)))!.zone, 'low');
  assert.equal(loadBalance(month(null).slice(-15)), null);
  assert.equal(loadBalance(month(null, () => 3)), null, 'aparelho que quase não mede');
});
test('o meio do sono não quebra na meia-noite', () => {
  const days = month(night(29)).map((day, index) => ({ ...day, night: night(index, { from: at(index - 1, 20), to: index % 2 ? at(index, 3) : at(index, 5) }) }));
  const middle = sleepMiddle(days, 29)!;
  assert.match(middle.clock, /^(23:|00:)/);
  assert.ok(middle.swing >= 25 && middle.swing <= 35);
});
test('zonas e queda do coração saem dos batimentos do treino', () => {
  // 30 anos: máximo estimado de 187. 10 minutos a 160 (zona 4) e 1 minuto depois a 125.
  const beats = Array.from({ length: 11 }, (_, index) => ({ at: index * 60_000, bpm: 160 }));
  const heart = workoutHeart([...beats, { at: 11 * 60_000, bpm: 125 }, { at: 30 * 60_000, bpm: 90 }], 30)!;
  assert.deepEqual(heart, { zones: [{ zone: 2, minutes: 0 }, { zone: 4, minutes: 11 }].filter(({ minutes }) => minutes), drop: 35 });
  assert.equal(workoutHeart(beats, null), null);
  assert.equal(workoutHeart([], 30), null);
  assert.equal(restIn([60, 58, 52, 55, 57, 61]), 52);
  assert.equal(restIn([60, 58]), null);
  // Só a primeira hora de uma noite de 7: o coração ainda não desacelerou.
  assert.equal(restIn([60, 59, 59, 60, 61, 60], 7 * 3_600_000), null);
});
test('a recomposição junta peso, cintura e massa magra, sem inventar o que falta', () => {
  const now = new Date(2026, 0, 28, 12);
  const diary = Object.fromEntries(Array.from({ length: 28 }, (_, index) => [`2026-01-${String(index + 1).padStart(2, '0')}`, { weight: 80 - index * 0.05 }]));
  const entry = (id: string, date: string, waist: number, leanMass: number) => ({ id, date, weight: 80, bodyFat: 20, waist, leanMass, body: { height: 180, age: 30, sex: 'male' } });
  const snapshot = { measurements: [entry('b', '2026-01-27', 85, 64.8), entry('a', '2026-01-01', 88, 64.8), { ...entry('m-init', '2020-01-01', 200, 10) }], diary, mealsByDay: {}, consumedOn: {} } as unknown as OrbeSnapshot;
  const body = recompositionOf(snapshot, now)!;
  assert.ok(Math.abs(body.percent! + 0.44) < 0.05, String(body.percent));
  assert.equal(body.waist!.change, -3);
  assert.equal(body.ratio!.toFixed(2), '0.47');
  assert.equal(body.lean!.value.toFixed(1), '20.0');
  assert.equal(body.intake, null);
  assert.match(body.text, /massa magra se manteve/);
  assert.equal(recompositionOf({ measurements: [], diary: {}, mealsByDay: {}, consumedOn: {} } as unknown as OrbeSnapshot, now), null);
});
test('a dica do dia segue o pior sinal, sem conselhos opostos', () => {
  const load = (zone: string) => ({ zone }) as any;
  assert.match(dayTip(89, 29, load('good'))!, /calma/);
  assert.match(dayTip(89, 95, load('good'))!, /vontade/);
  assert.match(dayTip(89, 95, load('good'), 21, 22)!, /descansar/);
  assert.match(dayTip(55, 60, load('good'), 33, 12)!, /tire um pouco/);
  assert.match(dayTip(89, 95, load('good'), 60, 21)!, /vontade/);
  assert.match(dayTip(30, 95, load('good'), 10, 21)!, /calma/);
  assert.match(dayTip(89, 95, load('high'))!, /mais leve/);
  assert.doesNotMatch(dayTip(89, 95, load('rising'))!, /vontade/);
  assert.match(dayTip(null, 30, null)!, /calma/);
  assert.equal(dayTip(null, null, load('high')), null);
});
test('relógio novo e relógio na gaveta não viram carga errada', () => {
  const fresh = month(null, (index) => (index < 12 ? 20 : 400)).map((day) => ({ ...day, steps: 8000 }));
  assert.equal(loadBalance(fresh)!.zone, 'good');
  assert.equal(loadBalance(month(null, (index) => (index >= 26 ? 0 : 400))), null, 'menos de 5 dias usados na semana');
  assert.equal(loadBalance(month(null, (index) => (index >= 27 ? 0 : 400)))!.ratio, 1);
});
test('mais bicicleta ou musculação, com os mesmos passos, aparece na carga', () => {
  const days = month(null, (index) => (index >= 22 ? 900 : 300)).map((day) => ({ ...day, steps: 8000 }));
  assert.deepEqual([loadBalance(days)!.zone, loadBalance(days)!.basis], ['high', 'activeKcal']);
  const drawer = days.map((day, index) => ([4, 8, 12, 16, 20].includes(index) ? { ...day, activeKcal: 0 } : day));
  assert.equal(loadBalance(drawer)!.zone, 'high', 'dias soltos na gaveta não escondem a bicicleta');
  const walk = month(null).map((day, index) => ({ ...day, steps: index >= 22 ? 18000 : 6000 }));
  assert.deepEqual([loadBalance(walk)!.zone, loadBalance(walk)!.basis], ['high', 'steps']);
});
test('batimento fora do treino e pico isolado do sensor ficam de fora', () => {
  const long = Array.from({ length: 600 }, (_, index) => ({ at: index * 60_000, bpm: 125 }));
  const inside = beatsWithin(long, 60 * 60_000, 120 * 60_000);
  assert.equal(inside.length, 61);
  assert.equal(workoutHeart(inside, 30)!.zones.reduce((sum, { minutes }) => sum + minutes, 0), 60);
  const spike = [110, 200, 110, 110].map((bpm, index) => ({ at: index * 60_000, bpm }));
  assert.equal(workoutHeart(spike, 30)?.drop ?? null, null);
  const hole = [170, 170, 60, 168].map((bpm, index) => ({ at: index * 60_000, bpm }));
  assert.ok((workoutHeart(hole, 30)?.drop ?? 0) <= 2);
});
test('a frase da recomposição avisa o que preocupa e ignora avaliação antiga', () => {
  const now = new Date(2026, 0, 28, 12);
  const diary = Object.fromEntries(Array.from({ length: 28 }, (_, index) => [`2026-01-${String(index + 1).padStart(2, '0')}`, { weight: 80 - index * 0.05 }]));
  const entry = (id: string, date: string, waist: number, leanMass: number) => ({ id, date, weight: 80, bodyFat: 20, waist, leanMass, body: { height: 180, age: 30, sex: 'male' } });
  const said = (last: [string, number, number], first: [string, number, number]) => recompositionOf({ measurements: [entry('b', ...last), entry('a', ...first)], diary, mealsByDay: {}, consumedOn: {} } as unknown as OrbeSnapshot, now)!.text;
  assert.match(said(['2026-01-27', 85, 61.8], ['2026-01-01', 85, 64.8]), /massa magra diminuiu/);
  assert.match(said(['2026-01-27', 90, 64.8], ['2026-01-01', 85, 64.8]), /cintura aumentou/);
  assert.equal(said(['2025-03-01', 80, 64.8], ['2025-01-01', 88, 64.8]), 'O peso está caindo devagar.');
});

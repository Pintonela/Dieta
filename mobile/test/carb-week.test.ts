import assert from 'node:assert/strict';
import test from 'node:test';

import { planCarbWeek, suggestLoads, type CarbWeek, type WeekLoads } from '../src/domain/carb-week.ts';
import { verifiedMeals } from '../src/domain/engine.ts';
import { DAYS, parseCloudState } from '../src/domain/orbe-state.ts';
import { parseTraining } from '../src/domain/workouts.ts';

const now = new Date(2026, 11, 23, 20); // quarta-feira
const food = (name: string, key: string, grams: number) => ({ name, key, grams, qty: `${grams} g` });
const menu = (): any[] => [
  { id: 'cafe', title: 'Café', items: [food('Aveia', 'aveia', 60), food('Ovo', 'ovo', 120), food('Morangos', 'morango', 100)] },
  { id: 'almoco', title: 'Almoço', items: [food('Peito de Frango Grelhado', 'frango', 150), food('Arroz', 'arroz', 180), food('Feijão', 'feijao', 100), food('Azeite', 'azeite', 10)] },
  { id: 'jantar', title: 'Jantar', items: [food('Peito de Frango Grelhado', 'frango', 120), food('Arroz', 'arroz', 150), food('Mamão', 'mamao', 150), food('Nozes', 'nozes', 15)] },
];
const read = (measurement: any = {}, extra: any = {}) => parseCloudState(JSON.stringify({ state: {
  mealsByDay: Object.fromEntries(DAYS.map(({ id }) => [id, verifiedMeals(menu())])), checks: {}, checkDates: {},
  measurements: [{ id: 'a', date: '2026-12-20', weight: 80, ...measurement }], ...extra } }), now);
const loads: WeekLoads = { seg: 'heavy', ter: 'light', qua: 'heavy', qui: 'rest', sex: 'heavy', sab: 'rest', dom: 'rest' };

test('move carboidratos para os dias pesados e mantém o total da semana', () => {
  const week = planCarbWeek(read(), loads);
  const of = (day: string) => week.days.find((entry) => entry.day === day)!;
  assert.equal(week.days.length, 7);
  assert.ok(of('seg').after.c > of('ter').after.c && of('ter').after.c > of('qui').after.c);
  assert.ok(of('seg').after.c > of('seg').before.c && of('qui').after.c < of('qui').before.c);
  assert.ok(Math.abs(week.after / week.before - 1) < 0.03, `total ${week.before} → ${week.after}`);
  // Só alimentos de carboidrato mudam.
  assert.deepEqual([...new Set(week.days.flatMap(({ foods }) => foods.map(({ name }) => name)))].sort(), ['Arroz', 'Aveia']);
  for (const { before, after } of week.days) assert.ok(Math.abs(after.p - before.p) < before.p * 0.06, `proteína ${before.p} → ${after.p}`);
});

const apply = (week: CarbWeek) => read({}, { mealsByDay: Object.fromEntries(week.days.map(({ day, change }) => [day, change.meals])), macroDietBaseByDay: Object.fromEntries(week.days.map(({ day, change }) => [day, change.base])) });

test('repetir a distribuição não muda nada, e trocar os dias não acumula', () => {
  const first = planCarbWeek(read(), loads);
  assert.ok(planCarbWeek(apply(first), loads).days.every(({ foods }) => !foods.length));
  const other: WeekLoads = { seg: 'rest', ter: 'heavy', qua: 'rest', qui: 'heavy', sex: 'light', sab: 'heavy', dom: 'light' };
  let week = first;
  for (let round = 0; round < 6; round += 1) week = planCarbWeek(apply(week), round % 2 ? loads : other);
  assert.ok(Math.abs(week.after / first.before - 1) < 0.03, `${first.before} → ${week.after}`);
});

test('alimento trocado depois de um ajuste não volta pela base antiga', () => {
  const old = menu();
  old[0].items[2] = food('Maçã', 'maca', 130);
  const [monday] = planCarbWeek(read({}, { macroDietBaseByDay: { seg: verifiedMeals(old) } }), loads).days;
  assert.ok(!JSON.stringify(monday.change).includes('Maçã'));
});

test('pão francês muda por unidade inteira', () => {
  const bread = menu();
  bread[0].items.push(food('Pão Francês', 'pao_frances', 100));
  const week = planCarbWeek(read({}, { mealsByDay: Object.fromEntries(DAYS.map(({ id }) => [id, verifiedMeals(bread)])) }), loads);
  for (const { change } of week.days) assert.equal(Number(change.meals[0].items[3].grams) % 50, 0);
});

test('recusa dias iguais, dieta sem carboidrato para mudar e descanso abaixo do basal; peso não é obrigatório', () => {
  assert.equal(planCarbWeek(read({ weight: null }), loads).days.length, 7);
  assert.throws(() => planCarbWeek(read(), Object.fromEntries(DAYS.map(({ id }) => [id, 'heavy'])) as WeekLoads), /iguais/);
  assert.throws(() => planCarbWeek(read({}, { mealsByDay: { seg: verifiedMeals(menu()), ter: verifiedMeals([{ id: 'a', items: [food('Ovo', 'ovo', 120)] }] as any) } }), loads), /Terça-feira não tem arroz/);
  const mean = planCarbWeek(read(), loads).before / 7;
  assert.ok(planCarbWeek(read({ energy: { status: 'calculated', tmb: mean - 120, get: 2500 } }), loads).swing < 0.25);
  assert.throws(() => planCarbWeek(read({ energy: { status: 'calculated', tmb: mean + 200, get: 2500 } }), loads), /abaixo do metabolismo basal/);
});

test('os dias vêm dos treinos quando há histórico e da avaliação quando não há', () => {
  const session = (daysAgo: number, sets: number) => ({ id: `w${daysAgo}`, title: 'Treino', startTime: new Date(2026, 11, 23 - daysAgo, 18).toISOString(), exercises: [{ title: 'Supino', sets }] });
  // Segundas pesadas, quintas leves e um sábado avulso.
  const training = parseTraining(JSON.stringify({ workouts: [2, 9, 16, 23].map((age) => session(age, 20)).concat([6, 13, 20].map((age) => session(age, 8)), session(4, 20), session(30, 20)) }), now);
  const focus = { dietaryFocus: { trainingDays: 'ter,sab', trainingType: 'musculação' } };
  const habit = suggestLoads(read(focus), training, now)!;
  assert.match(habit.from, /seus treinos/);
  assert.deepEqual(habit.loads, { seg: 'heavy', ter: 'rest', qua: 'rest', qui: 'light', sex: 'rest', sab: 'rest', dom: 'rest' });
  // Dia sim, dia não: nenhum dia da semana é fixo, então vale a avaliação.
  const alternate = parseTraining(JSON.stringify({ workouts: Array.from({ length: 20 }, (_, index) => session(index * 2, 20)) }), now);
  assert.match(suggestLoads(read(focus), alternate, now)!.from, /avaliação/);
  const planned = suggestLoads(read(focus), null, now)!;
  assert.match(planned.from, /20\/12\/2026/);
  assert.deepEqual(DAYS.filter(({ id }) => planned.loads[id] !== 'rest').map(({ id }) => id), ['ter', 'sab']);
  assert.equal(suggestLoads(read(), null, now), null);
});

test('sem peso não inventa meta por quilo, e macarrão não é maçã', () => {
  assert.ok(planCarbWeek(read({ weight: null }), loads).days.every(({ change }) => change.settings === null));
  const pasta = verifiedMeals([{ id: 'a', items: [food('Macarrão cozido', 'macarrao', 250), food('Peito de Frango Grelhado', 'frango', 500), food('Azeite', 'azeite', 60)] }] as any);
  assert.ok(planCarbWeek(read({}, { mealsByDay: { seg: pasta, qui: pasta } }), loads).days.some(({ foods }) => foods.length));
});

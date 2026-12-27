import assert from 'node:assert/strict';
import test from 'node:test';

import { planExtra, yesterdayMeal } from '../src/domain/diary.ts';
import { withChanges } from '../src/domain/marks.ts';
import { DAYS, dayIdOf, localDateKey, parseCloudState, plannedForDay, type OrbeSnapshot } from '../src/domain/orbe-state.ts';
import { dietStep, sundayTalk, talkIsDue } from '../src/domain/sunday-talk.ts';

// Domingo, 27/12/2026.
const now = new Date(2026, 11, 27, 20);
const back = (days: number) => new Date(2026, 11, 27 - days, 12);
const food = (name: string, key: string, grams: number, kcal: number, p: number, c: number, g: number) => ({ name, key, grams, qty: `${grams} g`, kcal, p, c, g, f: 0, cl: c });
const meals = [
  { id: 'cafe', title: 'Café', items: [food('Aveia em flocos', 'aveia', 100, 394, 13.9, 66.6, 8.5), food('Ovo inteiro', 'ovo', 120, 175, 16, 0.7, 11.4)] },
  { id: 'almoco', title: 'Almoço', items: [food('Peito de frango grelhado', 'frango', 200, 318, 64, 0, 5), food('Arroz branco cozido', 'arroz', 500, 640, 12.5, 140.5, 1), food('Azeite', 'azeite', 15, 132, 0, 0, 15)] },
  { id: 'jantar', title: 'Jantar', items: [food('Peito de frango grelhado', 'frango', 150, 238, 48, 0, 3.7), food('Arroz branco cozido', 'arroz', 300, 384, 7.5, 84.3, 0.6)] },
];
/** Quatro semanas de peso, com `slope` quilos por dia, e a dieta comida por inteiro. */
function person({ goal = 'emagrecimento', slope = 0, tmb = 1500, health = 'none', diary = true } = {}): OrbeSnapshot {
  const probe = parseCloudState(JSON.stringify({ state: { mealsByDay: { seg: meals } } }), now);
  const kcal = probe.mealsByDay.seg.flatMap(({ items }) => items).reduce((sum, item) => sum + item.kcal, 0);
  return parseCloudState(JSON.stringify({ state: {
    mealsByDay: Object.fromEntries(DAYS.map(({ id }) => [id, meals])),
    diary: diary ? Object.fromEntries(Array.from({ length: 27 }, (_, index) => [localDateKey(back(index + 1)), { weight: 80 - slope * index, total: { kcal, p: 150, c: 280, g: 45, n: 7, of: 7 } }])) : {},
    measurements: [{ id: 'm', date: '2026-12-10', weight: 80, energy: { status: 'calculated', tmb, get: 2500 }, dietaryFocus: { primary: goal, health } }],
  } }), now);
}

test('peso parado com a dieta seguida: propõe um passo pequeno, sempre com os sete dias', () => {
  const step = dietStep(person(), now);
  assert.ok(step);
  assert.equal(step.changes.length, 7);
  assert.ok(step.before - step.after >= 50 && step.before - step.after <= 300, `${step.before} → ${step.after}`);
  const names = (meals: { items: { name?: string; grams?: unknown }[] }[]) => Object.fromEntries(meals.flatMap(({ items }) => items.map(({ name, grams }) => [name, grams])));
  const [before, after] = [names(person().plan!.meals.seg!), names(step.changes[0].meals)];
  assert.deepEqual([after['Peito de frango grelhado'], after['Ovo inteiro']], [before['Peito de frango grelhado'], before['Ovo inteiro']]);
  assert.ok(Number(after['Arroz branco cozido']) < Number(before['Arroz branco cozido']));
  const applied = withChanges(person(), step.changes, now);
  assert.ok(Math.abs(plannedForDay(applied, 'seg').kcal - step.after) < 3);
  assert.equal(sundayTalk(person(), null, now).proposal.kind, 'dieta');
});

test('perda rápida pede mais comida, qualquer que seja o objetivo', () => {
  const step = dietStep(person({ slope: -0.2 }), now);
  assert.ok(step && step.after > step.before);
});

test('sem propor mexer nas calorias: no caminho certo, abaixo do piso, com cuidado de saúde ou sem dados', () => {
  assert.equal(dietStep(person({ slope: -0.06 }), now), null);
  assert.equal(dietStep(person({ tmb: 2250 }), now), null);
  assert.equal(dietStep(person({ health: 'condition' }), now), null);
  assert.equal(dietStep(person({ diary: false }), now), null);
  assert.equal(sundayTalk(person({ diary: false }), null, now).proposal.title, 'Registrar três dias inteiros');
});

test('o convite aparece domingo e segunda, até a conversa ser vista', () => {
  assert.equal(talkIsDue(null, now), true);
  assert.equal(talkIsDue('2026-12-27', new Date(2026, 11, 28, 9)), false);
  assert.equal(talkIsDue('2026-12-21', new Date(2026, 11, 28, 9)), true);
  assert.equal(talkIsDue(null, new Date(2026, 11, 29, 9)), false);
});

test('o mesmo de ontem: só o que foi marcado, e nada quando é igual ao plano de hoje', () => {
  const snapshot = person();
  const [yesterday, today] = [dayIdOf(back(1)), dayIdOf(now)];
  const [lunch] = snapshot.mealsByDay[today].filter(({ id }) => id === 'almoco');
  assert.deepEqual(yesterdayMeal(snapshot, lunch, now), []);
  snapshot.consumedOn = { [`${yesterday}:almoco:0`]: localDateKey(back(1)), [`${yesterday}:almoco:1`]: localDateKey(back(8)) };
  const eaten = yesterdayMeal(snapshot, lunch, now);
  assert.deepEqual(eaten.map(({ name }) => name), ['Peito de frango grelhado']);
  assert.equal(planExtra(eaten[0]).kcal, eaten[0].kcal);
  snapshot.consumedOn = Object.fromEntries([0, 1, 2].map((index) => [`${yesterday}:almoco:${index}`, localDateKey(back(1))]));
  assert.deepEqual(yesterdayMeal(snapshot, lunch, now), []);
  const free = planExtra({ name: 'Refeição livre', key: 'refeed', quantity: '1', grams: 1, kcal: 900, protein: 0, carbs: 0, fat: 0 });
  assert.deepEqual([free.kcal, free.p, free.grams], [900, null, null]);
});

test('sem pesos suficientes, pede a pesagem em vez de dizer que está tudo bem', () => {
  const { proposal } = sundayTalk(person({ diary: false }), null, now);
  assert.notEqual(proposal.kind, 'manter');
});

/** Os últimos sete dias marcados por inteiro. */
const eatenWeek = (snapshot: OrbeSnapshot): OrbeSnapshot => ({ ...snapshot, consumedOn: Object.fromEntries(Array.from({ length: 7 }, (_, days) => back(days)).flatMap((date) => (snapshot.mealsByDay[dayIdOf(date)] ?? []).flatMap((meal) => meal.items.map((_, index) => [`${dayIdOf(date)}:${meal.id}:${index}`, localDateKey(date)])))) });

test('saúde vem primeiro: nunca “seguir como está” com perda e gestação, doença ou peso baixo', () => {
  const said = (options: Parameters<typeof person>[0]) => sundayTalk(eatenWeek(person(options)), null, now).proposal;
  for (const health of ['pregnancy', 'eating', 'condition']) assert.match(`${said({ health, slope: -0.2 }).title} ${said({ health, slope: -0.2 }).why}`, /profissional.*caindo.*médico/, health);
  assert.match(said({ health: 'pregnancy', slope: -0.06 }).why, /caindo/);
  assert.match(said({ health: 'condition' }).title, /profissional/);
});

test('diz o motivo certo quando nada muda', () => {
  const said = (options: Parameters<typeof person>[0]) => sundayTalk(eatenWeek(person(options)), null, now).proposal;
  assert.match(said({ slope: 0.07 }).why, /peso subiu/);
  assert.match(said({ slope: 0 }).why, /parado/);
  assert.match(said({ tmb: 2250 }).why, /limites seguros/);
  assert.match(said({ slope: -0.06 }).why, /ritmo tranquilo/);
});

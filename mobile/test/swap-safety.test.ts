import assert from 'node:assert/strict';
import test from 'node:test';

import { FOOD_LABELS, readFoodRules } from '../src/domain/nutri-foods.ts';
import { balance, planAdjustment, stepCalories } from '../src/domain/diet.ts';
import { withRealSpend } from '../src/domain/projection.ts';
import type { FoodItem, OrbeSnapshot } from '../src/domain/orbe-state.ts';
import { goalProblem, underweight } from '../src/domain/safety.ts';
import { SWAP_FOODS, SWAPS } from '../src/domain/swap-table.ts';
import { applySwap, createSwap, restrictionsOf, safeSwaps, swapNotice, swapOptionsOf } from '../src/domain/swaps.ts';

const food = (key: string, kcal: number | null = 150): FoodItem => ({ name: FOOD_LABELS[key] ?? key, key, quantity: '100 g', grams: 100, kcal, protein: 1, carbs: 1, fat: 1 });
const person = (foodRestrictions: string, onDiet?: string) => ({ measurements: [{ id: 'a', focus: { foodRestrictions } }], plan: { settings: { seg: onDiet === undefined ? {} : { restrictions: onDiet } } } }) as unknown as OrbeSnapshot;
const FORBIDDEN: Record<string, RegExp> = {
  amendoim: /amendoim/i, lactose: /queijo|leite|coalhada/i, 'glúten': /pão|macarrão|aveia/i, peixe: /tilápia|pescada|atum/i, ovo: /ovo|macarrão/i, nozes: /nozes|castanha|amêndoa|amendoim/i,
  vegetariana: /frango|patinho|lombo|tilápia|atum/i, vegano: /queijo|leite|coalhada|ovo|frango|patinho|lombo|tilápia|atum/i, 'alergia a kiwi': /kiwi/i, fruta: /melancia|melão|kiwi|pera|laranja|tangerina|banana|manga|goiaba|ameixa/i,
};

test('toda opção de troca tem os ingredientes declarados', () => {
  for (const { options } of SWAPS) for (const { name } of options) assert.ok(SWAP_FOODS[name]?.length, name);
});

test('nenhuma troca oferece o que a pessoa não pode comer', () => {
  for (const [text, forbidden] of Object.entries(FORBIDDEN)) for (const key of Object.keys(FOOD_LABELS)) for (const snapshot of [person(text), person('', text)]) {
    for (const { name } of safeSwaps(snapshot, food(key))) assert.doesNotMatch(name, forbidden, `${text}: ${key} → ${name}`);
  }
  assert.ok(safeSwaps(person('amendoim'), food('nozes')).length, 'sobram as opções seguras');
  assert.match(swapNotice(person('amendoim'), food('nozes'))!, /restrições/);
  assert.equal(swapNotice(person(''), food('nozes')), null);
});

test('restrição que o app não entende desliga as trocas prontas, e a troca proibida é recusada ao gravar', () => {
  assert.deepEqual(safeSwaps(person('alergia a corante azul'), food('arroz')), []);
  assert.match(swapNotice(person('alergia a corante azul'), food('arroz'))!, /Não entendi/);
  const snapshot = { ...person('peixe'), mealsByDay: { seg: [{ id: 'almoco', title: 'Almoço', time: '12:00', items: [food('frango')] }] } } as unknown as OrbeSnapshot;
  const fish = swapOptionsOf(food('frango')).find(({ name }) => /Tilápia/.test(name))!;
  assert.throws(() => createSwap(snapshot, { day: 'seg', mealId: 'almoco', index: 0 }, fish, false), /restrições/);
});

test('as restrições da avaliação e da dieta somam; a avaliação fictícia não conta', () => {
  assert.deepEqual([...restrictionsOf(person('peixe', 'ovo')).excluded].sort(), [...new Set([...readFoodRules('peixe', '').excluded, ...readFoodRules('ovo', '').excluded])].sort());
  assert.equal(restrictionsOf({ measurements: [{ id: 'm-init', focus: { foodRestrictions: 'peixe' } }], plan: null } as never).excluded.size, 0);
});

test('macarrão não vira fruta, e a porção acompanha a energia do que sai', () => {
  assert.deepEqual(swapOptionsOf(food('macarrao')).map(({ name }) => name), ['Batata inglesa cozida', 'Batata-doce cozida']);
  const potato = swapOptionsOf(food('arroz', 365)).find(({ name }) => /doce/.test(name))!;
  assert.ok(Math.abs(potato.kcal - 365) < 10 && potato.grams > 380, JSON.stringify(potato));
  assert.equal(potato.qty, `${potato.grams} g`);
  assert.equal(swapOptionsOf(food('arroz', null))[1].grams, 140);
  assert.ok(swapOptionsOf(food('frango', 330)).every(({ grams }) => grams <= 130));
});

test('abaixo do peso não emagrece; sem altura, não há como dizer', () => {
  assert.deepEqual([underweight(45, { height: 170, age: 22 }), underweight(60, { height: 170, age: 22 }), underweight(60, { height: 170, age: 70 }), underweight(45, { height: null, age: 22 })], [true, false, true, false]);
  assert.match(goalProblem(1600, { get: 1900, thin: true })!, /abaixo do peso/);
  assert.equal(goalProblem(2000, { get: 1900, thin: true }), null);
});

test('o gasto salvo na meta vale na dieta nova, menos o padrão do site e o erro de digitação', () => {
  const get = (getDaily: number | null) => withRealSpend({ plan: { projection: { getDaily, targetBf: null } } } as unknown as OrbeSnapshot, { get: 2740 }).get;
  assert.deepEqual([get(2300), get(null), get(2700), get(230), get(9000)], [2300, 2740, 2740, 2740, 2740]);
});

test('na semana toda, cada refeição recebe a sua porção, e o jantar para em 100 g', () => {
  const chicken = (kcal: number) => food('frango', kcal);
  const week = { ...person(''), mealsByDay: { ...person('').mealsByDay, seg: [{ id: 'almoco', title: 'Almoço', time: '', items: [chicken(200)] }, { id: 'jantar', title: 'Jantar', time: '', items: [chicken(200)] }], ter: [{ id: 'jantar', title: 'Jantar', time: '', items: [chicken(80)] }] } } as unknown as OrbeSnapshot;
  const target = { day: 'seg', mealId: 'almoco', index: 0 } as const;
  const fish = safeSwaps(week, week.mealsByDay.seg![0].items[0], 'almoco').find(({ name }) => /Tilápia/.test(name))!;
  const after = applySwap(week.mealsByDay, createSwap(week, target, fish, true));
  const [lunch, dinner, small] = [after.seg![0].items[0].grams!, after.seg![1].items[0].grams!, after.ter![0].items[0].grams!];
  assert.equal(lunch, 130);
  assert.equal(dinner, 100);
  assert.ok(small < 100, String(small));
});

test('o ajuste de domingo não esquece a restrição, e abaixo do peso vale o maior gasto', () => {
  const meals = [{ id: 'almoco', title: 'Almoço', time: '', items: [{ name: 'Arroz branco cozido', key: 'arroz', qty: '300 g', grams: 300, kcal: 385, p: 7.5, c: 84, f: 1, cl: 83, g: 0.6 }] }];
  const snapshot = { measurements: [], mealsByDay: {}, plan: { meals: { seg: meals }, bases: {}, priorities: {}, settings: { seg: { restrictions: 'amendoim, leite' } } } } as unknown as OrbeSnapshot;
  const { change } = stepCalories(snapshot, 'seg', { kcal: 400, proteinPerKg: 1.6, carbsPercent: 50, fatPercent: 25, assessmentWeight: 70, assessmentDate: null }, 50);
  assert.equal(change.settings!.restrictions, 'amendoim, leite');
  const plan = { projection: { getDaily: 1300 } } as OrbeSnapshot['plan'];
  assert.equal(withRealSpend({ plan }, { weight: 45, get: 1900, body: { height: 170, age: 30, sex: 'female' } } as never).get, 1900);
  assert.equal(withRealSpend({ plan }, { weight: 70, get: 1900, body: { height: 170, age: 30, sex: 'female' } } as never).get, 1300);
});

test('ajustar a dieta não põe pão para quem não come glúten', () => {
  const egg = { name: 'Ovo cozido', key: 'ovo', qty: '100 g', grams: 100, kcal: 146, p: 13, c: 0.6, f: 0, cl: 0.6, g: 9.5 };
  const rice = { name: 'Arroz branco cozido', key: 'arroz', qty: '300 g', grams: 300, kcal: 385, p: 7.5, c: 84, f: 1, cl: 83, g: 0.6 };
  const meals = [{ id: 'cafe', title: 'Café da manhã', time: '', items: [egg] }, { id: 'almoco', title: 'Almoço', time: '', items: [rice] }];
  const names = (restrictions?: string) => {
    const snapshot = { measurements: [], mealsByDay: {}, plan: { meals: { seg: meals }, bases: {}, priorities: {}, settings: { seg: restrictions ? { restrictions } : {} } } } as unknown as OrbeSnapshot;
    return JSON.stringify(planAdjustment(snapshot, 'seg', balance({ kcal: 1500, proteinPerKg: 1, carbsPercent: 0, fatPercent: 25, assessmentWeight: 70, assessmentDate: null }), []).change.meals);
  };
  assert.match(names(), /Pão francês/);
  assert.doesNotMatch(names('glúten'), /Pão/);
  assert.doesNotMatch(names('alergia a corante azul'), /Pão/);
});

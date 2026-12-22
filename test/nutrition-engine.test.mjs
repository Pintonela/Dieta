import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../nutrition-engine.js', import.meta.url), 'utf8');
const { installNutritionEngine } = await import(
  'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
);

const TACO_FOODS = {
  aveia: { kcal: 394, p: 13.9, g: 8.5, c: 66.6, f: 9.1, source: 'TACO 4a ed., aveia em flocos crua' },
  arroz: { kcal: 128, p: 2.5, g: 0.2, c: 28.1, f: 1.6, source: 'TACO 4a ed., arroz tipo 1 cozido' },
  feijao: { kcal: 76, p: 4.8, g: 0.5, c: 13.6, f: 8.5, source: 'TACO 4a ed., feijão carioca cozido' },
  frango: { kcal: 159, p: 32, g: 2.5, c: 0, f: 0, source: 'TACO 4a ed., peito sem pele grelhado' },
  azeite: { kcal: 884, p: 0, g: 100, c: 0, f: 0, source: 'TACO 4a ed., azeite de oliva extra virgem' },
  pao_frances: { kcal: 300, p: 8, g: 3.1, c: 58.6, f: 2.3, source: 'TACO 4a ed., pão francês' },
  morango: { kcal: 30, p: 0.9, g: 0.3, c: 6.8, f: 1.7, source: 'TACO 4a ed., morango cru' },
  legumes: { kcal: 27.5, p: 1.45, g: 0.35, c: 5.55, f: 3, source: 'TACO 4a ed., referência composta de vegetais cozidos' },
  tomate: { kcal: 15, p: 1.1, g: 0.2, c: 3.1, f: 1.2, source: 'TACO 4a ed., tomate cru' }
};

function makeEngine(meals) {
  const state = { mealsByDay: { seg: meals }, priorityFoodsByDay: {} };
  const sum = items => items.reduce((total, item) => {
    for (const key of ['kcal', 'p', 'c', 'g', 'f', 'cl']) total[key] = (total[key] || 0) + (Number(item[key]) || 0);
    return total;
  }, {});
  return installNutritionEngine({
    getState: () => state,
    getDayMeals: dayId => state.mealsByDay[dayId] || [],
    calcDayMacros: dayMeals => sum(dayMeals.flatMap(meal => meal.items || [])),
    calculateMacroGramTargets: settings => settings,
    getFoodUnitConfig: () => null,
    formatFoodQuantity: (_item, grams) => grams + ' g',
    originalSumMacros: sum,
    nutritionReferences: { TACO_FOODS, TBCA_FOODS: {}, USDA_FOODS: {}, BRAND_FOODS: {} }
  });
}

test('normalizes legacy Quaker oats to generic TACO oats', () => {
  const engine = makeEngine([]);
  const item = { name: 'Quaker Aveia em Flocos', key: 'aveia', grams: 45 };
  engine.applyVerifiedFoodComposition(item);

  assert.equal(item.name, 'Aveia');
  assert.equal(item.key, 'aveia');
  assert.equal(item.nutritionSourceType, 'TACO');
  assert.match(item.nutritionSource, /TACO 4a ed/);
  assert.ok(Math.abs(item.p - 6.255) < 1e-9);
  assert.ok(Math.abs(item.c - 29.97) < 1e-9);
  assert.ok(Math.abs(item.g - 3.825) < 1e-9);
  assert.ok(Math.abs(item.kcal - 177.3) < 1e-9);
});

test('editing a zero-gram food loads its reference macros and calories', () => {
  const meals = [{ id: 'almoco', items: [
    { name: 'Frango', key: 'frango', grams: 0, kcal: 0, p: 0, c: 0, g: 0 }
  ]}];
  const engine = makeEngine(meals);
  const changed = engine.updateFoodGrams('seg', 'almoco', 0, 100);
  const item = meals[0].items[0];

  assert.equal(changed, true);
  assert.equal(item.grams, 100);
  assert.equal(item.kcal, 159);
  assert.equal(item.p, 32);
  assert.equal(item.c, 0);
  assert.equal(item.g, 2.5);
  assert.equal(item.nutritionSourceType, 'TACO');
});

test('preview keeps every food inside its configured expansion limit', () => {
  const meals = [{
    id: 'cafe',
    items: [
      { name: 'Arroz', key: 'arroz', grams: 100 },
      { name: 'Feijão', key: 'feijao', grams: 100 },
      { name: 'Quaker Aveia em Flocos', key: 'aveia', grams: 45 },
      { name: 'Frango', key: 'frango', grams: 100 },
      { name: 'Azeite', key: 'azeite', grams: 10 }
    ]
  }];
  const engine = makeEngine(meals);
  const result = engine.buildMacroAdjustmentPreview('seg', {
    kcal: 1200, p: 60, c: 130, g: 40, valid: true
  });

  assert.equal(result.error, undefined);
  assert.ok(result.changes.some(change => change.name === 'Aveia'));
  for (const change of result.changes) {
    assert.ok(Number.isFinite(change.to));
    assert.ok(change.to >= 0);
    assert.ok(change.to <= change.maxGrams + 1e-8);
  }
  for (const key of ['arroz', 'feijao']) {
    const change = result.changes.find(entry => (key === 'arroz' ? /arroz/i : /feij/i).test(entry.name));
    assert.ok(change);
    assert.ok(change.to <= change.from * 1.8 + 1e-8);
  }
});

test('existing oats at zero grams remain adjustable and use TACO composition', () => {
  const meals = [{
    id: 'cafe',
    items: [
      { name: 'Aveia', key: 'aveia', grams: 0, kcal: 0, p: 0, c: 0, g: 0 },
      { name: 'Arroz', key: 'arroz', grams: 100 },
      { name: 'Frango', key: 'frango', grams: 100 }
    ]
  }];
  const engine = makeEngine(meals);
  const result = engine.buildMacroAdjustmentPreview('seg', {
    kcal: 1000, p: 50, c: 100, g: 25, valid: true
  });

  assert.equal(result.error, undefined);
  const oats = result.changes.find(change => change.name === 'Aveia');
  assert.ok(oats, 'zero-gram oats should be included as an adjustable food');
  assert.equal(oats.from, 0);
  assert.equal(oats.nutritionSeeded, true);
  assert.ok(oats.to > 0, 'oats should receive a positive portion when carbohydrate target needs it');
  assert.ok(oats.to <= 45 * 2.5 + 1e-8, 'oats must respect the existing 2.5x expansion cap');
});


test('distributes meal carbs and caps repeated fruit and vegetables', () => {
  const meals = [
    { id: 'cafe', title: 'Café da Manhã', items: [
      { name: 'Aveia', key: 'aveia', grams: 45 },
      { name: 'Morango', key: 'morango', grams: 100 },
      { name: 'Legumes Cozidos', key: 'legumes', grams: 100 },
      { name: 'Frango', key: 'frango', grams: 80 }
    ]},
    { id: 'almoco', title: 'Almoço', items: [
      { name: 'Arroz', key: 'arroz', grams: 100 },
      { name: 'Feijão', key: 'feijao', grams: 100 },
      { name: 'Morango', key: 'morango', grams: 150 },
      { name: 'Legumes Cozidos', key: 'legumes', grams: 150 },
      { name: 'Frango', key: 'frango', grams: 80 }
    ]},
    { id: 'jantar', title: 'Jantar', items: [
      { name: 'Morango', key: 'morango', grams: 100 },
      { name: 'Legumes Cozidos', key: 'legumes', grams: 100 },
      { name: 'Frango', key: 'frango', grams: 80 }
    ]}
  ];
  const engine = makeEngine(meals);
  const result = engine.buildMacroAdjustmentPreview('seg', { kcal: 1800, p: 130, c: 190, g: 50, valid: true });
  assert.equal(result.error, undefined);
  assert.deepEqual(result.optimization.mealCalorieDistribution, { cafe: 0.45, almoco: 0.40, jantar: 0.15 });
  assert.deepEqual(result.optimization.mealCarbDistribution, { cafe: 0.45, almoco: 0.40, jantar: 0.15 });
  assert.deepEqual(result.optimization.oatsBreakfastRangeGrams, [30, 80]);
  assert.equal(result.changes.some(change => change.name === 'Pão francês'), false, 'bread should not be added when breakfast already has oats');
  assert.ok(Number.isFinite(result.after['mealCarbs:cafe']));
  assert.ok(Number.isFinite(result.after['mealCarbs:almoco']));
  assert.ok(Number.isFinite(result.after['mealCarbs:jantar']));
  const mealCarbSum = result.after['mealCarbs:cafe'] + result.after['mealCarbs:almoco'] + result.after['mealCarbs:jantar'];
  assert.ok(Math.abs(mealCarbSum - result.after.c) < 1e-6, 'meal carbohydrate totals must add up to daily carbohydrates');
  const fruitTotal = result.changes.filter(change => /morango/i.test(change.name)).reduce((sum, change) => sum + change.to, 0);
  const vegetableTotal = result.changes.filter(change => /legumes/i.test(change.name)).reduce((sum, change) => sum + change.to, 0);
  assert.ok(fruitTotal <= 200 + 1e-8);
  assert.ok(result.changes.filter(change => /morango/i.test(change.name) && change.to > 0).length <= 2, 'same fruit may have at most two positive portions');
  assert.ok(vegetableTotal <= 200 + 1e-8);
});


test('uses half-portions for fruit and vegetables and caps animal protein by meal', () => {
  const meals = [
    { id: 'cafe', title: 'Café da Manhã', items: [
      { name: 'Morango', key: 'morango', grams: 100 },
      { name: 'Tomate', key: 'tomate', grams: 100 }
    ]},
    { id: 'almoco', title: 'Almoço', items: [
      { name: 'Frango', key: 'frango', grams: 120 },
      { name: 'Arroz', key: 'arroz', grams: 100 }
    ]},
    { id: 'jantar', title: 'Jantar', items: [
      { name: 'Frango', key: 'frango', grams: 120 },
      { name: 'Arroz', key: 'arroz', grams: 100 }
    ]}
  ];
  const engine = makeEngine(meals);
  const result = engine.buildMacroAdjustmentPreview('seg', { kcal: 2200, p: 180, c: 230, g: 60, valid: true });
  assert.equal(result.error, undefined);
  for (const change of result.changes.filter(entry => /morango|tomate/i.test(entry.name))) {
    assert.equal(change.adjustmentStep, 50, 'fruit and vegetables should move in 50 g increments');
    assert.equal(change.to % 50, 0, 'fruit and vegetable portions should be multiples of 50 g');
  }
  const lunchProtein = result.changes.filter(entry => entry.mealId === 'almoco' && /frango/i.test(entry.name)).reduce((sum, entry) => sum + entry.to, 0);
  const dinnerProtein = result.changes.filter(entry => entry.mealId === 'jantar' && /frango/i.test(entry.name)).reduce((sum, entry) => sum + entry.to, 0);
  assert.ok(lunchProtein <= 130 + 1e-8, 'lunch animal protein portions should not exceed 130 g');
  assert.ok(dinnerProtein <= 100 + 1e-8, 'dinner animal protein portions should not exceed 100 g');
});

test('adds French bread only when breakfast has no carbohydrate source', () => {
  const meals = [{ id: 'cafe', title: 'Café da Manhã', items: [
    { name: 'Frango', key: 'frango', grams: 100 }
  ]}];
  const engine = makeEngine(meals);
  const result = engine.buildMacroAdjustmentPreview('seg', { kcal: 600, p: 40, c: 60, g: 20, valid: true });
  assert.equal(result.error, undefined);
  const bread = result.changes.find(change => change.name === 'Pão francês');
  assert.ok(bread?.isNewFood);
  assert.equal(bread.newFood.nutritionSourceType, 'TACO');
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { installNutritionEngine } from '../nutrition-engine.js';

const html = readFileSync(new URL('../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pick = pattern => html.match(pattern)[0];
const site = new Function(`${pick(/const SUBSTITUTIONS_DATA = \[[\s\S]*?\n    \];/)}
${pick(/function findSwapOptionsForItem[\s\S]*?\n    \}/)}
${pick(/function getSwapOption[\s\S]*?\n    \}/)}
${pick(/function getSwapReference[\s\S]*?\n    \}/)}
${pick(/const TACO_FOODS = \{[\s\S]*?const USDA_FOODS = \{[\s\S]*?\n    \};/)}
${pick(/const UNIT_PORTIONS = \{[\s\S]*?\n    \};/)}
${pick(/function getFoodUnitConfig[^\n]*/)}
${pick(/function formatFoodQuantity[\s\S]*?\n    \}/)}
return { SUBSTITUTIONS_DATA, getSwapReference, formatFoodQuantity, getFoodUnitConfig, refs: { TACO_FOODS, BRAND_FOODS, TBCA_FOODS, USDA_FOODS } };`)();
const engine = installNutritionEngine({
  getSwapReference: site.getSwapReference, getFoodUnitConfig: site.getFoodUnitConfig, formatFoodQuantity: site.formatFoodQuantity,
  nutritionReferences: site.refs, getState: () => ({}), getDayMeals: () => []
});
const swapped = (key, option, grams = option.grams) => ({ ...option, grams, key, originalKey: key, originalName: 'Alimento original' });
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} != ${expected}`);

test('reabrir o site mantém a composição de todos os alimentos trocados', () => {
  for (const { items } of site.SUBSTITUTIONS_DATA) for (const { matchKey, options } of items) for (const option of options) {
    const item = engine.applyVerifiedFoodComposition(swapped(matchKey, option));
    for (const field of ['kcal', 'p', 'c', 'f', 'cl', 'g']) near(item[field], option[field], `${matchKey} > ${option.name} ${field}`);
  }
});

test('conserta uma troca salva com os valores do alimento que saiu', () => {
  const option = { name: 'Tilápia / Pescada grelhada', grams: 260, kcal: 413, p: 83, g: 6.5, c: 0, f: 0, cl: 0 };
  const item = engine.applyVerifiedFoodComposition(swapped('frango', option));
  near(item.kcal, 332, 'kcal');
  near(item.p, 67.6, 'proteína');
});

test('opção de troca incompleta não altera a composição salva', () => {
  const { matchKey, options: [option] } = site.SUBSTITUTIONS_DATA[0].items[0];
  const original = { ...option };
  for (const [field, value] of [['grams', 0], ['grams', undefined], ['grams', Infinity], ['kcal', NaN], ['p', undefined], ['g', null], ['c', '10'], ['f', -1], ['cl', undefined]]) {
    const item = swapped(matchKey, original, 100);
    option[field] = value;
    engine.applyVerifiedFoodComposition(item);
    Object.assign(option, original);
    for (const macro of ['kcal', 'p', 'c', 'f', 'cl', 'g']) assert.equal(item[macro], original[macro], `${field}=${value}: ${macro}`);
    assert.equal(item.nutritionVerified, false);
  }
});

test('o alimento trocado não usa a unidade do original', () => {
  const item = swapped('ovo', { name: 'Queijo minas frescal', grams: 60 });
  assert.equal(site.formatFoodQuantity(item), '60 g');
  assert.equal(site.formatFoodQuantity({ name: 'Ovo', key: 'ovo', grams: 120 }), '2 ovos');
});

test('alimento sem troca continua com a referência própria', () => {
  const item = engine.applyVerifiedFoodComposition({ name: 'Peito de Frango', key: 'frango', grams: 100 });
  assert.equal(item.kcal, 159);
  assert.equal(item.nutritionSourceType, 'TACO');
});

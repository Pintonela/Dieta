import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { installNutritionEngine } from '../../nutrition-engine.js';
import { buildWriteScript } from '../src/data/cloud-write.ts';
import { createMarks, queueChanges, removeSent, withChanges, type Change } from '../src/domain/marks.ts';
import { parseCloudState, plannedForDay } from '../src/domain/orbe-state.ts';
import { canEditQuantity, createQuantityEdit, findFood, formatQuantity, inputFor, parseAmount, stepGrams, UNIT_PORTIONS } from '../src/domain/quantity.ts';

const html = readFileSync(new URL('../../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** Porções, trocas, texto da quantidade e tabelas extraídos do próprio site. */
const site = new Function(`${html.match(/const UNIT_PORTIONS = \{[\s\S]*?\n    \};/)![0]}
${html.match(/const SUBSTITUTIONS_DATA = \[[\s\S]*?\n    \];/)![0]}
${html.match(/function findSwapOptionsForItem[\s\S]*?\n    \}/)![0]}
${html.match(/function getSwapOption[\s\S]*?\n    \}/)![0]}
${html.match(/function getFoodUnitConfig[^\n]*/)![0]}
${html.match(/function formatFoodQuantity[\s\S]*?\n    \}/)![0]}
${html.match(/const TACO_FOODS = \{[\s\S]*?const USDA_FOODS = \{[\s\S]*?\n    \};/)![0]}
return { UNIT_PORTIONS, getFoodUnitConfig, formatFoodQuantity, foods: { TACO_FOODS, BRAND_FOODS, TBCA_FOODS, USDA_FOODS } };`)();

const wednesday = new Date(2026, 11, 23, 12);
const sample = (): any => ({
  mealsByDay: { qua: [{ id: 'cafe', title: 'Café', time: '07:30', items: [
    { name: 'Aveia', key: 'aveia', qty: '45 g', grams: 45, kcal: 177.3, g: 3.825, c: 29.97, f: 4.095, cl: 25.875, p: 6.255,
      nutritionProfile: { iron: 2, zinc: null, source: 'TACO' } },
    { name: 'Ovo', key: 'ovo', qty: '2 ovos', grams: 120, kcal: 147, g: 9.94, c: 0.77, f: 0, cl: 0.77, p: 12.58 },
    { name: 'Refeed Livre', key: 'refeed', qty: '1 refeição livre', grams: 1, kcal: 1500, g: 45, c: 210, f: 8, cl: 202, p: 60 },
    { name: 'Chia', key: 'chia', qty: '0 g', grams: 0, kcal: 0, g: 0, c: 0, f: 0, cl: 0, p: 0 },
  ] }] },
  checks: { 'qua:cafe:0': true }, checkDates: { 'qua:cafe:0': '2026-12-23' },
  macroDietBaseByDay: { qua: [{ id: 'base' }], qui: [{ id: 'outra' }] },
  exams: [{ id: 'e1' }],
});
const read = (state: unknown) => parseCloudState(JSON.stringify({ state }), wednesday);
const at = (index: number) => ({ day: 'qua' as const, mealId: 'cafe', index });
const edit = (index: number, input: string, state = sample()) => createQuantityEdit(read(state), at(index), input)!;

test('mais e menos andam em números redondos e não zeram alimento sem referência', () => {
  const [oats, egg] = read(sample()).mealsByDay.qua![0].items;
  const at = (grams: number, item = oats) => [stepGrams({ ...item, grams }, -1), stepGrams({ ...item, grams }, 1)];
  assert.deepEqual([at(45), at(47), at(50), at(120), at(5), at(0)], [[40, 50], [45, 50], [45, 60], [110, 130], [0, 10], [0, 5]]);
  assert.deepEqual(at(120, egg), [60, 180]);
  assert.deepEqual(at(5, { ...oats, key: 'inventado', name: 'Inventado' }), [5, 10]);
  assert.equal(inputFor(egg, 180), '3');
});

async function write(state: any, changes: Change[]) {
  let puts = 0;
  const fetchState = async (_: string, options: any) => {
    if (options.method === 'PUT') { puts++; state = JSON.parse(options.body).state; delete state.diary; /* o diário é só do app e tem os testes dele */ }
    return new Response(JSON.stringify({ state, version: 1 }));
  };
  const result = await new Promise<any>((resolve) => {
    new Function('fetch', 'window', buildWriteScript(changes))(fetchState, { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } });
  });
  return { result, state, puts };
}

/** Abre o estado no motor do site, que refaz as contas pelas tabelas, e muda a quantidade. */
function editOnSite(state: any, index?: number, grams?: number) {
  const engine = installNutritionEngine({
    getState: () => state, getDayMeals: (day: string) => state.mealsByDay[day],
    getFoodUnitConfig: site.getFoodUnitConfig, formatFoodQuantity: site.formatFoodQuantity,
    originalSumMacros: () => ({}), nutritionReferences: site.foods,
  } as any);
  if (index !== undefined) engine.updateFoodGrams('qua', 'cafe', index, grams);
  return state;
}

test('unidades e textos são os do site', () => {
  assert.deepEqual(UNIT_PORTIONS, site.UNIT_PORTIONS);
  assert.equal(formatQuantity({ key: 'pao_frances' } as any, 100), '2 pães franceses');
  for (const key of [...Object.keys(UNIT_PORTIONS), 'aveia']) for (const grams of [50, 60, 62.5, 130, 390]) {
    assert.equal(formatQuantity({ key } as any, grams), site.formatFoodQuantity({ key }, grams));
  }
});

test('grava exatamente o que o motor do site gravaria', async () => {
  for (const [index, input, grams] of [[0, '62,5', 62.5], [1, '3', 180]] as const) {
    const { result, state } = await write(editOnSite(sample()), [edit(index, input)]);
    assert.equal(result.skipped, 0);
    assert.deepEqual(state, editOnSite(sample(), index, grams));
  }
});

test('a tela mostra na hora o mesmo que a nuvem devolve', async () => {
  const change = edit(0, '90');
  const { result } = await write(sample(), [change]);
  const local = withChanges(read(sample()), [change]);
  assert.deepEqual(findFood(local, at(0)), findFood(parseCloudState(result.body, wednesday), at(0)));
  assert.ok(Math.abs(plannedForDay(local, 'qua').kcal - (354.6 + 147 + 1500)) < 1e-9);
  assert.equal(local.consumedOn['qua:cafe:0'], '2026-12-23');
});

test('não passa por cima de uma quantidade mudada no site nem de outro alimento', async () => {
  const onSite = editOnSite(sample(), 0, 30);
  const conflict = await write(structuredClone(onSite), [edit(0, '90')]);
  assert.equal(conflict.result.skipped, 1);
  assert.equal(conflict.puts, 0);
  const swapped = sample();
  swapped.mealsByDay.qua[0].items[0].name = 'Granola';
  assert.equal((await write(swapped, [edit(0, '90')])).result.skipped, 1);
});

test('repetir o envio não multiplica de novo', async () => {
  const change = edit(0, '90');
  const first = await write(sample(), [change]);
  const second = await write(first.state, [change]);
  assert.equal(second.puts, 0);
  assert.equal(second.result.skipped, 0);
});

test('nova edição durante o envio vale, tenha a primeira chegado ou não', async () => {
  const first = edit(0, '90');
  const second = createQuantityEdit(withChanges(read(sample()), [first]), at(0), '60')!;
  const queue = removeSent(queueChanges([first], [second]), [first]);
  assert.equal(queue.length, 1);
  for (const start of [sample(), (await write(sample(), [first])).state]) {
    const { state, result } = await write(start, queue);
    assert.equal(result.skipped, 0);
    assert.equal(state.mealsByDay.qua[0].items[0].grams, 60);
    assert.ok(Math.abs(state.mealsByDay.qua[0].items[0].kcal - 236.4) < 1e-9);
  }
});

test('marcação e quantidade do mesmo alimento convivem na fila', async () => {
  const marks = createMarks(read(sample()), 'cafe', [1], true, wednesday);
  const queue = queueChanges(marks, [edit(1, '1')]);
  assert.equal(queue.length, 2);
  const { state } = await write(sample(), queue);
  assert.equal(state.checks['qua:cafe:1'], true);
  assert.equal(state.mealsByDay.qua[0].items[1].qty, '1 ovo');
});

test('recusa valores ambíguos e alimentos sem proporção', () => {
  const items = read(sample()).mealsByDay.qua![0].items;
  for (const bad of ['', '-5', 'abc', '1.500', '9999', '1e3']) assert.throws(() => parseAmount(items[0], bad), Error, bad);
  for (const bad of ['1,5', '']) assert.throws(() => parseAmount(items[1], bad), Error, bad);
  assert.equal(parseAmount(items[0], '62.5'), 62.5);
  assert.equal(edit(0, '45'), null);
  assert.deepEqual(items.map(canEditQuantity), [true, true, false, true]);
  assert.equal(canEditQuantity({ name: 'Antigo', quantity: '45 g', kcal: 1, protein: 1, carbs: 1, fat: 1 }), false);
});

test('alimento zerado volta com a composição que o site usaria', async () => {
  assert.throws(() => parseAmount({ name: 'Desconhecido', key: 'xyz', quantity: '5 g', grams: 5, kcal: 1, protein: 1, carbs: 1, fat: 1 }, '0'), /não está nas tabelas/);
  const start = editOnSite(sample());
  const back = edit(3, '15', start);
  const { state, result } = await write(structuredClone(start), [back]);
  assert.equal(result.skipped, 0);
  assert.deepEqual(state, editOnSite(sample(), 3, 15));
  assert.deepEqual(findFood(withChanges(read(start), [back]), at(3)), findFood(parseCloudState(result.body, wednesday), at(3)));
  // Segunda edição antes de a primeira chegar.
  const again = createQuantityEdit(withChanges(read(start), [back]), at(3), '30')!;
  const queued = await write(structuredClone(start), queueChanges([back], [again]));
  assert.equal(queued.result.skipped, 0);
  assert.deepEqual(queued.state, editOnSite(sample(), 3, 30));
  const zero = await write(structuredClone(start), [edit(0, '0', start)]);
  assert.equal(zero.state.mealsByDay.qua[0].items[0].kcal, 0);
  assert.equal(findFood(parseCloudState(zero.result.body), at(0))!.grams, 0);
});

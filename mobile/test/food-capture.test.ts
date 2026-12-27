import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readCode, readProduct } from '../src/domain/barcode.ts';
import { foodFrom, foodNames, isPartial } from '../src/domain/diary.ts';
import { joinPrints, nudge, parseDietPrint, parsePlate, plateMissing } from '../src/domain/plate.ts';

const snapshot = { mealsByDay: {}, diary: {} } as any;

test('código de barras: confere o dígito e ignora espaços', () => {
  assert.equal(readCode('7 891000 100103'), '7891000100103');
  assert.deepEqual([readCode('7891000100104'), readCode('123'), readCode('0000000000000'), readCode('abc')], [null, null, null, null]);
});

test('produto: ausente é diferente de zero, e número absurdo não entra', () => {
  const product = (nutriments: object, extra = {}) => ({ product: { product_name: 'Leite condensado', brands: 'Moça, Nestlé', nutriments, ...extra } });
  const food = readProduct(product({ 'energy-kcal_100g': 325, proteins_100g: 7, carbohydrates_100g: 55, fat_100g: 0 }, { serving_quantity: '20' }))!;
  assert.deepEqual([food.name, food.usual, food.per100], ['Leite condensado (Moça)', 20, { kcal: 325, p: 7, c: 55, g: 0, f: null }]);
  assert.equal(foodFrom(food, 20).kcal, 65);
  const partial = readProduct(product({ 'energy-kj_100g': 418.4, fat_100g: 180 }))!;
  assert.deepEqual([partial.per100.kcal, partial.per100.g, partial.usual], [100, null, 100]);
  assert.ok(isPartial(foodFrom(partial, 50)));
  assert.equal(readProduct({ status: 0 }), null);
  assert.throws(() => readProduct(product({})), /sem as calorias/);
});

test('foto do prato: a tabela manda, a IA só completa o que falta', () => {
  assert.ok(foodNames(snapshot).includes('Arroz cozido'));
  const items = parsePlate('```json\n{"alimentos":[{"nome":"arroz cozido","gramas":150,"kcal100":999},{"nome":"Farofa da casa","gramas":30.4,"kcal100":400},{"nome":"Sem peso"},{"nome":"Enorme","gramas":9000,"kcal100":10}]}\n```', snapshot);
  assert.deepEqual(items.map(({ food, grams, guessed }) => [food.name, grams, guessed]), [['Arroz cozido', 150, false], ['Farofa da casa', 30, true], ['Enorme', 0, true]]);
  assert.deepEqual(items.map(({ unread }) => unread ?? false), [false, false, true], 'peso absurdo: a pessoa escreve');
  assert.ok(items[0].food.per100.kcal < 200);
  const guess = foodFrom(items[1].food, 30);
  assert.deepEqual([guess.kcal, guess.p], [120, null]);
  for (const text of ['não sei', '{"alimentos":[]}']) assert.throws(() => parsePlate(text, snapshot), /Não reconheci/);
});

test('print da dieta: guarda a refeição, diz o que foi estimado e não repete a sobra entre prints', () => {
  const answer = JSON.stringify({ alimentos: [
    { refeicao: ' ALMOÇO ', nome: 'arroz cozido', gramas: 200, escrito: true, kcal100: 999 }, { refeicao: 'Almoço', nome: 'Feijão cozido', gramas: null, escrito: false },
    { refeicao: 'Lanche', nome: 'Bolo da vó', gramas: 60, escrito: false, kcal100: 350 }, { nome: 'Sem nada' }, { refeicao: 'x' }] });
  const items = parseDietPrint(answer, snapshot);
  assert.deepEqual(items.map(({ meal, food, guessed, measured }) => [meal, food.name, guessed, measured]), [['Almoço', 'Arroz cozido', false, true], ['Almoço', 'Feijão carioca cozido', false, false], ['Lanche', 'Bolo da vó', true, false]]);
  assert.equal(items[1].grams, Math.round(items[1].food.usual), 'sem quantidade, vale a porção comum do app');
  assert.equal(joinPrints([items, [...items.slice(1), { ...items[0], meal: 'Jantar' }]]).length, 4);
  // Duas porções iguais no mesmo print são da pessoa, não sobra.
  assert.equal(joinPrints([[items[0], items[0]]]).length, 2);
  assert.throws(() => parseDietPrint('{"alimentos":[]}', snapshot), /Não consegui ler/);
});

test('foto do prato: guarda a medida caseira e o ajuste anda um quarto da porção', () => {
  const [item] = parsePlate('{"alimentos":[{"nome":"Farofa da casa","medida":"2 colheres de sopa","gramas":60,"kcal100":400}]}', snapshot);
  assert.equal(item.measure, '2 colheres de sopa');
  assert.deepEqual([nudge(100, true), nudge(100, false), nudge(5, false), nudge(2000, true)], [125, 75, 5, 2000]);
  assert.equal(nudge(3, false), 3);
  const [unread] = parsePlate('{"alimentos":[{"nome":"Farofa da casa","gramas":null,"kcal100":400}]}', snapshot);
  assert.ok(unread.unread);
});

test('foto do prato: comida sem calorias conhecidas aparece no aviso', () => {
  const answer = '{"alimentos":[{"nome":"Arroz cozido","gramas":100,"kcal100":null},{"nome":"Pirão da vó","gramas":80,"kcal100":null}]}';
  assert.deepEqual(plateMissing(answer, snapshot), ['Pirão da vó']);
  assert.equal(parsePlate(answer, snapshot).length, 1);
});

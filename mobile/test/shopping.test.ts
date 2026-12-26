import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCloudState } from '../src/domain/orbe-state.ts';
import { markOf, NO_AMOUNT, sectionOf, shoppingList, shoppingText } from '../src/domain/shopping.ts';

const food = (name: string, grams?: number, extra: Record<string, unknown> = {}) => ({ name, grams, qty: '', kcal: 100, p: 1, c: 1, g: 1, ...extra });
const meal = (id: string, items: unknown[], title = id) => ({ id, title, items });
const read = (mealsByDay: Record<string, unknown[]>) => parseCloudState(JSON.stringify({ state: { mealsByDay } }), new Date(2026, 11, 23));
const amounts = (list: ReturnType<typeof shoppingList>) => Object.fromEntries(list.sections.flatMap(({ items }) => items.map(({ name, amount }) => [name, amount])));

test('soma o mesmo alimento entre refeições e dias, só nos dias escolhidos', () => {
  const snapshot = read({
    seg: [meal('almoco', [food('Arroz Branco (Cozido)', 150)]), meal('jantar', [food('arroz branco cozido', 100)])],
    ter: [meal('almoco', [food('Arroz Branco (Cozido)', 800)])],
  });
  assert.deepEqual(amounts(shoppingList(snapshot)), { 'Arroz Branco (Cozido)': '1,05 kg' });
  assert.deepEqual(amounts(shoppingList(snapshot, ['seg'])), { 'Arroz Branco (Cozido)': '250 g' });
  assert.deepEqual(shoppingList(snapshot, []).sections, []);
});

test('quantidade desconhecida não vira zero, e 0 g fica de fora', () => {
  const snapshot = read({ seg: [meal('a', [food('Queijo', 0), food('Castanha'), food('Aveia', 40)]), meal('b', [food('Aveia')])] });
  assert.deepEqual(amounts(shoppingList(snapshot, ['seg'])), { Aveia: `40 g + ${NO_AMOUNT}`, Castanha: NO_AMOUNT });
});

test('alimentos por unidade mostram unidades, menos quando foram trocados', () => {
  const egg = food('Ovo', 100, { key: 'ovo' });
  const swapped = food('Melão', 200, { key: 'maca', _original: food('Maçã', 130, { key: 'maca' }) });
  const list = shoppingList(read({ seg: [meal('a', [egg, swapped, food('Pão francês (1 unid.)', 50, { key: 'pao_frances' }), food('Pão francês', 50, { key: 'pao_frances' })])], ter: [meal('a', [egg])] }));
  assert.deepEqual(amounts(list), { Ovo: '4 ovos', 'Melão': '200 g', 'Pão francês': '2 pães franceses' });
});

test('refeição livre não entra na lista, mas é contada', () => {
  const list = shoppingList(read({
    sab: [meal('noite', [food('Refeed Noturno', 500, { key: 'refeed' })])],
    dom: [meal('livre', [], 'Refeição livre')],
  }), ['sab', 'dom', 'seg']);
  assert.deepEqual([list.sections, list.freeMeals, list.emptyDays], [[], 2, ['seg']]);
});

test('separa por seção do mercado', () => {
  const cases = {
    produce: ['Banana prata', 'Batata-doce cozida', 'Maçã', 'Qualitá Uva sem Semente Crimson'],
    meat: ['Peito de Frango Grelhado', 'Claras de ovo', 'Atum em água'],
    dairy: ['Iogurte Natural Desnatado', 'Queijo minas frescal'],
    grains: ['Macarrão cozido', 'Feijão Carioca Cozido', 'Pão integral', 'Tapioca (goma hidratada)'],
    other: ['Pasta de amendoim', 'Azeite extra-virgem', 'Whey Protein', 'Nozes sem casca', 'Frango + azeite'],
  };
  for (const [section, names] of Object.entries(cases)) for (const name of names) assert.equal(sectionOf(name), section, name);
});

test('o texto compartilhado leva só o que falta, e a marcação vale para a quantidade', () => {
  const snapshot = read({ seg: [meal('a', [food('Tomates', 100), food('Aveia', 40)])], ter: [meal('a', [food('Tomates', 100)])] });
  const list = shoppingList(snapshot, ['seg']);
  const bought = new Set([markOf(list.sections[0].items[0])]);
  const text = shoppingText(list, ['seg'], bought);
  assert.match(text, /\(Seg\)\nPesos do alimento pronto\. O peso cru é aproximado\./);
  assert.match(text, /- Aveia: 40 g/);
  assert.doesNotMatch(text, /Tomates|Hortifr/);
  assert.match(shoppingText(shoppingList(snapshot, ['seg', 'ter']), ['seg', 'ter'], bought), /- Tomates: 200 g/);
});

test('diz quanto comprar cru do que muda de peso no fogo', () => {
  const meal = (items: object[]) => ({ mealsByDay: { seg: [{ id: 'a', title: 'Almoço', items }] } }) as unknown as Parameters<typeof shoppingList>[0];
  const items = shoppingList(meal([{ key: 'arroz', name: 'Arroz cozido', grams: 660 }, { key: 'frango', name: 'Peito de frango grelhado', grams: 730 }, { key: 'azeite', name: 'Azeite de oliva', grams: 20 }]), ['seg']).sections.flatMap((section) => section.items);
  assert.deepEqual(Object.fromEntries(items.map(({ name, raw }) => [name, raw])), { 'Arroz cozido': 'cerca de 300 g cru', 'Peito de frango grelhado': 'cerca de 1 kg cru', 'Azeite de oliva': null });
});

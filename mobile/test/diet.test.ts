import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { installNutritionEngine } from '../../nutrition-engine.js';
import { buildWriteScript } from '../src/data/cloud-write.ts';
import { balance, dietKey, initialSettings, nutrientsOf, planAdjustment, readGoal } from '../src/domain/diet.ts';
import { macroTargets, verifiedMeals } from '../src/domain/engine.ts';
import * as tables from '../src/domain/food-tables.mjs';
import { createMarks, withChanges, type Change } from '../src/domain/marks.ts';
import { DAYS, parseCloudState } from '../src/domain/orbe-state.ts';
import { lowDietWarning, missingBasis, missingReason, project, readSpend, spendOf } from '../src/domain/projection.ts';
import { nutritionScore } from '../src/domain/score.ts';

const file = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = file('../../dieta_evolu_o_recomposi_o_corporal.html');
const now = new Date(2026, 11, 23, 12);
const pick = (name: string) => html.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n    \\}`))![0];
const handler = (button: string) => html.match(new RegExp(`${button}\\.addEventListener\\('click', \\(\\) => \\{([\\s\\S]*?)\\n      \\}\\);`))![1];

/** O próprio site, com os botões acionados por nome e sem tela. */
const site = new Function('installNutritionEngine', 'DAYS_META', 'state', 'action', 'input', `
  ${html.match(/const SUBSTITUTIONS_DATA = \[[\s\S]*?\n    \];/)![0]}
  ${pick('findSwapOptionsForItem')} ${pick('getSwapOption')} ${pick('getSwapReference')}
  ${html.match(/const TACO_FOODS = \{[\s\S]*?const USDA_FOODS = \{[\s\S]*?\n    \};/)![0]}
  ${html.match(/const UNIT_PORTIONS = \{[\s\S]*?\n    \};/)![0]}
  ${html.match(/function getFoodUnitConfig[^\n]*/)![0]} ${pick('formatFoodQuantity')}
  ${pick('sumMacros').replace('function sumMacros', 'function plainSum')}
  let macroAdjustmentPreview = null, toast = '';
  const getDayMeals = (day) => state.mealsByDay[day];
  const getDayMeta = (day) => DAYS_META.find((entry) => entry.id === day);
  ${pick('getLatestAssessmentWeight')} ${pick('getMacroSettings')} ${pick('balanceMacroPercentages')} ${pick('calculateMacroGramTargets')}
  const calcDayMacros = (meals) => engine.sumMacros(meals.flatMap((meal) => meal.items));
  const engine = installNutritionEngine({ getSwapReference, getState: () => state, getDayMeals, calcDayMacros, calculateMacroGramTargets, getFoodUnitConfig, formatFoodQuantity,
    originalSumMacros: plainSum, nutritionReferences: { TACO_FOODS, BRAND_FOODS, TBCA_FOODS, USDA_FOODS } });
  const { applyVerifiedFoodComposition, buildMacroAdjustmentPreview } = engine;
  const nothing = () => {}, renderPlanning = nothing, renderPlano = nothing, renderResumo = nothing, showDietAdjustmentAnimation = nothing, fmt = String;
  const saveState = () => true, showToast = (text) => { toast = text; };
  const { dayId } = input, readSettings = () => input.settings;
  const document = { getElementById: (id) => ({ value: input[id], focus: nothing }) };
  const actions = {
    settings: () => getMacroSettings(dayId, calcDayMacros(getDayMeals(dayId))),
    balance: () => balanceMacroPercentages(input.settings, 'fat'),
    targets: () => calculateMacroGramTargets(input.settings),
    apply: () => {${handler('applyButton')}}, revert: () => {${handler('revertButton')}},
    copy: () => {${handler('copyDietButton')}}, save: () => {${handler('saveTemplateButton')}},
    template: () => {${handler('applyTemplateButton')}}, remove: () => {${handler('deleteTemplateButton')}},
  };
  const result = actions[action]();
  return { result, toast, state };`) as any;
const onSite = (state: any, action: string, input: any) => site(installNutritionEngine, DAYS, structuredClone(state), action, input);

const food = (name: string, key: string, grams: number) => ({ name, key, grams, qty: `${grams} g` });
const menu = (oats: number): any[] => [
  { id: 'cafe', title: 'Café da Manhã', time: '07:30', items: [food('Aveia', 'aveia', oats), food('Ovo', 'ovo', 120), food('Whey Protein', 'whey', 15), food('Morangos', 'morango', 80), food('Fazenda Bela Vista Iogurte Natural Desnatado', 'iogurte', 170)] },
  { id: 'almoco', title: 'Almoço', time: '12:30', items: [food('Peito de Frango Grelhado', 'frango', 130), food('Arroz', 'arroz', 100), food('Feijão', 'feijao', 100), food('Azeite', 'azeite', 6), food('Maçã', 'maca', 100)] },
  { id: 'jantar', title: 'Jantar', time: '19:30', items: [food('Peito de Frango Grelhado', 'frango', 95), food('Legumes', 'legumes', 100), food('Nozes', 'nozes', 15), food('Mamão', 'mamao', 150)] },
];
const sample = (): any => ({
  mealsByDay: Object.fromEntries(DAYS.map(({ id }, index) => [id, verifiedMeals(menu(40 + index * 5))])),
  checks: { 'qua:cafe:0': true, 'qui:cafe:0': true }, checkDates: { 'qua:cafe:0': '2026-12-23', 'qui:cafe:0': '2026-12-17' },
  macroSettingsByDay: {}, macroTargetsByDay: {}, priorityFoodsByDay: { qua: ['cafe:0'] }, macroDietUndoByDay: {}, macroDietBaseByDay: {}, savedDietTemplates: [],
  planningDay: 'qua', selectedDay: 'qua',
  measurements: [{ id: 'a', date: '2026-12-10', weight: 80, bf: 18, energy: { status: 'calculated', tmb: 1750, get: 2500 } }],
});
const read = (state: unknown) => parseCloudState(JSON.stringify({ state }), now);
const goal = (kcal: string, protein = '2', fat = '25') => readGoal({ kcal, protein, fat }, 80, '2026-12-10');

async function write(state: any, changes: Change[]) {
  let puts = 0;
  state = structuredClone(state);
  const cloud = async (_: string, options: any) => {
    if (options.method === 'PUT') { puts++; state = JSON.parse(options.body).state; delete state.diary; /* o diário é só do app e tem os testes dele */ }
    return new Response(JSON.stringify({ state, version: 1 }));
  };
  const result = await new Promise<any>((resolve) => {
    new Function('fetch', 'window', buildWriteScript(JSON.parse(JSON.stringify(changes))))(cloud, { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } });
  });
  return { result, state, puts };
}
/** Repetir o envio depois de uma resposta perdida não pode mudar nada. */
async function writeTwice(state: any, change: Change) {
  const first = await write(state, [change]);
  assert.equal(first.result.type, 'saved');
  assert.deepEqual([first.result.skipped, first.puts], [0, 1]);
  const second = await write(first.state, [change]);
  assert.deepEqual([second.result.skipped, second.puts], [0, 0]);
  return first;
}
/** O site recalcula pela tabela ao abrir: a última casa decimal pode diferir. */
const plain = (value: unknown) => JSON.parse(JSON.stringify(value, (_, entry) => (typeof entry === 'number' ? Number(entry.toFixed(9)) : entry)));

test('motor, pontuação e tabelas são cópias do site', () => {
  assert.equal(file('../src/domain/nutrition-engine.mjs'), file('../../nutrition-engine.js'));
  assert.equal(file('../src/domain/scoring.mjs'), file('../../scoring.mjs'));
  const source = html.match(/const TACO_FOODS = \{[\s\S]*?const USDA_FOODS = \{[\s\S]*?\n    \};/)![0];
  assert.deepEqual({ ...tables }, new Function(`${source} return { TACO_FOODS, BRAND_FOODS, TBCA_FOODS, USDA_FOODS };`)());
});

test('metas iniciais, equilíbrio e gramas são os do site', () => {
  const saved = [undefined, { kcal: 2300, proteinPerKg: 1.8, carbsPercent: 45, fatPercent: 22 }, { kcal: 2300, proteinPerKg: 9, fatPercent: 60 }, { kcal: 0 }, { proteinPerKg: 2, carbsPercent: 50, fatPercent: null }];
  for (const settings of saved) {
    const state = sample();
    if (settings) state.macroSettingsByDay.qua = settings;
    const total = nutrientTotals(state.mealsByDay.qua);
    const mine = initialSettings(settings as any, total, 80, '2026-12-10');
    assert.deepEqual(mine, onSite(state, 'settings', { dayId: 'qua' }).result);
    for (const fatPercent of [10, 20, 28]) {
      const input = { ...mine, fatPercent };
      assert.deepEqual(balance(input), onSite(state, 'balance', { settings: input }).result);
      const { remainingKcal, ...targets } = onSite(state, 'targets', { settings: balance(input) }).result;
      if (mine.kcal) assert.deepEqual(macroTargets(balance(input)), targets);
    }
  }
});
const nutrientTotals = (meals: any[]) => meals.flatMap((meal) => meal.items).reduce((sum, item) => ({ kcal: sum.kcal + item.kcal, p: sum.p + item.p, c: sum.c + item.c, g: sum.g + item.g }), { kcal: 0, p: 0, c: 0, g: 0 });

test('ajusta, ajusta de novo e reverte exatamente como o site', async () => {
  let state = sample();
  for (const kcal of ['2400', '1900']) {
    const settings = goal(kcal);
    const plan = planAdjustment(read(state), 'qua', settings, ['cafe:0']);
    const expected = onSite(state, 'apply', { dayId: 'qua', settings });
    assert.match(expected.toast, /Dieta atualizada/);
    const { state: next, result } = await writeTwice(state, plan.change);
    assert.deepEqual(plain(next), plain(expected.state));
    const local = withChanges(read(state), [plan.change]);
    assert.deepEqual(local.mealsByDay.qua, parseCloudState(result.body, now).mealsByDay.qua);
    // Os limites de porção do site podem impedir a meta: a prévia mostra o valor real, não o pedido.
    assert.ok(Math.abs(plan.after.kcal - nutrientTotals(next.mealsByDay.qua).kcal) < 1e-6);
    assert.ok(plan.foods.length > 0);
    state = next;
  }
  assert.deepEqual(read(state).plan!.revertible, ['qua']);
  const revert = { kind: 'revert' as const, day: 'qua' as const, before: dietKey(state.mealsByDay.qua) };
  const { state: back } = await writeTwice(state, revert);
  assert.deepEqual(plain(back), plain(onSite(state, 'revert', { dayId: 'qua' }).state));
});

test('não ajusta nem reverte por cima de uma dieta mudada no site', async () => {
  const { change } = planAdjustment(read(sample()), 'qua', goal('2400'), []);
  const other = sample();
  other.mealsByDay.qua[0].items[0].grams = 10;
  const blocked = await write(other, [change]);
  assert.deepEqual([blocked.result.skipped, blocked.puts], [1, 0]);
  other.macroDietUndoByDay.qua = { meals: [] };
  assert.equal((await write(other, [{ kind: 'revert', day: 'qua', before: 'outra' }])).result.skipped, 1);
});

test('copia dia, salva, aplica e exclui modelo como o site', async () => {
  const start = sample();
  start.macroSettingsByDay.qua = goal('2400');
  const copied = await writeTwice(start, { kind: 'copy', from: 'qua', day: 'qui' });
  assert.deepEqual(plain(copied.state), plain(onSite(start, 'copy', { copyDietTargetDay: 'qui' }).state));

  const createdAt = now.toISOString();
  const saved = await writeTwice(start, { kind: 'template', id: 't1', name: 'Dia de treino', createdAt, day: 'qua' });
  const expected = onSite(start, 'save', { savedDietName: 'Dia de treino' }).state;
  assert.deepEqual(plain(saved.state.savedDietTemplates), plain(expected.savedDietTemplates).map((entry: any) => ({ ...entry, id: 't1', createdAt })));
  const [summary] = parseCloudState(saved.result.body, now).plan!.templates;
  assert.deepEqual([summary.name, summary.mealCount], ['Dia de treino', 3]);

  const input = { savedDietTemplateSelect: 't1', savedDietTemplateTargetDay: 'qui' };
  const applied = await writeTwice(saved.state, { kind: 'templateApply', id: 't1', day: 'qui' });
  // O dia aberto no site é escolha de tela: o app não mexe nele.
  assert.deepEqual(plain({ ...applied.state, planningDay: 'qui', selectedDay: 'qui' }), plain(onSite(saved.state, 'template', input).state));
  const undone = await write(applied.state, [{ kind: 'revert', day: 'qui', before: dietKey(applied.state.mealsByDay.qui) }]);
  assert.deepEqual(plain(undone.state), plain(onSite(applied.state, 'revert', { dayId: 'qui' }).state));
  assert.equal(undone.state.checkDates['qui:cafe:0'], '2026-12-17');

  const removed = await writeTwice(saved.state, { kind: 'templateDelete', id: 't1' });
  assert.deepEqual(plain(removed.state), plain(onSite(saved.state, 'remove', input).state));
  assert.equal((await write(start, [{ kind: 'templateApply', id: 'sumiu', day: 'qui' }])).result.skipped, 1);
});

test('explica metas impossíveis e avaliação sem peso', () => {
  assert.throws(() => goal('2.400'), /ponto de milhar/);
  assert.throws(() => goal('800', '2,2', '30'), /já passam das calorias/);
  assert.throws(() => goal('2400', '3'), /Proteína/);
  assert.throws(() => readGoal({ kcal: '2400', protein: '2', fat: '25' }, null, null), /não tem peso/);
  const unknown = sample();
  unknown.mealsByDay.qua[0].items.push(food('Prato secreto', 'xyz', 100));
  assert.throws(() => planAdjustment(read(unknown), 'qua', goal('2400'), []), /Prato secreto/);
});

test('nutriente sem dado fica ausente', () => {
  const { rows } = nutrientsOf(menu(40));
  const row = (field: string) => rows.find((entry) => entry.field === field)!;
  assert.ok(row('fiber').value! > 10);
  assert.ok(row('fiber').known <= row('fiber').total);
  assert.ok(rows.every(({ value, known }) => (value === null) === (known === 0)));
});

test('exclui avaliação e guarda a meta, sem tocar no resto', async () => {
  const { state } = await writeTwice(sample(), { kind: 'assessmentDelete', id: 'a' });
  assert.deepEqual(state.measurements, []);
  assert.deepEqual(withChanges(read(sample()), [{ kind: 'assessmentDelete', id: 'a' }]).measurements, []);
  const meta = await writeTwice({ ...sample(), projection: { getDaily: 2700, targetBf: 11 } }, { kind: 'projection', values: { targetBf: 12 } });
  assert.deepEqual(meta.state.projection, { getDaily: 2700, targetBf: 12 });
});

test('projeção usa a avaliação real e as contas do site', () => {
  const state = { ...sample(), projection: { getDaily: 2700, targetBf: 11 } };
  const result = project(read(state), now)!;
  assert.deepEqual([result.spend, result.spendSource], [2500, 'assessment']);
  const lean = 80 * 0.82;
  assert.ok(Math.abs(result.targetWeight - lean / 0.89) < 1e-9);
  assert.equal(result.weeks, Math.ceil(result.fatToLose / (((2500 - result.planned!) * 7) / 7700)));
  assert.equal(result.curve.at(-1)!.value, result.targetWeight);
  assert.equal(result.progress, null);
  assert.equal(spendOf(read({ ...state, projection: { getDaily: 2300 } })).source, 'typed');
  assert.equal(spendOf(read({ ...state, measurements: [] })).value, null);
  const unknown = project(read({ ...state, measurements: [{ id: 'b', date: '2026-12-11', weight: 80, bf: 18 }] }), now)!;
  assert.deepEqual([unknown.weeks, unknown.dailyDeficit], [null, null]);
  assert.match(missingReason(unknown)!, /gasto diário/);
  assert.throws(() => readSpend('2700'), /2701/);
  assert.equal(project(read({ ...state, measurements: [{ id: 'm-init', date: '2026-12-20', weight: 81, bf: 19 }] }), now), null);
  const partial = sample();
  delete partial.mealsByDay.dom;
  assert.deepEqual([project(read(partial), now)!.planned, project(read(partial), now)!.weeks], [null, null]);
  assert.throws(() => readSpend('2.700'));
});

test('a meta não completa a avaliação mais recente com uma antiga', () => {
  const old = { id: 'a', date: '2026-06-01', weight: 95, bf: 28 };
  const snapshot = read({ ...sample(), measurements: [old, { id: 'b', date: '2026-12-20', weight: 80, energy: { status: 'calculated', get: 2500 } }] });
  assert.equal(project(snapshot, now), null);
  assert.match(missingBasis(snapshot), /20\/12\/2026, não tem gordura/);
  assert.equal(project(read({ ...sample(), measurements: [old, { id: 'b', date: '2026-12-20', weight: 80, bf: 18 }] }), now)!.basis.weight, 80);
});

test('avisa dieta abaixo do basal ou perda rápida demais, só com dados presentes', () => {
  const state = sample();
  const base = read({ ...state, projection: { getDaily: 2700, targetBf: 11 } });
  const planned = project(base, now)!.planned!;
  const using = (changes: object) => ({ ...base, measurements: [{ ...base.measurements[0], tmb: null, get: null, weight: 80, ...changes }] });
  assert.match(lowDietWarning(using({ tmb: planned + 1 }))!, /metabolismo basal/);
  assert.equal(lowDietWarning(using({ tmb: planned })), null);
  // 1% de 80 kg por semana equivale a um déficit de 880 kcal por dia.
  assert.equal(lowDietWarning(using({ get: planned + 879 })), null);
  assert.match(lowDietWarning(using({ get: planned + 881 }))!, /1% do seu peso/);
  assert.equal(lowDietWarning(using({ get: planned + 2000, weight: null })), null);
  assert.equal(lowDietWarning(using({})), null);
  const partial = { ...using({ tmb: planned + 1 }), mealsByDay: { ...base.mealsByDay, dom: [] } };
  assert.equal(lowDietWarning(partial), null);
});

test('as metas de 10 a 12% não valem para mulheres, e o aviso de dieta baixa continua', () => {
  const base = read(sample());
  const using = (sex: 'male' | 'female' | null, changes = {}) => ({ ...base, measurements: [{ ...base.measurements[0], body: { height: 165, age: 30, sex }, ...changes }] });
  assert.ok(project(using('male'), now));
  assert.ok(project(using(null), now));
  assert.equal(project(using('female'), now), null);
  assert.match(missingBasis(using('female')), /baixas demais para mulheres/);
  assert.match(lowDietWarning(using('female', { tmb: 9000 }))!, /metabolismo basal/);
  assert.match(lowDietWarning(using('male', { tmb: 9000, bodyFat: null }))!, /metabolismo basal/);
});

test('pontuação só aparece com o dia inteiro registrado', () => {
  const snapshot = read({ ...sample(), checks: {}, checkDates: {} });
  assert.equal(nutritionScore(snapshot, now).status, 'no_data');
  const eaten = createMarks(snapshot, 'cafe', [0, 3], true, now);
  const partial = withChanges(snapshot, eaten);
  assert.deepEqual([nutritionScore(partial, now).status, nutritionScore(partial, now).logged], ['incomplete', 2]);
  const rest = partial.mealsByDay.qua!.flatMap((meal) => createMarks(partial, meal.id, meal.items.map((_, index) => index).filter((index) => !partial.loggedOn![`qua:${meal.id}:${index}`]), false, now));
  const score = nutritionScore(withChanges(partial, rest), now);
  assert.deepEqual([score.status, score.score, score.beansObserved], ['scored', 10, false]);
});

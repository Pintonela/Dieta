import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { buildWriteScript } from '../src/data/cloud-write.ts';
import { ACTIVITIES, createAssessment, FOCUS, METHODS, methodFields, parseDate } from '../src/domain/assessment.ts';
import { createMarks, queueChanges, withChanges, type Change } from '../src/domain/marks.ts';
import { DAYS, parseCloudState } from '../src/domain/orbe-state.ts';
import { createQuantityEdit, unitOf } from '../src/domain/quantity.ts';
import { SWAPS } from '../src/domain/swap-table.ts';
import { applySwap, createSwap, swapOptionsOf } from '../src/domain/swaps.ts';

const file = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = file('../../dieta_evolu_o_recomposi_o_corporal.html');
const now = new Date(2026, 11, 23, 12);
const food = (name: string, key: string, grams: number) => ({ name, key, qty: `${grams} g`, grams, kcal: grams, p: 1, c: 2, f: 1, cl: 1, g: 3, nutritionProfile: { iron: 1 } });
const sample = (): any => ({
  mealsByDay: {
    qua: [{ id: 'cafe', title: 'Café', items: [food('Aveia', 'aveia', 45), food('Ovo', 'ovo', 120)] }],
    qui: [{ id: 'cafe', title: 'Café', items: [food('Ovo', 'ovo', 60), food('Aveia', 'aveia', 90), { name: 'Sem chave' }] }],
  },
  checks: {}, checkDates: {}, macroDietBaseByDay: { qua: [1], qui: [1] }, measurements: [{ id: 'antiga', date: '2026-10-01', weight: 82 }],
});
const read = (state: unknown) => parseCloudState(JSON.stringify({ state }), now);
const target = { day: 'qua' as const, mealId: 'cafe', index: 0 };
const bread = swapOptionsOf(read(sample()).mealsByDay.qua![0].items[0])[0];

async function write(state: any, changes: Change[]) {
  let puts = 0;
  const cloud = async (_: string, options: any) => {
    if (options.method === 'PUT') { puts++; state = JSON.parse(options.body).state; }
    return new Response(JSON.stringify({ state, version: 1 }));
  };
  const result = await new Promise<any>((resolve) => {
    new Function('fetch', 'window', buildWriteScript(changes))(cloud, { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } });
  });
  return { result, state, puts };
}

/** Executa a troca com o código do próprio site. */
function swapOnSite(state: any, option: unknown, scope: 'day' | 'all') {
  const pick = (name: string) => html.match(new RegExp(`function ${name}[\\s\\S]*?\\n    \\}`))![0];
  new Function('state', 'option', 'swapScope', 'DAYS_META', `
    const activeSwapCtx = { dayId: 'qua', mealId: 'cafe', itemIdx: 0 };
    const getDayMeals = (day) => state.mealsByDay[day] || [];
    const saveState = () => {}, closeSwapModal = saveState, renderPlano = saveState, renderResumo = saveState, showToast = saveState;
    ${pick('applyFoodSwap')}
    ${pick('restoreOriginalFood')}
    option ? applyFoodSwap(option) : restoreOriginalFood();`)(state, option, scope, DAYS);
  return state;
}

test('as opções de troca e o motor de avaliação são os do site', () => {
  const data = new Function(`${html.match(/const SUBSTITUTIONS_DATA = \[[\s\S]*?\n    \];/)![0]} return SUBSTITUTIONS_DATA;`)();
  assert.deepEqual(SWAPS, data.flatMap((group: any) => group.items.map(({ matchKey, options }: any) => ({ matchKey, options }))));
  assert.equal(file('../src/domain/body-assessment-engine.mjs'), file('../../body-assessment-engine.mjs'));
  const values = (id: string) => [...html.match(new RegExp(`<select id="${id}"[\\s\\S]*?</select>`))![0].matchAll(/value="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(METHODS.map(({ value }) => value), values('mMethod'));
  assert.deepEqual(ACTIVITIES.map(({ value }) => value), values('mActivityLevel'));
  const ids: Record<string, string> = { primary: 'GoalPrimary', secondary: 'GoalSecondary', horizon: 'GoalHorizon', trainingFrequency: 'TrainingFrequency', trainingType: 'TrainingType', mealCount: 'MealCount' };
  for (const { id, options } of FOCUS) assert.deepEqual(options.map(({ value }) => value), values(`assessment${ids[id]}`), id);
});

test('troca e volta ao original exatamente como o site', async () => {
  for (const scope of ['day', 'all'] as const) {
    const swap = createSwap(read(sample()), target, bread, scope === 'all');
    const { state, result } = await write(sample(), [swap]);
    const expected = swapOnSite(sample(), bread, scope);
    assert.deepEqual(state.mealsByDay.qua[0].items, expected.mealsByDay.qua[0].items);
    if (scope === 'all') assert.equal(state.mealsByDay.qui[0].items[1].name, bread.name);
    else assert.deepEqual(state.mealsByDay.qui, sample().mealsByDay.qui);
    assert.deepEqual(state.mealsByDay.qui[0].items[2], { name: 'Sem chave' });
    assert.deepEqual(Object.keys(state.macroDietBaseByDay), scope === 'all' ? [] : ['qui']);
    assert.equal(result.skipped, 0);

    const back = await write(state, [createSwap(read(state), target, null, scope === 'all')]);
    assert.deepEqual(back.state.mealsByDay.qua[0].items, swapOnSite(expected, null, scope).mealsByDay.qua[0].items);
    assert.equal(read(back.state).mealsByDay.qua![0].items[0].name, 'Aveia');
  }
});

test('a prévia no aparelho mostra o mesmo que a nuvem devolve', async () => {
  const swap = createSwap(read(sample()), target, bread, true);
  const { result } = await write(sample(), [swap]);
  assert.deepEqual(applySwap(read(sample()).mealsByDay, swap), JSON.parse(JSON.stringify(parseCloudState(result.body, now).mealsByDay)));
});

test('repetir o envio não troca duas vezes e respeita a mudança feita no site', async () => {
  const swap = createSwap(read(sample()), target, bread, false);
  const once = await write(sample(), [swap]);
  const twice = await write(once.state, [swap]);
  assert.deepEqual([twice.puts, twice.result.skipped], [0, 0]);
  const changed = sample();
  changed.mealsByDay.qua[0].items[0].name = 'Granola';
  const refused = await write(changed, [swap]);
  assert.deepEqual([refused.puts, refused.result.skipped], [0, 1]);
});

test('quantidade, troca, nova quantidade e marcação sobem na ordem em que foram feitas', async () => {
  let pending: Change[] = [];
  const view = () => withChanges(read(sample()), pending);
  pending = queueChanges(pending, [createQuantityEdit(view(), target, '60')!]);
  pending = queueChanges(pending, [createSwap(view(), target, bread, false)]);
  pending = queueChanges(pending, [createQuantityEdit(view(), target, '90')!]);
  pending = queueChanges(pending, createMarks(view(), 'cafe', [0], true, now));
  assert.equal(pending.length, 4);
  const { state, result } = await write(sample(), pending);
  const item = state.mealsByDay.qua[0].items[0];
  assert.deepEqual([item.name, item.grams, item._original.grams, state.checks['qua:cafe:0'], result.skipped], [bread.name, 90, 60, true, 0]);
  assert.ok(Math.abs(item.kcal - bread.kcal * 1.5) < 1e-9);
  assert.equal(view().mealsByDay.qua![0].items[0].grams, 90);
});

test('alimento trocado é medido em gramas', () => {
  const cheese = applySwap(read(sample()).mealsByDay, createSwap(read(sample()), { ...target, index: 1 }, SWAPS.find(({ matchKey }) => matchKey === 'ovo')!.options[0], false)).qua![0].items[1];
  assert.equal(unitOf(cheese), undefined);
  assert.equal(unitOf(cheese.original!)?.label, 'ovo');
});

const form = { date: '22/12/2026', method: 'navy', sex: 'male', weight: '81,5', height: '175', age: '30', abdomen: '90', neck: '39', activityLevel: 'moderate', primary: 'hipertrofia' };

test('a avaliação grava o mesmo registro que o formulário do site', async () => {
  const added = createAssessment(form, now);
  const body = html.match(/const record = (\{\n {10}id: `m-[\s\S]*?\n {8}\});/)![1];
  const engine = await import('../../body-assessment-engine.mjs' as string);
  const data = { ...form, date: '2026-12-22', weight: '81.5' };
  const result = engine.calculateBodyAssessment(data);
  const field: Record<string, string> = { assessmentGoalPrimary: 'hipertrofia' };
  const expected = new Function('data', 'result', 'energy', 'metrics', 'today', 'document', 'Date', `return ${body}`)(
    data, result, engine.calculateEnergyExpenditure(data), result.metrics, '', { getElementById: (id: string) => ({ value: field[id] ?? '' }) }, { now: () => now.getTime() });
  assert.deepEqual(added.record, expected);

  const { state } = await write(sample(), [added]);
  assert.equal(state.measurements.length, 2);
  assert.equal((await write(state, [added])).puts, 0);
  assert.deepEqual(withChanges(read(sample()), [added]).measurements, read(state).measurements);
  assert.equal(withChanges(read(state), [added]).measurements.length, 2);
});

test('a avaliação não inventa dados e recusa valores impossíveis', () => {
  const only = createAssessment({ date: '23/12/2026', method: 'navy', weight: '80' }, now).record;
  assert.deepEqual([only.weight, only.bf, only.waist, only.age], [80, null, null, null]);
  assert.throws(() => createAssessment({ date: '23/12/2026', method: 'navy', age: '30' }, now), /ao menos uma medida/);
  assert.throws(() => createAssessment({ ...form, weight: '815' }, now), /Peso/);
  assert.throws(() => createAssessment({ ...form, weight: '1.500' }, now), /Peso/);
  assert.throws(() => parseDate('31/02/2026', now), /data/);
  assert.throws(() => parseDate('24/12/2026', now), /futura/);
  assert.equal(parseDate('1/2/2026', now), '2026-02-01');
  assert.deepEqual(methodFields('jp3', 'female').map(({ id }) => id), ['triceps', 'suprailiac', 'thigh']);
});

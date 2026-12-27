import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { calculateNutritionScore } from '../../scoring.mjs';
import { buildWriteScript } from '../src/data/cloud-write.ts';
import { planCarbWeek } from '../src/domain/carb-week.ts';
import { planAdjustment, readGoal } from '../src/domain/diet.ts';
import { totalsOf, verifiedMeals } from '../src/domain/engine.ts';
import { freeRanges, freeRangeText, createFreeMeal, createFreeMealUndo, foodsToRestore, FREE_ITEM, hasUnknownFood, hasUnknownMacros, isFreeMeal, isUnknownFood, readFreeKcal } from '../src/domain/free-meal.ts';
import { createMarks, queueChanges, withChanges, type Change } from '../src/domain/marks.ts';
import { DAYS, parseCloudState, plannedForDay, type DayId } from '../src/domain/orbe-state.ts';
import { project } from '../src/domain/projection.ts';
import { canEditQuantity } from '../src/domain/quantity.ts';
import { nutritionScore } from '../src/domain/score.ts';
import { canSwap, swapOptionsOf } from '../src/domain/swaps.ts';
import { summarizeWeek } from '../src/domain/week-summary.ts';

const html = readFileSync(new URL('../../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const now = new Date(2026, 11, 23, 12);
const handler = (button: string) => html.match(new RegExp(`${button}\\.addEventListener\\('click', \\(\\) => \\{([\\s\\S]*?)\\n      \\}\\);`))![1];
/** Botões "Reverter para a última dieta" e "Usar modelo" do próprio site. */
const site = new Function('DAYS_META', 'state', 'action', 'dayId', `
  let macroAdjustmentPreview = null, toast = '';
  const nothing = () => ({}), renderPlanning = nothing, renderPlano = nothing, renderResumo = nothing, calcDayMacros = nothing, fmt = String;
  const getDayMeals = (day) => state.mealsByDay[day], getDayMeta = (day) => DAYS_META.find((entry) => entry.id === day);
  const saveState = () => true, showToast = (text) => { toast = text; };
  const document = { getElementById: (id) => ({ value: id === 'savedDietTemplateSelect' ? 't' : dayId }) };
  ({ revert: () => {${handler('revertButton')}}, template: () => {${handler('applyTemplateButton')}} })[action]();
  return { state, toast };`) as any;
const onSite = (state: any, action: string, day = 'qua') => site(DAYS, structuredClone(state), action, day);

const food = (name: string, key: string, grams: number) => ({ name, key, grams, qty: `${grams} g` });
const menu = (): any[] => verifiedMeals([
  { id: 'cafe', title: 'Café da Manhã', time: '07:30', items: [food('Aveia', 'aveia', 50), food('Ovo', 'ovo', 120)] },
  { id: 'almoco', title: 'Almoço', time: '12:30', items: [food('Peito de Frango Grelhado', 'frango', 130), food('Arroz', 'arroz', 100)] },
  { id: 'jantar', title: 'Jantar', time: '19:30', items: [food('Peito de Frango Grelhado', 'frango', 95), food('Mamão', 'mamao', 150)] },
] as any);
const sample = (): any => ({
  mealsByDay: Object.fromEntries(DAYS.map(({ id }) => [id, menu()])),
  checks: { 'qua:cafe:0': true, 'qua:jantar:0': true, 'qua:jantar:1': false, 'qui:jantar:0': true },
  checkDates: { 'qua:cafe:0': '2026-12-23', 'qua:jantar:0': '2026-12-16', 'qua:jantar:1': '2026-12-16', 'qui:jantar:0': '2026-12-17' },
  macroSettingsByDay: { qua: { kcal: 2000 } }, macroTargetsByDay: {}, priorityFoodsByDay: { qua: ['cafe:0', 'jantar:1'] }, macroDietUndoByDay: {}, macroDietBaseByDay: { qua: menu() }, savedDietTemplates: [],
  planningDay: 'seg', selectedDay: 'seg', photos: [{ id: 'f1', data: 'x' }],
  measurements: [{ id: 'a', date: '2026-12-10', weight: 80, bf: 18, energy: { status: 'calculated', tmb: 1000, get: 2500 } }],
});
const read = (state: unknown) => parseCloudState(JSON.stringify({ state }), now);
const free = (state: unknown, mealId = 'jantar', day: DayId = 'qua') => createFreeMeal(read(state), day, mealId);
const back = (state: unknown, mealId = 'jantar', day: DayId = 'qua') => createFreeMealUndo(read(state), day, mealId);

/** `rival` grava entre a leitura e a primeira gravação do app, que recebe 409. */
async function write(start: any, changes: Change[], rival?: (state: any) => void) {
  let [state, version, puts] = [structuredClone(start), 1, 0];
  const cloud = async (_: string, options: any) => {
    if (options.method === 'PUT') {
      if (rival) { rival(state); version++; rival = undefined; }
      const sent = JSON.parse(options.body);
      if (sent.version !== version) return new Response(JSON.stringify({ state, version }), { status: 409 });
      puts++; version++; state = sent.state; delete state.diary; // O diário é só do app e tem os testes dele.
    }
    return new Response(JSON.stringify({ state, version }));
  };
  const result = await new Promise<any>((resolve) => {
    new Function('fetch', 'window', buildWriteScript(JSON.parse(JSON.stringify(changes))))(cloud, { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } });
  });
  assert.equal(result.type, 'saved');
  return { state, puts, skipped: result.skipped, snapshot: parseCloudState(result.body, now) };
}
async function writeTwice(start: any, change: Change) {
  const first = await write(start, [change]);
  assert.deepEqual([first.skipped, first.puts], [0, 1]);
  const second = await write(first.state, [change]);
  assert.deepEqual([second.skipped, second.puts], [0, 0]);
  return first;
}
const dinner = (state: any) => state.mealsByDay.qua[2];

test('usa os campos do refeed do site e só muda a refeição escolhida', async () => {
  const refeed = html.match(/base\[2\]\.items\.push\(\{([\s\S]*?)\}\);/)![1];
  assert.deepEqual(Object.keys(new Function(`return {${refeed}}`)()).sort(), Object.keys(FREE_ITEM).sort());
  assert.match(refeed, new RegExp(`key: '${FREE_ITEM.key}',\\s+qty: '${FREE_ITEM.qty}',\\s+grams: ${FREE_ITEM.grams},`));

  const start = sample();
  const { state, snapshot } = await writeTwice(start, free(start));
  assert.deepEqual(dinner(state), { ...dinner(start), items: [FREE_ITEM] });
  const { mealsByDay, checks, checkDates, priorityFoodsByDay, macroDietUndoByDay, macroDietBaseByDay, ...rest } = state;
  assert.deepEqual([mealsByDay.qua.slice(0, 2), mealsByDay.qui], [start.mealsByDay.qua.slice(0, 2), start.mealsByDay.qui]);
  assert.deepEqual([checks, checkDates], [{ 'qua:cafe:0': true, 'qui:jantar:0': true }, { 'qua:cafe:0': '2026-12-23', 'qui:jantar:0': '2026-12-17' }]);
  assert.deepEqual([priorityFoodsByDay, macroDietBaseByDay], [{ qua: ['cafe:0'] }, {}]);
  for (const [key, value] of Object.entries(rest)) assert.deepEqual(value, start[key]);
  // A prévia no aparelho mostra o mesmo que a nuvem devolve.
  const local = withChanges(read(start), [free(start)]);
  assert.deepEqual([local.mealsByDay, local.consumedOn, local.loggedOn], [snapshot.mealsByDay, snapshot.consumedOn, snapshot.loggedOn]);
  assert.deepEqual(foodsToRestore(snapshot, 'qua', 'jantar'), ['Peito de Frango Grelhado', 'Mamão']);
  assert.deepEqual(foodsToRestore(read(state), 'qua', 'jantar'), ['Peito de Frango Grelhado', 'Mamão']);
});

test('a versão guardada é a do site, e o botão Reverter do site desfaz', async () => {
  const start = sample();
  const { state } = await write(start, [free(start)]);
  const byTemplate = onSite({ ...start, savedDietTemplates: [{ id: 't', name: 'T', meals: state.mealsByDay.qua }] }, 'template').state;
  const { planningDay, selectedDay, ...slot } = byTemplate.macroDietUndoByDay.qua;
  assert.deepEqual(state.macroDietUndoByDay.qua, slot);
  const reverted = onSite(state, 'revert');
  assert.match(reverted.toast, /restaurada/);
  assert.deepEqual(reverted.state, start);
});

test('desfazer devolve alimentos, marcações, prioridades e base; repetir não muda nada', async () => {
  const start = sample();
  const { state } = await write(start, [free(start)]);
  assert.deepEqual((await writeTwice(state, back(state))).state, start);
});

test('desfazer preserva o que mudou depois nas outras refeições', async () => {
  const start = sample();
  const first = await write(start, [free(start)]);
  const later = structuredClone(first.state);
  later.mealsByDay.qua[0].items[0].grams = 60;
  const marked = await write(later, [...createMarks(read(later), 'jantar', [0], true, now), ...createMarks(read(later), 'cafe', [1], true, now)]);
  assert.equal(marked.state.checks['qua:jantar:0'], true);
  const { state } = await writeTwice(marked.state, back(marked.state));
  assert.deepEqual([dinner(state), state.mealsByDay.qua[0].items[0].grams], [dinner(start), 60]);
  assert.deepEqual([state.checkDates['qua:jantar:0'], state.checkDates['qua:cafe:1']], ['2026-12-16', '2026-12-23']);
  // A base antiga desfaria a mudança do café; a versão anterior continua guardada.
  assert.deepEqual([state.macroDietBaseByDay.qua, Boolean(state.macroDietUndoByDay.qua)], [undefined, true]);
});

test('duas refeições livres no mesmo dia voltam em qualquer ordem', async () => {
  const start = sample();
  const one = (await write(start, [free(start)])).state;
  const two = (await writeTwice(one, free(one, 'cafe'))).state;
  assert.deepEqual(onSite(two, 'revert').state, { ...start, priorityFoodsByDay: { qua: ['cafe:0', 'jantar:1'] } });
  for (const order of [['jantar', 'cafe'], ['cafe', 'jantar']]) {
    let state = two;
    for (const id of order) state = (await writeTwice(state, back(state, id))).state;
    assert.deepEqual({ ...state, priorityFoodsByDay: { qua: state.priorityFoodsByDay.qua.sort() } }, start);
  }
});

test('conflito: recusa outra dieta, refaz sobre a gravação de outro aparelho', async () => {
  const start = sample();
  const change = free(start);
  const other = sample();
  dinner(other).items[0].grams = 10;
  const refused = await write(other, [change]);
  assert.deepEqual([refused.skipped, refused.puts, refused.state], [1, 0, other]);

  const raced = await write(start, [change], (state) => { state.checks['qua:almoco:0'] = true; state.checkDates['qua:almoco:0'] = '2026-12-23'; });
  assert.deepEqual([raced.skipped, raced.puts, isFreeMeal(dinner(raced.state)), raced.state.checks['qua:almoco:0']], [0, 1, true, true]);
  const lost = await write(start, [change], (state) => { dinner(state).items.pop(); });
  assert.deepEqual([lost.skipped, lost.puts, dinner(lost.state).items.length], [1, 0, 1]);

  // Um ajuste feito depois no site ocupa a versão guardada: nada é inventado.
  const gone = structuredClone(raced.state);
  gone.macroDietUndoByDay.qua = { meals: structuredClone(gone.mealsByDay.qua) };
  assert.equal(foodsToRestore(read(gone), 'qua', 'jantar'), undefined);
  assert.throws(() => back(gone), /não estão mais guardados/);
  assert.equal((await write(gone, [{ kind: 'freeMealUndo', day: 'qua', mealId: 'jantar' }])).skipped, 1);
});

test('marcação antiga na fila não passa para a refeição livre', async () => {
  const start = sample();
  const queue = queueChanges(queueChanges([], [free(start)]), createMarks(withChanges(read(start), [free(start)]), 'jantar', [0], true, now));
  assert.equal((await write(start, queue)).state.checks['qua:jantar:0'], true);
  const { state } = await write(start, [free(start)]);
  assert.equal((await write(state, createMarks(read(start), 'jantar', [0, 1], true, now))).skipped, 2);
});

test('calorias desconhecidas não viram zero nas contas', async () => {
  const start = sample();
  // Dias normais, acima do mínimo de calorias, para a distribuição da semana valer.
  for (const [day, meals] of Object.entries<any[]>(start.mealsByDay)) if (day !== 'qua') meals[0].items.push(...verifiedMeals([{ id: 'x', items: [{ name: 'Peito de Frango Grelhado', key: 'frango', grams: 500, qty: '500 g' }, { name: 'Azeite', key: 'azeite', grams: 60, qty: '60 g' }] }] as any)[0].items);
  const { state } = await write(start, [free(start)]);
  const snapshot = read(state);
  const [item] = snapshot.mealsByDay.qua![2].items;
  assert.deepEqual([isUnknownFood(item), canEditQuantity(item), canSwap(item), swapOptionsOf(item).length], [true, false, false, 0]);
  assert.equal(isUnknownFood({ key: 'refeed', kcal: 1500 }), false);
  assert.ok(Math.abs(plannedForDay(snapshot, 'qua').kcal - totalsOf(state.mealsByDay.qua.slice(0, 2)).kcal) < 1e-6);
  // Abrir no site recalcula as tabelas: a refeição continua livre e sem calorias inventadas.
  const [reopened] = verifiedMeals(state.mealsByDay.qua).slice(2);
  assert.deepEqual([isFreeMeal(reopened), hasUnknownFood([reopened]), reopened.items[0].kcal], [true, true, null]);

  assert.throws(() => planAdjustment(snapshot, 'qua', readGoal({ kcal: '2000', protein: '1,6', fat: '25' }, 80, null), []), /refeição livre/);
  const week = planCarbWeek({ ...snapshot, measurements: snapshot.measurements.map((entry) => ({ ...entry, tmb: null })) }, { seg: 'heavy', ter: 'rest', qua: 'light', qui: 'rest', sex: 'heavy', sab: 'light', dom: 'rest' });
  assert.ok(week.days.length >= 2 && week.days.every(({ day }) => day !== 'qua'));
  assert.notEqual(project(read(start), now)!.planned, null);
  assert.equal(project(snapshot, now)!.planned, null);
});

test('refeição livre com calorias conta no dia, e mudar o valor não perde os alimentos de antes', async () => {
  assert.deepEqual([readFreeKcal(' '), readFreeKcal('900')], [null, 900]);
  for (const wrong of ['0', '20', 'mil', '9999', '1.200']) assert.throws(() => readFreeKcal(wrong), /entre 50 e 5000/);
  const start = sample();
  const first = await write(start, [createFreeMeal(read(start), 'qua', 'jantar', 900)]);
  const snapshot = read(first.state);
  const others = totalsOf(first.state.mealsByDay.qua.slice(0, 2)).kcal;
  assert.ok(Math.abs(plannedForDay(snapshot, 'qua').kcal - others - 900) < 1e-6);
  assert.deepEqual([isFreeMeal(snapshot.mealsByDay.qua![2]), hasUnknownFood(snapshot.mealsByDay.qua), hasUnknownMacros(snapshot.mealsByDay.qua)], [true, false, true]);
  assert.throws(() => planAdjustment(snapshot, 'qua', readGoal({ kcal: '2000', protein: '1,6', fat: '25' }, 80, null), []), /refeição livre/);
  first.state.mealsByDay.qua.forEach((meal: any) => meal.items.forEach((_: unknown, index: number) => {
    first.state.checks[`qua:${meal.id}:${index}`] = true;
    first.state.checkDates[`qua:${meal.id}:${index}`] = '2026-12-23';
  }));
  const { diet } = summarizeWeek(read(first.state), null, now);
  assert.deepEqual([diet.full, diet.open, diet.average!.protein], [1, 0, null], 'proteína desconhecida não entra na média como zero');
  assert.throws(() => createFreeMeal(snapshot, 'qua', 'jantar', 900), /já é livre/);
  const change = createFreeMeal(snapshot, 'qua', 'jantar', 1200);
  assert.ok(Math.abs(plannedForDay(withChanges(snapshot, [change]), 'qua').kcal - others - 1200) < 1e-6);
  const second = await write(first.state, [change]);
  assert.equal(second.state.mealsByDay.qua[2].items[0].kcal, 1200);
  assert.deepEqual((await write(second.state, [back(second.state)])).state.mealsByDay.qua[2].items.map((item: any) => item.name), start.mealsByDay.qua[2].items.map((item: any) => item.name));
});

test('nota e resumo da semana tratam o dia como o site', async () => {
  const start = sample();
  const { state } = await write(start, [free(start)]);
  assert.equal(calculateNutritionScore({ items: [FREE_ITEM], isComplete: true }).status, 'unavailable');
  const register = (day: DayId, date: string, eaten: boolean) => state.mealsByDay[day].forEach((meal: any) => meal.items.forEach((_: unknown, index: number) => {
    state.checks[`${day}:${meal.id}:${index}`] = eaten || meal.id !== 'jantar';
    state.checkDates[`${day}:${meal.id}:${index}`] = date;
  }));
  register('qua', '2026-12-23', true);
  assert.deepEqual([nutritionScore(read(state), now).status, nutritionScore(read(state), now).unknownCount], ['unavailable', 1]);
  let week = summarizeWeek(read(state), null, now);
  assert.deepEqual([week.diet.full, week.diet.open, week.diet.average], [0, 1, null]);
  assert.match(week.highlights[0], /1 dia registrado tem comida sem as calorias/);
  register('ter', '2026-12-22', true);
  register('seg', '2026-12-21', true);
  week = summarizeWeek(read(state), null, now);
  assert.deepEqual([week.diet.full, week.diet.open, week.highlights.length], [2, 1, 1]);
  assert.ok(Math.abs(week.diet.average!.eaten - totalsOf(menu()).kcal) < 1e-6);
  register('qua', '2026-12-23', false);
  assert.equal(nutritionScore(read(state), now).status, 'scored');
});

test('a indicação de calorias depende do sexo da avaliação; sem ele, mostra as duas', () => {
  assert.equal(freeRangeText(freeRanges('female')), 'Indicação: 500 a 1.000 kcal para mulheres.');
  assert.equal(freeRangeText(freeRanges('male')), 'Indicação: 1.000 a 1.500 kcal para homens.');
  assert.equal(freeRangeText(freeRanges(null)), 'Indicação: 500 a 1.000 kcal para mulheres, e 1.000 a 1.500 kcal para homens.');
});

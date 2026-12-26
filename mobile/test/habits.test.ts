import assert from 'node:assert/strict';
import test from 'node:test';

import { buildWriteScript } from '../src/data/cloud-write.ts';
import { qualityRows } from '../src/domain/food-groups.ts';
import { createFoodRemove } from '../src/domain/food-remove.ts';
import { dayTotal, parseHabits, readIntake, recordedHabits, shiftSplit, splitLimits, splitOf, startingKcal, type Habits } from '../src/domain/habits.ts';
import { withChanges } from '../src/domain/marks.ts';
import { dietSources } from '../src/domain/nutri-brain.ts';
import { createDraft, draftChanges, keptFoods, prepareDraft, type NutriAnswers } from '../src/domain/nutri-draft.ts';
import { shoppingList } from '../src/domain/shopping.ts';
import { DAYS, parseCloudState } from '../src/domain/orbe-state.ts';
import { isRedMeat, redDays, redMeatOf } from '../src/domain/red-meat.ts';

const now = new Date(2026, 11, 23, 12);
const food = (name: string, grams = 100, kcal = 100) => ({ name, key: '', grams, qty: `${grams} g`, kcal, p: 1, c: 1, g: 1 });
const state = (extra = {}): any => ({ mealsByDay: { seg: [], ter: [] }, checks: {}, checkDates: {}, measurements: [{ id: 'm-1', date: '2026-12-10', weight: 80, energy: { status: 'calculated', tmb: 1700, get: 2600 } }], ...extra });
const read = (raw: unknown) => parseCloudState(JSON.stringify({ state: raw }), now);
const habits = (extra: Partial<Habits> = {}): Habits => ({ date: '2026-12-23', kcal: null, source: null, foods: [], adherence: null, barriers: [], ...extra });
const answers = (extra: Partial<NutriAnswers> = {}): NutriAnswers => ({ goal: 'emagrecimento', mealCount: 4, preferences: '', restrictions: '', health: ['none'], removed: [], ...extra });
const week = DAYS.map(({ id }) => id);

test('a meta parte do que a pessoa já faz, sem sair da faixa do objetivo', () => {
  const cut = ['emagrecimento'];
  assert.deepEqual(startingKcal(2000, cut), { kcal: 1700, full: 1700 });
  assert.equal(startingKcal(2000, cut, { kcal: 2500, adherence: 'high' })!.kcal, 1700);
  assert.equal(startingKcal(2000, cut, { kcal: 2500, adherence: 'low' })!.kcal, 1780);
  assert.equal(startingKcal(2000, cut, { kcal: 2500, adherence: 'some' })!.kcal, 1740);
  // Quem diz comer pouco não recebe um corte maior.
  assert.equal(startingKcal(2000, cut, { kcal: 1100, adherence: 'low' })!.kcal, 1700);
  assert.equal(startingKcal(2000, ['hipertrofia'], { kcal: 1500, adherence: 'low' })!.kcal, 2020);
  assert.equal(startingKcal(2000, ['manutenção'], { kcal: 2600, adherence: 'low' })!.kcal, 2000);
});

test('consumo escrito, dia comum e anamnese guardada', () => {
  assert.equal(readIntake(' '), null);
  assert.equal(readIntake('2100'), 2100);
  for (const text of ['2.100', '90', 'dois mil']) assert.throws(() => readIntake(text), /entre 500 e 8000/);
  assert.equal(dayTotal([]), null);
  assert.throws(() => dayTotal([{ name: 'Pão', key: '', qty: '1', kcal: 150 }]), /soma só 150 kcal/);
  assert.equal(parseHabits({ kcal: 2000 }), undefined);
  assert.deepEqual(parseHabits({ date: '2026-12-23', kcal: 0, source: 'typed', adherence: 'x', barriers: ['fome', 'y'] }), habits({ barriers: ['fome'] }));
});

test('o diário responde só com três dias completos ou mais', () => {
  const day = (kcal: number) => ({ total: { kcal, p: 1, c: 1, g: 1, n: 1, of: 1 } });
  const meals = Object.fromEntries(week.map((id) => [id, [{ id: 'almoco', title: 'Almoço', items: [food('Arroz', 100, 2000)] }]]));
  assert.equal(recordedHabits(read(state({ mealsByDay: meals, diary: { '2026-12-22': day(2000), '2026-12-21': day(2100) } })), now), null);
  const found = recordedHabits(read(state({ mealsByDay: meals, diary: { '2026-12-22': day(2000), '2026-12-21': day(2100), '2026-12-20': day(3000) } })), now)!;
  assert.deepEqual([found.kcal, found.days, found.followed, found.adherence], [2367, 3, 2, 'some']);
});

test('as porcentagens somam 100 e respeitam os limites', () => {
  const limits = splitLimits(2200, 80);
  let split = { protein: 22, carbs: 53, fat: 25 };
  for (const [id, step] of [['protein', 1], ['fat', -1], ['carbs', 1], ['carbs', -1]] as const) {
    split = shiftSplit(split, id, step, limits)!;
    assert.equal(split.protein + split.carbs + split.fat, 100);
  }
  assert.equal(shiftSplit({ protein: limits.protein[1], carbs: 40, fat: 60 - limits.protein[1] }, 'protein', 1, limits), null);
  const draft = createDraft(read(state()), ['seg'], answers({ split: { protein: 25, carbs: 50, fat: 25 } }));
  const got = splitOf(draft.total);
  assert.ok(Math.abs(got.protein - 25) <= 1 && Math.abs(got.fat - 25) <= 1, JSON.stringify(got));
  // Pedido que não cabe nos limites de porção chega perto, sem recusar.
  assert.ok(createDraft(read(state()), ['seg'], answers({ goal: 'hipertrofia', split: { protein: 30, carbs: 45, fat: 25 } })).total.protein > 130);
});

test('toda dieta tem frutas, vegetais, azeite e oleaginosas, e a carne vermelha da semana fica entre 300 e 500 g', () => {
  for (const goal of ['emagrecimento', 'hipertrofia', 'manutenção']) for (const mealCount of [3, 4, 5]) {
    const snapshot = read(state());
    const draft = createDraft(snapshot, week, answers({ goal, mealCount }));
    assert.deepEqual(qualityRows(draft.meals.flatMap(({ items }) => items)).filter(({ ok }) => !ok), [], `${goal} ${mealCount}`);
    assert.ok(draft.redTotal >= 300 && draft.redTotal <= 500, String(draft.redTotal));
    const applied = withChanges(snapshot, draftChanges(draft, snapshot));
    assert.equal(redMeatOf(applied), draft.redTotal);
  }
  assert.deepEqual(redDays(week, 0, 115), ['qua', 'sex', 'dom']);
  assert.deepEqual(redDays(week, 450, 115), []);
  const without = createDraft(read(state()), week, answers({ restrictions: 'carne vermelha' }));
  assert.deepEqual([without.red, without.redTotal], [[], 0]);
  for (const name of ['Pernil suíno', 'Cordeiro assado', 'Cabrito', 'Carne moída', 'Bife acebolado']) assert.ok(isRedMeat({ name }), name);
  for (const name of ['Bife de frango', 'Peito de frango', 'Tilápia', 'Hambúrguer vegetal']) assert.ok(!isRedMeat({ name }), name);
});

test('o que a pessoa já come entra primeiro, e a anamnese vai junto com a dieta', () => {
  const snapshot = read(state());
  const own = habits({ kcal: 2700, source: 'day', adherence: 'low', foods: [{ name: 'Macarrão', key: 'macarrao', qty: '200 g', kcal: 316 }] });
  const draft = createDraft(snapshot, ['seg'], answers({ habits: own }));
  assert.ok(draft.meals.some(({ items }) => items.some(({ key }) => key === 'macarrao')));
  assert.ok(draft.startKcal > draft.fullKcal);
  const changes = draftChanges(draft, snapshot);
  assert.deepEqual(changes[0].habits, own);
});

test('sem PubMed, a dieta ainda cita a base conferida e o Dudu Haluch', () => {
  const { studies, documents } = dietSources('dieta frutas', ['alimentacao', 'emagrecimento', 'proteina'], { evidence: [], notes: [], library: null, failed: [] });
  assert.equal(studies.length, 3);
  assert.ok(documents.some(({ name }) => /Dudu Haluch/.test(name)));
});

test('tirar um alimento desce as marcações, grava uma vez e pode voltar', async () => {
  let cloud = state({ mealsByDay: { seg: [{ id: 'cafe', title: 'Café', items: [food('Pão'), food('Ovo'), food('Mamão')] }] },
    checks: { 'seg:cafe:0': true, 'seg:cafe:2': true }, checkDates: { 'seg:cafe:0': '2026-12-21', 'seg:cafe:2': '2026-12-21' }, priorityFoodsByDay: { seg: ['cafe:1', 'cafe:2'] } });
  const before = structuredClone(cloud);
  const snapshot = read(cloud);
  const change = createFoodRemove(snapshot, 'seg', 'cafe', 1);
  const local = withChanges(snapshot, [change]);
  assert.deepEqual(local.mealsByDay.seg!.flatMap(({ items }) => items.map(({ name }) => name)), ['Pão', 'Mamão']);
  assert.deepEqual(Object.keys(local.consumedOn).sort(), ['seg:cafe:0', 'seg:cafe:1']);
  const run = (list: unknown[]) => new Promise<any>((resolve) => {
    const fetch = async (_: string, options: any) => {
      if (options.method === 'PUT') cloud = JSON.parse(options.body).state;
      return new Response(JSON.stringify({ state: cloud, version: 1 }));
    };
    new Function('fetch', 'window', buildWriteScript(list as any))(fetch, { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } });
  });
  assert.equal((await run([change])).skipped, 0);
  assert.equal((await run([change])).skipped, 0);
  assert.deepEqual(cloud.mealsByDay.seg[0].items.map(({ name }: any) => name), ['Pão', 'Mamão']);
  assert.deepEqual([Object.keys(cloud.checks).sort(), cloud.priorityFoodsByDay.seg], [['seg:cafe:0', 'seg:cafe:1'], ['cafe:1']]);
  assert.equal((await run([{ ...change, before: ['Outro', 'Ovo', 'Mamão'] }])).skipped, 1);
  await run([{ kind: 'revert', day: 'seg', before: JSON.stringify([['cafe', [['Pão', 100], ['Mamão', 100]]]]) }]);
  assert.deepEqual([cloud.mealsByDay, cloud.checks], [before.mealsByDay, before.checks]);
  assert.throws(() => createFoodRemove(read(state({ mealsByDay: { seg: [{ id: 'cafe', title: 'Café', items: [food('Pão')] }] } })), 'seg', 'cafe', 0), /único alimento/);
});

test('o print da dieta atual chega à IA por refeição e a dieta nova diz o que continua', () => {
  const foods = [{ name: 'Arroz cozido', key: 'arroz', qty: '200 g', kcal: 260, meal: 'Almoço' }, { name: 'Batata-doce', key: 'batataDoce', qty: '100 g', kcal: 86, meal: 'Jantar' }, { name: 'Lasanha', key: '', qty: '250 g', kcal: 400, meal: 'Jantar' }];
  assert.deepEqual(parseHabits({ date: '2026-12-23', foods })!.foods, foods);
  const snapshot = read(state());
  const prepared = prepareDraft(snapshot, week, answers({ habits: habits({ foods }) }));
  assert.match(prepared.prompt.focus.alimentosQueJaCome as string, /^Almoço: Arroz cozido; Jantar: Batata-doce, Lasanha\./);
  const kept = keptFoods(createDraft(snapshot, week, answers({ habits: habits({ foods }) })));
  assert.ok(kept.length >= 1 && kept.every((name) => !/lasanha/i.test(name)));
});

test('a lista de compras soma a semana que a pessoa vai comer, com os almoços de carne vermelha', () => {
  const snapshot = read(state());
  const draft = createDraft(snapshot, week, answers({}));
  const mealsByDay = Object.fromEntries(draftChanges(draft, snapshot).map(({ day, meals }) => [day, meals])) as typeof snapshot.mealsByDay;
  const eaten = new Map<string, number>();
  for (const { items } of Object.values(mealsByDay).flat()) for (const { name, grams } of items) eaten.set(name, (eaten.get(name) ?? 0) + (grams ?? 0));
  const bought = shoppingList({ mealsByDay }).sections.flatMap(({ items }) => items);
  assert.equal(bought.reduce((sum, { grams }) => sum + (grams ?? 0), 0), [...eaten.values()].reduce((sum, grams) => sum + grams, 0));
  assert.ok(draft.red.length);
  for (const { name } of draft.red) assert.ok(bought.some((item) => name.toLowerCase().includes(item.name.toLowerCase())), name);
});

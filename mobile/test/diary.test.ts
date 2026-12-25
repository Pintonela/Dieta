import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import worker from '../../hevy-worker/src/index.js';
import { buildWriteScript } from '../src/data/cloud-write.ts';
import { foodFrom, intakeOn, readGrams, recentExtras, searchFoods, typedFood } from '../src/domain/diary.ts';
import { createMarks, queueChanges, withChanges, type Change } from '../src/domain/marks.ts';
import { consumedForDate, eatenOn, parseCloudState } from '../src/domain/orbe-state.ts';

const ORIGIN = 'https://dieta-hevy-proxy.example.workers.dev';
/** Quarta-feira. */
const now = new Date(2026, 11, 23, 12);
const food = (name: string, kcal: number, extra = {}) => ({ name, key: '', qty: '100 g', grams: 100, kcal, p: 10, c: 10, g: 1, f: 1, ...extra });
const state = (extra = {}) => ({ mealsByDay: { qua: [{ id: 'cafe', title: 'Café', items: [food('Aveia', 400), food('Ovo', 150)] }], qui: [{ id: 'cafe', title: 'Café', items: [food('Pão', 300)] }] }, checks: {}, checkDates: {}, measurements: [], ...extra });
const read = (value: unknown, at = now) => parseCloudState(JSON.stringify({ state: value }), at);

/** Worker real sobre um banco em memória. */
async function write(row: { state_json: string; version: number }, changes: Change[]) {
  const DB = { prepare: () => ({ bind: (_: string, json: string, version: number) => ({
    first: async () => ({ ...row }),
    run: async () => { if (row.version !== version) return { meta: { changes: 0 } }; row.state_json = json; row.version++; return { meta: { changes: 1 } }; },
  }) }) };
  const env = { ALLOWED_ORIGIN: 'https://pintonela.github.io', ALLOWED_EMAIL: 'dono@example.com', DB };
  const page = (path: string, options: any = {}) => {
    const headers = new Headers(options.headers);
    if (options.method === 'PUT') headers.set('Origin', ORIGIN);
    return worker.fetch(new Request(ORIGIN + path, { method: options.method, body: options.body, headers }), env, { access: { getIdentity: async () => ({ email: 'dono@example.com' }) } } as any);
  };
  const result = await new Promise<any>((resolve) => new Function('fetch', 'window', buildWriteScript(changes))(page, { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } }));
  assert.equal(result.type, 'saved');
  return parseCloudState(result.body, now);
}
const cloud = (value: unknown) => ({ state_json: JSON.stringify(value), version: 1 });

test('a marca da semana seguinte não apaga o que foi comido na anterior', async () => {
  const row = cloud(state({ checks: { 'qua:cafe:0': true, 'qua:cafe:1': false }, checkDates: { 'qua:cafe:0': '2026-12-16', 'qua:cafe:1': '2026-12-16' } }));
  const snapshot = await write(row, createMarks(read(JSON.parse(row.state_json)), 'cafe', [0, 1], true, now));
  assert.deepEqual(snapshot.diary?.['2026-12-16'].total, { kcal: 400, p: 10, c: 10, g: 1, n: 2, of: 2 });
  assert.equal(snapshot.diary?.['2026-12-23'].total?.kcal, 550);
  assert.deepEqual(intakeOn(snapshot, '2026-12-16', now), { kcal: 400, full: true });
});

test('mudar a dieta depois não muda um dia que já passou', async () => {
  const past = { kcal: 550, p: 20, c: 20, g: 2, n: 2, of: 2 };
  const row = cloud(state({ checks: { 'qua:cafe:0': true, 'qua:cafe:1': true }, checkDates: { 'qua:cafe:0': '2026-12-16', 'qua:cafe:1': '2026-12-16' }, diary: { '2026-12-16': { total: past } } }));
  const parsed = JSON.parse(row.state_json);
  parsed.mealsByDay.qua[0].items[0].kcal = 900;
  row.state_json = JSON.stringify(parsed);
  const snapshot = await write(row, [{ kind: 'weigh', date: '2026-12-23', kg: 80 }]);
  assert.deepEqual(snapshot.diary?.['2026-12-16'].total, past);
});

test('datas que não são do dia da semana e dias sem registro ficam de fora', async () => {
  const row = cloud(state({ checks: { 'qua:cafe:0': true }, checkDates: { 'qua:cafe:0': '2026-12-15' } }));
  const snapshot = await write(row, [{ kind: 'weigh', date: '2026-12-23', kg: 80 }]);
  assert.deepEqual(snapshot.diary, { '2026-12-23': { weight: 80 } });
  assert.equal(intakeOn(snapshot, '2026-12-22', now), null);
});

test('comida fora do plano soma no dia, e reenviar não soma duas vezes', async () => {
  const row = cloud(state());
  const pizza = typedFood({ name: ' Pizza ', kcal: '600', p: '', c: '', g: '' }, now);
  const add: Change = { kind: 'extra', date: '2026-12-23', food: pizza };
  assert.equal(consumedForDate(withChanges(read(state()), [add]), now).kcal, 600, 'aparece antes de chegar à nuvem');
  await write(row, [add]);
  const snapshot = await write(row, [add]);
  assert.equal(snapshot.diary?.['2026-12-23'].extras?.length, 1);
  assert.equal(consumedForDate(snapshot, now).kcal, 600);
  assert.equal(eatenOn(snapshot, now)[0].key, 'refeed', 'sem os macros, eles são desconhecidos');
  const without = await write(row, [{ kind: 'extraDelete', date: '2026-12-23', id: pizza.id }]);
  assert.equal(consumedForDate(without, now).kcal, 0);
});

test('caloria desconhecida deixa o dia incompleto, e não com zero', () => {
  const marks = createMarks(read(state()), 'cafe', [0, 1], true, now);
  const unknown = typedFood({ name: 'Bolo da festa', kcal: '', p: '', c: '', g: '' }, now);
  assert.deepEqual(intakeOn(withChanges(read(state()), marks), '2026-12-23', now), { kcal: 550, full: true });
  assert.equal(intakeOn(withChanges(read(state()), [...marks, { kind: 'extra', date: '2026-12-23', food: unknown }]), '2026-12-23', now)?.full, false);
  assert.throws(() => typedFood({ name: '', kcal: '1', p: '', c: '', g: '' }), /o que você comeu/);
  assert.throws(() => typedFood({ name: 'x', kcal: 'muito', p: '', c: '', g: '' }), /as calorias/);
});

test('busca sem acento na tabela, na dieta e no que já foi somado', () => {
  const snapshot = read(state());
  const [bread] = searchFoods(snapshot, 'pao frances');
  assert.equal(bread.name, 'Pão francês');
  assert.deepEqual([foodFrom(bread, 100).qty, foodFrom(bread, 100).kcal], ['2 pães franceses', 300]);
  assert.equal(searchFoods(snapshot, 'aveia')[0].per100.kcal, 400, 'a composição da dieta da pessoa vem antes');
  assert.deepEqual(searchFoods(snapshot, 'xyz'), []);
  const later = withChanges(snapshot, [{ kind: 'extra', date: '2026-12-22', food: foodFrom(bread, 50) }]);
  assert.deepEqual(searchFoods(later, '').map(({ name, usual }) => [name, usual]), [['Pão francês', 50]]);
  assert.equal(recentExtras(later).length, 1);
  assert.equal(readGrams('62,5'), 62.5);
  assert.throws(() => readGrams('0'), /gramas/);
});

test('o peso do dia vale o último escrito', () => {
  const weigh = (kg: number | null): Change => ({ kind: 'weigh', date: '2026-12-23', kg });
  const queue = queueChanges([weigh(80)], [weigh(79.5)]);
  assert.equal(queue.length, 1);
  assert.equal(withChanges(read(state()), queue).diary?.['2026-12-23'].weight, 79.5);
  assert.equal(withChanges(read(state()), [weigh(null)]).diary?.['2026-12-23'].weight, undefined);
});

test('o site preserva o diário ao salvar', () => {
  const html = readFileSync(new URL('../../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const source = html.slice(html.indexOf('    function normalizeState('), html.indexOf('    function loadState('));
  const normalize = new Function('createDefaultState', source + 'return normalizeState;')(() => ({ projection: {} }));
  const diary = { '2026-12-23': { weight: 80 } };
  assert.deepEqual(normalize({ diary }).diary, diary);
  assert.ok(!('diary' in normalize({})));
});

test('o diário rápido chega à nuvem um campo por vez, sem mexer no resto do dia', async () => {
  const row = cloud(state({ diary: { '2026-12-23': { weight: 80, note: { alcohol: 'no' } } } }));
  await write(row, [{ kind: 'note', date: '2026-12-23', field: 'coffee', value: 'late' }]);
  const snapshot = await write(row, [{ kind: 'note', date: '2026-12-23', field: 'alcohol', value: null }]);
  assert.deepEqual(snapshot.diary, { '2026-12-23': { weight: 80, note: { coffee: 'late' } } });
});

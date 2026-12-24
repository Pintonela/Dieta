import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildWriteScript } from '../src/data/cloud-write.ts';
import { isBlank, isOtherAccount, parseCloudState } from '../src/domain/orbe-state.ts';
import { newExerciseId, readOwnExercise, saveExercise, withOwn } from '../src/domain/own-exercises.ts';
import { changeExercises, exercisesIn, mergeSaved, parseSaved, syncRequest, waiting, writeSaved } from '../src/domain/saved-items.ts';

const write = (changes: any[], remote: any, account?: string) => {
  const puts: any[] = [];
  const page = async (_: string, { method, body }: any = {}) => {
    if (method !== 'PUT') return Response.json(structuredClone(remote));
    puts.push(JSON.parse(body));
    return Response.json({ ok: true });
  };
  return new Promise<any>((resolve) => new Function('fetch', 'window', buildWriteScript(changes, account))(page, { ReactNativeWebView: { postMessage: (text: string) => resolve({ result: JSON.parse(text), puts }) } }));
};
const water = [{ kind: 'water', day: 'seg', date: '2026-12-21', ml: 300 }];

test('conta nova abre vazia e a primeira mudança cria o registro', async () => {
  const blank = parseCloudState(JSON.stringify({ state: null, version: 0, account: 'aaaa', hevy: false }));
  assert.deepEqual([blank.source, blank.account, blank.hevy, isBlank(blank)], ['cloud', 'aaaa', undefined, true]);
  assert.throws(() => parseCloudState(JSON.stringify({ state: null, version: 3 })));
  const { result, puts } = await write(water, { state: null, version: 0, account: 'aaaa' }, 'aaaa');
  assert.deepEqual([result.type, puts.length, puts[0].version, puts[0].state.water.seg, puts[0].state.measurements], ['saved', 1, 0, 300, []]);
  assert.equal(parseCloudState(result.body).account, 'aaaa');
});

test('mudança de uma conta nunca é gravada na outra', async () => {
  const { result, puts } = await write(water, { state: { mealsByDay: {} }, version: 4, account: 'bbbb' }, 'aaaa');
  assert.deepEqual([result.type, puts.length], ['login', 0]);
  const of = (account?: string) => parseCloudState(JSON.stringify({ state: { mealsByDay: {} }, version: 1, account }));
  assert.deepEqual([isOtherAccount(of('a'), of('b')), isOtherAccount(of('a'), of('a')), isOtherAccount(of(), of('b'))], [true, false, false]);
});

test('exercício criado no Norbi: confere, corrige, apaga e vai para a nuvem', () => {
  const form = { title: ' Remada nova ', type: 'weight_reps', muscle: 'lats', equipment: 'machine', otherMuscles: ['biceps', 'lats', 'x'] };
  const id = newExerciseId();
  const list = saveExercise([], form, id);
  assert.deepEqual([list[0].title, list[0].otherMuscles, list[0].custom], ['Remada nova', ['biceps'], true]);
  assert.throws(() => saveExercise(list, { ...form, title: 'REMADA  Nova' }, newExerciseId()), /esse nome/);
  assert.throws(() => saveExercise([], { ...form, muscle: '' }, id), /músculo/);
  assert.throws(() => saveExercise([], form, id, [{ id: 'ABC', title: 'remada nova' }]), /esse nome/);
  assert.equal(saveExercise(list, { ...form, equipment: 'barbell' }, id)[0].equipment, 'barbell');
  assert.equal(readOwnExercise({ ...list[0], id: 'ABC' }), null);

  const items = parseSaved(writeSaved(changeExercises([], () => list)));
  assert.deepEqual([exercisesIn(items).length, waiting(items), syncRequest(items).items[0].kind], [1, 1, 'exercicio']);
  const synced = mergeSaved(items, syncRequest(items), JSON.stringify({ items: [] }));
  assert.equal(waiting(synced), 0);
  const removed = changeExercises(synced, () => []);
  assert.deepEqual([exercisesIn(removed).length, syncRequest(removed).items[0].content], [0, null]);
  assert.deepEqual(withOwn(null, list)?.exercises.map((entry) => entry.id), [id]);
  assert.equal(withOwn(null, []), null);
});

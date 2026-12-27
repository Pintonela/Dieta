import assert from 'node:assert/strict';
import test from 'node:test';

import worker from '../../hevy-worker/src/index.js';
import { buildWriteScript } from '../src/data/cloud-write.ts';
import { answersOf, assertCanClear, createMarks, queueChanges, removeSent, withChanges, type Change } from '../src/domain/marks.ts';
import { consumedForDate, parseCloudState } from '../src/domain/orbe-state.ts';

const ORIGIN = 'https://dieta-hevy-proxy.example.workers.dev';
const wednesday = new Date(2026, 11, 23, 12);
const sample = () => ({
  mealsByDay: { qua: [{ id: 'cafe', title: 'Café', time: '07:30', items: [
    { name: 'Aveia', qty: '45 g', kcal: 100, p: 1, c: 1, g: 1 },
    { name: 'Ovo', qty: '2', kcal: 50, p: 1, c: 1, g: 1 },
  ] }] },
  checks: { 'ter:x:0': true } as Record<string, boolean>,
  checkDates: {} as Record<string, string>,
  photos: [{ id: 'f1', data: 'data:image/jpeg;base64,AAAA' }],
  exams: [{ id: 'e1', valor: 1.25 }],
  measurements: [{ id: 'm1', date: '2026-12-01', weight: 80, photo: 'grande' }],
});

/** Worker real sobre um banco em memória, chamado como o navegador chama a partir da própria página. */
function cloud(state: unknown, { access = true, beforePut = () => {} }: { access?: boolean; beforePut?: (row: any) => void } = {}) {
  const row = { state_json: JSON.stringify(state), version: 5 };
  const DB = { prepare: (sql: string) => ({ bind: (_: string, json: string, version: number) => ({
    first: async () => ({ ...row }),
    run: async () => {
      assert.match(sql, /^INSERT INTO app_state/);
      if (row.version !== version) return { meta: { changes: 0 } };
      row.state_json = json; row.version++;
      return { meta: { changes: 1 } };
    },
  }) }) };
  const env = { ALLOWED_ORIGIN: 'https://pintonela.github.io', ALLOWED_EMAIL: 'dono@example.com', DB };
  const ctx = access ? { access: { getIdentity: async () => ({ email: 'dono@example.com' }) } } : {};
  let puts = 0;
  const fetchFromPage = async (path: string, options: any = {}) => {
    const headers = new Headers(options.headers);
    if (options.method === 'PUT') { headers.set('Origin', ORIGIN); puts++; beforePut(row); }
    return worker.fetch(new Request(ORIGIN + path, { method: options.method, body: options.body, headers }), env, ctx);
  };
  const write = (marks: Change[]) => new Promise<any>((resolve) => {
    new Function('fetch', 'window', buildWriteScript(marks))(fetchFromPage, {
      ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) },
    });
  });
  return { write, row, get state() { return JSON.parse(row.state_json); }, get puts() { return puts; } };
}
const marksFor = (indexes: number[], done = true) =>
  createMarks(parseCloudState(JSON.stringify({ state: sample() }), wednesday), 'cafe', indexes, done, wednesday);

test('grava a marcação como o site e preserva fotos, exames e o resto', async () => {
  const server = cloud(sample());
  const result = await server.write(marksFor([0]));
  assert.equal(result.type, 'saved');
  const expected = sample();
  expected.checks['qua:cafe:0'] = true;
  expected.checkDates['qua:cafe:0'] = '2026-12-23';
  assert.deepEqual(server.state, { ...expected, diary: { '2026-12-23': { total: { kcal: 100, p: 1, c: 1, g: 1, n: 1, of: 2 } } } });
  assert.equal(consumedForDate(parseCloudState(result.body), wednesday).kcal, 100);
  assert.ok(!result.body.includes('base64') && !result.body.includes('grande'));
});

test('desmarca como o site: falso com a data de hoje', async () => {
  const server = cloud(sample());
  await server.write(marksFor([0, 1]));
  await server.write(marksFor([1], false));
  assert.equal(server.state.checks['qua:cafe:0'], true);
  assert.equal(server.state.checks['qua:cafe:1'], false);
  assert.equal(server.state.checkDates['qua:cafe:1'], '2026-12-23');
});

test('se o site grava no meio, mantém as duas mudanças', async () => {
  let raced = false;
  const server = cloud(sample(), { beforePut: (row) => {
    if (raced) return;
    raced = true;
    const other = JSON.parse(row.state_json);
    other.checks['qua:cafe:1'] = true; other.exams.push({ id: 'novo' });
    row.state_json = JSON.stringify(other); row.version++;
  } });
  assert.equal((await server.write(marksFor([0]))).type, 'saved');
  assert.equal(server.puts, 2);
  assert.equal(server.state.checks['qua:cafe:0'], true);
  assert.equal(server.state.checks['qua:cafe:1'], true);
  assert.equal(server.state.exams.length, 2);
});

test('desiste sem gravar se a nuvem não para de mudar', async () => {
  const server = cloud(sample(), { beforePut: (row) => { row.version++; } });
  assert.deepEqual(await server.write(marksFor([0])), { type: 'failed', status: 409, error: 'busy' });
  assert.deepEqual(server.state, sample());
});

test('não marca outro alimento se a dieta mudou', async () => {
  const changed = sample();
  changed.mealsByDay.qua[0].items[0].name = 'Pão';
  const server = cloud(changed);
  const result = await server.write(marksFor([0]));
  assert.equal(result.skipped, 1);
  assert.equal(server.puts, 0);
});

test('marcação atrasada não substitui uma mais nova', async () => {
  const later = sample();
  later.checks['qua:cafe:0'] = false; later.checkDates['qua:cafe:0'] = '2026-12-30';
  const server = cloud(later);
  await server.write(marksFor([0]));
  assert.deepEqual(server.state, later);
});

test('repetir o mesmo envio não grava de novo', async () => {
  const server = cloud(sample());
  await server.write(marksFor([0]));
  await server.write(marksFor([0]));
  assert.equal(server.puts, 1);
});

test('sem sessão pede login e não altera nada', async () => {
  const server = cloud(sample(), { access: false });
  assert.deepEqual(await server.write(marksFor([0])), { type: 'login' });
  assert.deepEqual(server.state, sample());
});

test('fila guarda a última intenção e toques feitos durante o envio', () => {
  const sent = marksFor([0]);
  const undone = marksFor([0], false);
  assert.deepEqual(queueChanges(sent, undone), undone);
  assert.deepEqual(removeSent(queueChanges(sent, undone), sent), undone);
  assert.deepEqual(removeSent(sent, sent), []);
  const snapshot = parseCloudState(JSON.stringify({ state: sample() }), wednesday);
  assert.equal(consumedForDate(withChanges(snapshot, sent), wednesday).kcal, 100);
  assert.equal(consumedForDate(withChanges(withChanges(snapshot, sent), undone), wednesday).kcal, 0);
});

test('só remove marcações não enviadas com aceite explícito', () => {
  const pending = createMarks(parseCloudState(JSON.stringify({ state: sample() })), 'cafe', [0], true, wednesday);
  assert.equal(pending.length, 1);
  assert.throws(() => assertCanClear(pending, false), /Nada foi removido/);
  assert.doesNotThrow(() => assertCanClear(pending, true));
  assert.doesNotThrow(() => assertCanClear([], false));
});

test('mudança refeita durante o envio não sai da fila com a que já foi', () => {
  const goal = (targetBf: number): Change => ({ kind: 'projection', values: { targetBf } });
  const sent = [goal(12), goal(15)];
  assert.deepEqual(removeSent(queueChanges(sent, [goal(12)]), sent), [goal(12)]);
});

test('reenviar cópia ou modelo não apaga a dieta de antes, e refeição livre volta com os alimentos', async () => {
  const meal = (name: string, grams = 100) => [{ id: 'almoco', title: 'Almoço', items: [{ name, key: name, grams, qty: `${grams} g`, kcal: 100, p: 1, c: 1, g: 1 }] }];
  const key = (name: string) => JSON.stringify([['almoco', [[name, 100]]]]);
  const nameOf = (meals: any) => meals[0].items[0].name;
  const start = { ...sample(), mealsByDay: { seg: meal('Arroz'), ter: meal('Peixe') }, savedDietTemplates: [{ id: 't1', name: 'M', meals: meal('Massa') }] };
  for (const change of [{ kind: 'copy', from: 'seg', day: 'ter', before: key('Peixe') }, { kind: 'templateApply', id: 't1', day: 'ter', before: key('Peixe') }] as Change[]) {
    const page = cloud(start);
    await page.write([change]);
    // A quantidade mudou depois, e a cópia chegou de novo.
    const state = page.state;
    state.mealsByDay.ter[0].items[0].grams = 150;
    page.row.state_json = JSON.stringify(state);
    assert.equal((await page.write([change])).skipped, 1);
    assert.equal(nameOf(page.state.macroDietUndoByDay.ter.meals), 'Peixe');
  }
  const page = cloud(start);
  await page.write([{ kind: 'freeMeal', day: 'ter', mealId: 'almoco', before: JSON.stringify([['Peixe', 100]]) } as Change]);
  assert.notEqual(nameOf(page.state.mealsByDay.ter), 'Peixe');
  await page.write([{ kind: 'copy', from: 'seg', day: 'ter' }]);
  assert.equal(nameOf(page.state.mealsByDay.ter), 'Arroz');
  await page.write([{ kind: 'revert', day: 'ter', before: key('Arroz') }]);
  assert.equal(nameOf(page.state.mealsByDay.ter), 'Peixe');
});

test('água vai com a data, não soma duas vezes e não passa por cima de um dia mais novo', async () => {
  const page = cloud(sample());
  const drink = (date: string, ml: number): Change => ({ kind: 'water', day: 'qui', date, ml });
  await page.write([drink('2026-12-24', 500)]);
  await page.write([drink('2026-12-24', 500)]);
  assert.deepEqual([page.state.water.qui, page.state.waterDates.qui], [500, '2026-12-24']);
  await page.write([drink('2026-12-17', 3000)]);
  assert.equal(page.state.water.qui, 500);
});

test('dois aparelhos somam a água, e reenviar o mesmo toque não soma de novo', async () => {
  const page = cloud(sample());
  const drink = (id: string, ml: number, date = '2026-12-24'): Change => ({ kind: 'drink', id, day: 'qui', date, ml });
  await page.write([drink('a', 500)]);
  await page.write([drink('b', 250)]);
  await page.write([drink('a', 500), drink('c', -250)]);
  assert.deepEqual([page.state.water.qui, page.state.waterDates.qui, page.state.diary['2026-12-24'].drinks], [500, '2026-12-24', ['a', 'b', 'c']]);
  await page.write([drink('velho', 3000, '2026-12-17')]);
  assert.equal(page.state.water.qui, 500);
  await page.write([{ ...drink('d', 200, '2026-12-31') }]);
  assert.deepEqual([page.state.water.qui, page.state.diary['2026-12-24'].drinks], [200, undefined]);
});

test('desfazer devolve o estado de antes: sem resposta, não comi ou comi', async () => {
  const server = cloud(sample());
  const before = server.state;
  const now = () => parseCloudState(JSON.stringify({ state: server.state }), wednesday);
  const answers = answersOf(now(), 'cafe', wednesday);
  assert.deepEqual(answers, ['clear', 'clear']);
  await server.write(marksFor([0, 1]));
  assert.deepEqual(answersOf(now(), 'cafe', wednesday), [true, true]);
  const undo = createMarks(now(), 'cafe', [0, 1], 'clear', wednesday);
  assert.deepEqual(answersOf(withChanges(now(), undo), 'cafe', wednesday), answers, 'na tela, antes da nuvem');
  await server.write(undo);
  assert.deepEqual([server.state.checks, server.state.checkDates], [before.checks, before.checkDates]);
  assert.equal(server.state.diary['2026-12-23'].total, undefined);
  await server.write(marksFor([1], false));
  assert.deepEqual(answersOf(now(), 'cafe', wednesday), ['clear', false]);
  // Desfeito antes do envio: só a última intenção fica na fila.
  assert.deepEqual(queueChanges(marksFor([0]), createMarks(now(), 'cafe', [0], 'clear', wednesday)).length, 1);
});

test('desfazer que chegou tarde não apaga o total de um dia já fechado', async () => {
  const state: any = sample();
  state.checks['qua:cafe:0'] = true;
  state.checkDates['qua:cafe:0'] = '2026-12-30';
  state.diary = { '2026-12-23': { total: { kcal: 100, p: 1, c: 1, g: 1, n: 1, of: 2 } } };
  const server = cloud(state);
  await server.write([...createMarks(parseCloudState(JSON.stringify({ state: sample() }), wednesday), 'cafe', [0], 'clear', wednesday), ...marksFor([1])].map((mark, index) => (index ? { ...mark, date: '2026-12-30' } : mark)) as Change[]);
  assert.equal(server.state.diary['2026-12-23'].total.kcal, 100);
});

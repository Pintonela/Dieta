import assert from 'node:assert/strict';
import test from 'node:test';

import { earnedIds, longestRun, newsOf, parseSeen, standingsOf } from '../src/domain/achievements.ts';
import type { OrbeSnapshot } from '../src/domain/orbe-state.ts';

const snapshot = (extra: object) => ({ diary: {}, consumedOn: {}, measurements: [], ...extra }) as unknown as OrbeSnapshot;
const day = (time: string) => time.slice(0, 10);

test('a maior sequência vale para sempre e atravessa o mês', () => {
  assert.equal(longestRun(['2026-11-29', '2026-12-01', '2026-11-30', '2026-11-30', '2026-12-05']), 3);
  assert.equal(longestRun([]), 0);
});

test('conta treinos pelo total do servidor, e dias de comida sem repetir', () => {
  const training = { workouts: [{ startTime: '2026-12-03T10:00' }], sync: { stored: 20, own: 6 } } as never;
  const list = standingsOf(snapshot({ diary: { '2026-12-01': { total: { n: 2 } }, '2026-12-02': { note: { coffee: 'no' } }, '2026-12-09': { total: { n: 0 } } }, consumedOn: { a: '2026-12-01' }, measurements: [{}] }), training, day);
  assert.deepEqual(list.map(({ id, count, next }) => [id, count, next]), [['treinos', 26, 50], ['seguidos', 3, 7], ['comida', 1, 7], ['diario', 1, 7], ['avaliacoes', 1, 3]]);
  assert.deepEqual(earnedIds(list).length, 7);
  assert.match(newsOf(list, [])!, /7 conquistas/);
  assert.equal(newsOf(list, earnedIds(list).slice(1)), 'Treinos feitos: 1 treino');
  assert.equal(newsOf(list, earnedIds(list)), null);
});

test('conta nova não ganha nada, e arquivo estranho é ignorado', () => {
  assert.deepEqual(earnedIds(standingsOf(snapshot({}), null, day)), []);
  assert.deepEqual([parseSeen('{'), parseSeen('{"a":1}'), parseSeen('["a",1]')], [[], [], ['a']]);
});

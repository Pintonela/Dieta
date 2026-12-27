import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupRoutines, moveGroup, moveRoutine, putInGroup, renameGroup } from '../src/domain/routine-groups.ts';
import { copyRoutine, readOwnRoutine } from '../src/domain/routines.ts';
import { changeRoutines, parseSaved, routinesOf, waiting, type SavedItem } from '../src/domain/saved-items.ts';
import type { Routine } from '../src/domain/training.ts';

const make = (id: string): Routine => copyRoutine({ id, title: id, exercises: [{ templateId: 'x', title: 'Squat', restSeconds: 60, sets: null }] });
const list = ['A', 'B', 'C', 'D'].map(make);
const id = (name: string) => `hevy-${name}`;
const shown = (routines: Routine[]) => groupRoutines(routines).filter((group) => group.routines.length).map((group) => [group.title, group.routines.map(({ title }) => title).join('')]);

test('junta as escolhidas, na ordem da tela, e solta de novo', () => {
  assert.deepEqual(shown(list), [['', 'ABCD']]);
  const one = putInGroup(list, [id('D'), id('B')], '  Treino   de verão ');
  assert.deepEqual(shown(one), [['', 'AC'], ['Treino de verão', 'BD']]);
  const same = putInGroup(one, [id('A')], 'TREINO DE VERAO');
  assert.deepEqual(shown(same), [['', 'C'], ['Treino de verão', 'BDA']]);
  assert.deepEqual(shown(putInGroup(same, [id('D')], '')), [['', 'CD'], ['Treino de verão', 'BA']]);
});

test('muda a ordem dentro do grupo, sem passar do começo nem do fim', () => {
  assert.deepEqual(shown(moveRoutine(list, id('A'), 2)), [['', 'BCAD']]);
  assert.deepEqual(shown(moveRoutine(list, id('D'), -9)), [['', 'DABC']]);
  assert.deepEqual(shown(moveRoutine(list, id('A'), 9)), [['', 'BCDA']]);
  assert.deepEqual(shown(moveRoutine(list, 'nada', 1)), [['', 'ABCD']]);
});

test('grupos sobem, descem e mudam de nome; nome repetido junta os dois', () => {
  const two = putInGroup(putInGroup(list, [id('A')], 'Um'), [id('B')], 'Dois');
  assert.deepEqual(shown(two), [['', 'CD'], ['Um', 'A'], ['Dois', 'B']]);
  assert.deepEqual(shown(moveGroup(two, 'Dois', -1)), [['', 'CD'], ['Dois', 'B'], ['Um', 'A']]);
  assert.deepEqual(shown(moveGroup(two, 'Um', -1)), shown(two));
  assert.deepEqual(shown(renameGroup(two, 'Um', 'Três')), [['', 'CD'], ['Três', 'A'], ['Dois', 'B']]);
  assert.deepEqual(shown(renameGroup(two, 'Um', 'dois')), [['', 'CD'], ['Dois', 'BA']]);
  assert.throws(() => renameGroup(two, 'Um', ' '), /nome/);
});

test('guardar mantém grupo e ordem, só o que mudou sobe, e rotina nova aparece no alto', () => {
  let items = changeRoutines(parseSaved(null), () => list, new Date(1000));
  items = items.map((item): SavedItem => ({ ...item, pending: undefined }));
  items = changeRoutines(items, (all) => putInGroup(all, [id('B')], 'G'), new Date(2000));
  const before = shown(routinesOf(items));
  items = items.map((item): SavedItem => ({ ...item, pending: undefined }));
  items = changeRoutines(items, (all) => putInGroup(all, [id('B')], 'G'), new Date(3000));
  assert.equal(waiting(items), 0, 'nada mudou, nada sobe');
  assert.deepEqual(shown(routinesOf(items)), before);
  const kept = routinesOf(items).find(({ title }) => title === 'B')!;
  assert.deepEqual(readOwnRoutine(JSON.parse(JSON.stringify(kept)))?.place, kept.place);
  items = changeRoutines(items, (all) => [make('N'), ...all], new Date(4000));
  assert.equal(shown(routinesOf(items))[0][1][0], 'N');
  assert.equal(readOwnRoutine({ ...kept, place: { group: 3, at: 'x' } })?.place, undefined);
});

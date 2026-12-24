import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { LIBRARY_PREFIX, matchLibrary, readLibrary, SAME_EXERCISE, withLibrary, type RawLibrary } from '../src/domain/exercise-library.ts';
import { EQUIPMENT, EXERCISE_TYPES, filterExercises, mergeExercises, MUSCLES, problemOf, type CatalogExercise } from '../src/domain/training-catalog.ts';

const raw = JSON.parse(readFileSync(new URL('../src/data/exercise-library.json', import.meta.url), 'utf8')) as RawLibrary;
const library = readLibrary(raw);
const hevy = (id: string, title: string, equipment: string): CatalogExercise => ({ id, title, custom: false, type: 'weight_reps', muscle: 'chest', otherMuscles: [], equipment, image: null });

test('todo exercício da lista aberta serve para o formulário de criar', () => {
  assert.ok(library.length > 1000);
  assert.equal(new Set(library.map(({ id }) => id)).size, library.length);
  for (const entry of library) {
    assert.equal(problemOf({ title: entry.title, type: entry.type ?? '', muscle: entry.muscle ?? '', equipment: entry.equipment ?? '', otherMuscles: entry.otherMuscles }), null, entry.id);
    assert.ok(entry.type! in EXERCISE_TYPES && entry.muscle! in MUSCLES && entry.equipment! in EQUIPMENT);
    assert.ok(entry.otherMuscles.every((muscle) => muscle in MUSCLES && muscle !== entry.muscle), entry.id);
    assert.ok(entry.steps.length > 0 && entry.title.length <= 100, entry.id);
  }
});

test('os nomes ligados à mão existem na lista', () => {
  const ids = new Set(library.map(({ id }) => id));
  for (const id of Object.values(SAME_EXERCISE)) assert.ok(ids.has(`${LIBRARY_PREFIX}${id}`), id);
});

test('animações ficam presas à versão conferida', () => {
  assert.match(raw.commit, /^[0-9a-f]{40}$/);
  assert.ok(library.every(({ animation }) => animation === null || animation.includes(raw.commit)));
});

test('liga o nome do Hevy ao da lista aberta sem confundir equipamento', () => {
  const match = matchLibrary(library);
  assert.equal(match(hevy('1', 'Bench Press (Barbell)', 'barbell'))?.title, 'Barbell Bench Press');
  assert.equal(match(hevy('2', 'Bench Press (Dumbbell)', 'dumbbell'))?.title, 'Dumbbell Bench Press');
  assert.equal(match(hevy('3', 'Lat Pulldown', 'machine'))?.title, 'Lat Pulldown');
  assert.equal(match(hevy('5', 'Leg Press (Machine)', 'machine'))?.title, 'Leg Press');
  assert.equal(match(hevy('6', 'Leg Press (Cable)', 'machine')), null);
  assert.equal(match(hevy('4', 'My Backyard Row', 'dumbbell')), null);
});

test('a lista junta não repete exercício, e o apelido também é achado na busca', () => {
  const items = withLibrary(mergeExercises([hevy('1', 'Bench Press (Barbell)', 'barbell')], []), library);
  assert.equal(items.length, library.length);
  assert.ok(!items.some(({ id }) => id === `${LIBRARY_PREFIX}barbell-bench-press`));
  const entry = library.find(({ aliases, title }) => aliases.some((alias) => !title.includes(alias)))!;
  const found = filterExercises(items, { query: entry.aliases.find((alias) => !entry.title.includes(alias))!, onlyDone: false, muscle: '', equipment: '' });
  assert.ok(found.some(({ id }) => id === entry.id));
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { parseNote } from '../src/domain/day-note.ts';
import { extrasOn, inMeal, intakeOn, mealFoods, planExtra, previousMeal, yesterdayMeal } from '../src/domain/diary.ts';
import { answersOf, createMarks, withChanges, type Change } from '../src/domain/marks.ts';
import { consumedForDate, DAYS, parseCloudState } from '../src/domain/orbe-state.ts';
import { parseSaved, syncRequest, writeSaved } from '../src/domain/saved-items.ts';

const now = new Date(2026, 11, 28, 12);
const date = '2026-12-28';
const meals = [{ id: 'a', title: 'Almoço', items: [{ name: 'Arroz', key: 'arroz', grams: 100, qty: '100 g', kcal: 128, p: 2.5, c: 28, g: 0.2, f: 1 }, { name: 'Frango', key: 'frango', grams: 100, qty: '100 g', kcal: 159, p: 32, c: 0, g: 2.5, f: 0 }] }];
const base = () => parseCloudState(JSON.stringify({ state: { mealsByDay: Object.fromEntries(DAYS.map(({ id }) => [id, meals])) } }), now);

test('limpar o dia zera só hoje, e somar por refeição conta no total', () => {
  const start = withChanges(base(), createMarks(base(), 'a', [0], true, now));
  assert.ok(consumedForDate(start, now).kcal > 0);
  const blank = withChanges(start, [...createMarks(start, 'a', [0, 1], 'clear', now), { kind: 'note', date, field: 'mode', value: 'blank' }]);
  assert.equal(consumedForDate(blank, now).kcal, 0);
  assert.deepEqual(answersOf(blank, 'a', now), ['clear', 'clear']);
  assert.equal(blank.diary?.[date]?.note?.mode, 'blank');
  assert.deepEqual(blank.mealsByDay, start.mealsByDay);
  const added: Change[] = blank.mealsByDay.ter![0].items.map((item) => ({ kind: 'extra', date, food: inMeal(planExtra(item, now), 'Almoço') }));
  const eaten = withChanges(blank, added);
  assert.ok(extrasOn(eaten, date).every(({ meal }) => meal === 'Almoço'));
  assert.equal(Math.round(consumedForDate(eaten, now).kcal), 287);
  assert.equal(intakeOn(eaten, date, now)?.full, false);
  // "Concluir o dia" registra o plano como não comido: o dia passa a valer inteiro.
  const done = withChanges(eaten, createMarks(eaten, 'a', [0, 1], false, now));
  assert.deepEqual([intakeOn(done, date, now)?.full, Math.round(intakeOn(done, date, now)!.kcal)], [true, 287]);
  // Amanhã, "comi o mesmo de ontem" encontra o que foi somado na refeição.
  const tomorrow = new Date(2026, 11, 29, 12);
  assert.equal(yesterdayMeal(withChanges(done, [{ kind: 'extraDelete', date, id: extrasOn(done, date)[0].id }]), done.mealsByDay.ter![0], tomorrow).length, 1);
});

test('copiar do dia anterior: vale o que foi comido e, sem registro, a dieta de ontem', () => {
  const tomorrow = new Date(2026, 11, 29, 12);
  const eaten = withChanges(base(), createMarks(base(), 'a', [1], true, now));
  assert.deepEqual(previousMeal(eaten, 'almoço', tomorrow), { items: [eaten.mealsByDay.seg![0].items[1]], eaten: true, ago: 1 });
  assert.equal(previousMeal(base(), 'Almoço', tomorrow)?.eaten, false);
  const later = previousMeal(eaten, 'almoço', new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate() + 2, 12));
  assert.deepEqual([later?.eaten, later?.ago], [true, 3], 'sem registro ontem, vale a última vez na semana');
  assert.equal(previousMeal(base(), 'Lanche', tomorrow), null);
});

test('o modo do dia é lido da nuvem, e valor estranho não conta', () => {
  assert.deepEqual(parseNote({ mode: 'blank' }), { mode: 'blank' });
  assert.equal(parseNote({ mode: 'x' }), undefined);
  assert.equal(inMeal({ ...planExtra(base().mealsByDay.seg![0].items[0]), meal: 'Jantar' }).meal, undefined);
});

test('rotina lida por versão antiga é pedida de novo uma vez', () => {
  const routine = { id: 'r1', kind: 'rotina', updatedAt: '2026-12-20T10:00:00.000Z', content: { id: 'minha:1', title: 'A', exercises: [] } };
  const old = parseSaved(JSON.stringify({ version: 2, items: [routine] }));
  const again = parseSaved(writeSaved(old));
  assert.equal(old.length, again.length);
  for (const list of [old, again]) assert.deepEqual(syncRequest(list).known, {});
});

test('refeição do dia em branco mostra também o que foi marcado em outro aparelho', () => {
  const marked = withChanges(base(), createMarks(base(), 'a', [0], true, now));
  const both = withChanges(marked, [{ kind: 'extra', date, food: inMeal(planExtra(marked.mealsByDay.seg![0].items[1]), 'Almoço') }, { kind: 'extra', date, food: planExtra(marked.mealsByDay.seg![0].items[1]) }]);
  assert.deepEqual(mealFoods(both, date, 'Almoço').map(({ name }) => name), ['Arroz', 'Frango']);
  assert.equal(mealFoods(both, date, null).length, 1);
});

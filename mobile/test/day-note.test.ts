import assert from 'node:assert/strict';
import test from 'node:test';

import { effectText, habitEffects, parseNote } from '../src/domain/day-note.ts';
import { applyDiary, parseDiary, type Diary } from '../src/domain/diary.ts';
import { NO_SIGNALS, weekBody, type HealthDay } from '../src/domain/health.ts';
import { queueChanges, type Change } from '../src/domain/marks.ts';

const key = (day: number) => `2026-12-${String(day).padStart(2, '0')}`;
/** Noite que termina no dia, sempre começando às 23 h. */
const slept = (day: number, minutes: number | null): HealthDay => {
  const from = new Date(2026, 11, day - 1, 23).getTime();
  return { date: key(day), steps: 8000, activeKcal: 300, night: minutes === null ? null : { minutes, from, to: from + minutes * 60_000, stages: [], awakeMinutes: null, efficiency: null, heart: null, signals: NO_SIGNALS } };
};

test('o diário guarda só respostas conhecidas e uma de cada vez', () => {
  assert.deepEqual(parseNote({ coffee: 'late', alcohol: 'x', stress: 3, other: 'yes' }), { coffee: 'late' });
  assert.equal(parseNote({}), undefined);
  let diary: Diary = applyDiary({ [key(1)]: { weight: 80 } }, { kind: 'note', date: key(1), field: 'coffee', value: 'late' });
  diary = applyDiary(diary, { kind: 'note', date: key(1), field: 'stress', value: 'high' });
  assert.deepEqual(parseDiary(JSON.parse(JSON.stringify(diary))), { [key(1)]: { weight: 80, note: { coffee: 'late', stress: 'high' } } });
  diary = applyDiary(diary, { kind: 'note', date: key(1), field: 'coffee', value: null });
  assert.deepEqual(applyDiary(diary, { kind: 'note', date: key(1), field: 'stress', value: null }), { [key(1)]: { weight: 80 } });
});

test('na fila, a última resposta de cada campo vale', () => {
  const note = (field: 'coffee' | 'stress', value: string | null): Change => ({ kind: 'note', date: key(1), field, value });
  assert.deepEqual(queueChanges([note('coffee', 'no'), note('stress', 'low')], [note('coffee', null)]).map((change) => 'field' in change && [change.field, change.value]).sort(), [['coffee', null], ['stress', 'low']]);
});

test('o hábito conta para a noite seguinte, e só compara com noites bastantes', () => {
  // Café tarde nos dias pares: a noite que termina no dia ímpar seguinte é curta.
  const days = Array.from({ length: 10 }, (_, at) => slept(at + 2, (at + 1) % 2 === 0 ? 300 : 480));
  const diary: Diary = Object.fromEntries(Array.from({ length: 10 }, (_, at) => [key(at + 1), { note: { coffee: (at + 1) % 2 === 0 ? 'late' : 'no' } }]));
  const [coffee, alcohol] = habitEffects(diary, days, 30);
  assert.deepEqual(coffee.nights, [5, 5]);
  assert.ok(coffee.scores![0] < coffee.scores![1]);
  assert.match(effectText(coffee), /pontos a menos que nas noites sem café à tarde/);
  assert.deepEqual([alcohol.nights, alcohol.scores], [[0, 0], null]);
  assert.equal(habitEffects(diary, days.slice(0, 7), 30)[0].scores, null);
  // Virada de mês: 1º de dezembro usa o diário de 30 de novembro.
  assert.deepEqual(habitEffects({ '2026-11-30': { note: { coffee: 'late' } } }, [slept(1, 480)], 30)[0].nights, [1, 0]);
});

test('o resumo da semana usa só noites medidas e aponta o que mais pesa', () => {
  const days = Array.from({ length: 14 }, (_, at) => slept(at + 1, at < 7 ? 480 : at === 13 ? null : 300));
  const week = weekBody(days, 30)!;
  assert.equal(week.nights, 6);
  assert.equal(week.sleep, 300);
  assert.ok(week.change! < 0);
  assert.match(week.tip, /tempo de sono/);
  assert.equal(weekBody(days.map((day) => ({ ...day, night: null })), 30), null);
  assert.equal(weekBody(days.slice(10), 30)!.change, null);
});

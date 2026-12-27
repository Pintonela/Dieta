import assert from 'node:assert/strict';
import test from 'node:test';

import { recentExtras, repeatExtra, typedFood } from '../src/domain/diary.ts';
import type { OrbeSnapshot } from '../src/domain/orbe-state.ts';
import { trainingDays } from '../src/domain/reminders.ts';
import { todaySession } from '../src/domain/today-session.ts';

const FRIDAY = new Date(2026, 11, 25, 12);
const snapshot = (measurements: unknown[]) => ({ schema: 1, source: 'cloud', mealsByDay: {}, consumedOn: {}, measurements }) as unknown as OrbeSnapshot;
const assessed = (trainingDays: string) => snapshot([{ id: 'a1', date: '2026-12-12', sex: 'male', focus: { trainingDays, trainingLevel: 'Intermediário', goal: 'hipertrofia' } }]);

test('sem avaliação não inventa treino do dia', () => {
  assert.equal(todaySession(snapshot([]), FRIDAY), null);
});

test('sugere treino só nos dias escolhidos; nos outros é descanso', () => {
  const session = todaySession(assessed('seg,qua,sex'), FRIDAY);
  assert.ok(session && session !== 'descanso' && session.name);
  assert.equal(todaySession(assessed('seg,qua,sex'), new Date(2026, 11, 26, 12)), 'descanso');
});

test('a semana montada vale mais que a da avaliação', () => {
  const plan = (day: string, title: string, createdAt: string) => ({ title, createdAt, week: { id: createdAt, title: 'S', place: 1, day } }) as never;
  const plans = [plan('ter', 'Treino 1: Pernas', '2026-12-20'), plan('sex', 'Treino 1: Costas', '2026-12-24')];
  assert.deepEqual(todaySession(assessed('seg,qua'), FRIDAY, plans), { name: 'Costas' });
  assert.equal(todaySession(assessed('seg,sex'), new Date(2026, 11, 21, 12), plans), 'descanso');
  assert.deepEqual(trainingDays(assessed('seg,qua'), plans), [6], 'o lembrete segue a mesma semana: só sexta');
  assert.deepEqual(trainingDays(assessed('seg,qua')), [2, 4]);
});

test('repetir um alimento cria outro registro com a mesma quantidade', () => {
  const food = typedFood({ name: 'Pão de queijo', kcal: '150', p: '', c: '', g: '' });
  const again = repeatExtra(food);
  assert.notEqual(again.id, food.id);
  assert.deepEqual({ ...again, id: '' }, { ...food, id: '' });
  assert.equal(recentExtras({ diary: { '2026-12-25': { extras: [food, again] } } } as never).length, 1);
});

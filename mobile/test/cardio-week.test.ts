import assert from 'node:assert/strict';
import test from 'node:test';

import { cardioWeek } from '../src/domain/cardio.ts';
import { addExercise, finish, payloadOf, setField, setZone, startEmpty, swapExercise, toggleSet } from '../src/domain/live-workout.ts';
import { parseTraining } from '../src/domain/workouts.ts';

const now = new Date(2026, 11, 25, 20);
const at = (days: number) => new Date(2026, 11, 25 - days, 12).toISOString();
const muscleOf = ({ templateId }: { templateId?: string }) => (({ esteira: 'cardio', prancha: 'abdominals' }) as Record<string, string>)[templateId ?? ''] ?? null;
const run = (minutes: (number | null)[], zone?: unknown, templateId = 'esteira', type = 'normal') => ({ templateId, title: templateId, sets: minutes.length, zone, setDetails: minutes.map((value) => ({ type, durationSeconds: value === null ? null : value * 60, distanceMeters: value === null ? 3000 : null })) });
const read = (list: [number, unknown[]][]) => parseTraining(JSON.stringify({ workouts: list.map(([days, exercises]) => ({ id: `w${days}`, startTime: at(days), title: 'T', exercises })) })).workouts;

test('separa o cardio da semana em alta, média e baixa intensidade', () => {
  const week = cardioWeek(read([[0, [run([30], 2), run([5], 4, 'esteira', 'warmup'), run([4, 4, 4], 4)]], [6, [run([20], 3), run([10], 1)]], [7, [run([60], 5)]]]), muscleOf, now);
  assert.deepEqual(week, { high: 12, mid: 20, low: 45, noZone: 0, noTime: 0 });
});

test('sem zona ou sem tempo não é adivinhado, e prancha não é cardio', () => {
  const week = cardioWeek(read([[1, [run([25]), run([15], 9), run([null], 2), run([10], undefined, 'prancha'), run([12], 2, 'bicicleta-criada')]]]), muscleOf, now);
  assert.deepEqual(week, { high: 0, mid: 0, low: 12, noZone: 40, noTime: 1 });
});

test('a zona marcada no treino vai junto ao salvar, e tocar de novo tira', () => {
  const picked = { id: 'esteira', title: 'Esteira', type: 'duration' };
  let live = setZone(addExercise(startEmpty(new Date(now.getTime() - 3_600_000)), picked, null), 0, 3);
  assert.equal(swapExercise(live, 0, { ...picked, id: 'bike' }, null).exercises[0].zone, 3);
  assert.equal(swapExercise(live, 0, { id: 'supino', title: 'Supino', type: 'weight_reps' }, null).exercises[0].zone, undefined);
  live = finish(toggleSet(setField(live, 0, 0, 'duration', '1800'), 0, 0), now.getTime());
  assert.equal(payloadOf(live).exercises[0].zone, 3);
  assert.equal('zone' in payloadOf(setZone(live, 0, 3)).exercises[0], false);
});

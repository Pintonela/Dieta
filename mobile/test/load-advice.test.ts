import assert from 'node:assert/strict';
import test from 'node:test';

import { applyLoad, startRoutine, toggleSet, withShares, type LiveWorkout } from '../src/domain/live-workout.ts';
import { adviseLoad, bestOf, recordOf } from '../src/domain/load-advice.ts';
import type { Routine } from '../src/domain/training.ts';
import { TO_FAILURE } from '../src/domain/workout-plan.ts';
import type { SetDetail } from '../src/domain/workouts.ts';

const now = new Date('2026-12-24T10:00:00.000Z');
const blank = { distanceMeters: null, durationSeconds: null };
const set = (weightKg: number | null, reps: number, rpe: number | null = null, type: SetDetail['type'] = 'normal'): SetDetail => ({ ...blank, type, weightKg, reps, rpe });
/** Rotina de três séries com a meta pedida e o que foi feito da última vez. */
function begin(goal: [number, number] | null, last: SetDetail[], { title = 'Bench Press (Barbell)', ago = 4 } = {}): LiveWorkout {
  const target = { ...blank, type: 'normal' as const, weightKg: null, reps: null, repsFrom: goal?.[0] ?? null, repsTo: goal?.[1] ?? null };
  const routine: Routine = { id: 'r', title: 'PUSH', exercises: [{ templateId: 'A', title, restSeconds: 60, sets: [target, target, target] }] };
  const workouts = last.length ? [{ id: 'w', title: 'PUSH', startTime: new Date(now.getTime() - ago * 86_400_000).toISOString(), durationSeconds: 60, exercises: [{ title, templateId: 'A', sets: 3, details: last }] }] : [];
  return startRoutine(routine, [{ id: 'A', type: 'weight_reps' }], { workouts } as Parameters<typeof startRoutine>[2], now);
}
const advise = (...args: Parameters<typeof begin>) => { const advice = adviseLoad(begin(...args).exercises[0], now); return advice && [advice.move, advice.weight]; };

test('sobe quando todas as séries chegam ao topo da meta', () => {
  assert.deepEqual(advise([8, 12], [set(20, 15, null, 'warmup'), set(60, 12), set(60, 12), set(60, 12, 8)]), ['up', 62.5]);
  assert.deepEqual(advise([8, 12], [set(24, 12), set(24, 12), set(24, 12)], { title: 'Bench Press (Dumbbell)' }), ['up', 26]);
});
test('mantém no meio da meta, no limite do esforço ou quando o próximo peso é um salto grande', () => {
  assert.deepEqual(advise([8, 12], [set(60, 12), set(60, 10), set(60, 9)]), ['keep', 60]);
  assert.deepEqual(advise([8, 12], [set(60, 12), set(60, 12), set(60, 12, 10)]), ['keep', 60]);
  assert.deepEqual(advise([8, 12], [set(12, 12), set(12, 12), set(12, 12)], { title: 'Lateral Raise (Dumbbell)' }), ['keep', 12]);
  assert.deepEqual(advise([8, 12], [set(60, 12), set(55, 12), set(50, 12)]), ['keep', 60], 'só uma série na carga maior');
});
test('baixa quando a primeira série fica abaixo da meta, menos se sobrou força', () => {
  assert.deepEqual(advise([8, 12], [set(60, 6), set(60, 5), set(60, 5, 9.5)]), ['down', 57.5]);
  assert.deepEqual(advise([8, 12], [set(60, 6), set(60, 6), set(60, 6, 7)]), ['keep', 60]);
});
test('sem meta, só fala se houver nota de esforço', () => {
  assert.equal(advise(null, [set(60, 10), set(60, 10)]), null);
  assert.deepEqual(advise(null, [set(60, 10), set(60, 10, 7)]), ['up', 62.5]);
  assert.deepEqual(advise(null, [set(60, 10), set(60, 10, 8.5)]), ['keep', 60]);
});
test('não sugere sem base: primeira vez, assistido, série feita ou muito tempo parado', () => {
  assert.equal(advise([8, 12], []), null);
  assert.equal(advise([8, 12], [set(60, 12)], { title: 'Pull Up (Assisted)' }), null);
  assert.deepEqual(advise([8, 12], [set(60, 12), set(60, 12), set(60, 12)], { ago: 40 }), ['keep', 60]);
  const started = toggleSet(begin([8, 12], [set(60, 12), set(60, 12), set(60, 12)]), 0, 0);
  assert.equal(adviseLoad(started.exercises[0], now), null);
});
test('usar a carga muda as séries e as preparatórias', () => {
  const live = begin([8, 12], [set(60, 12)]);
  const ready = { ...live, exercises: [withShares({ ...live.exercises[0], sets: [live.exercises[0].sets[0], ...live.exercises[0].sets] }, [80])] };
  assert.deepEqual(applyLoad(ready, 0, 100).exercises[0].sets.map(({ weight }) => weight), ['80', '100', '100', '100']);
});
test('recorde só com histórico e só quando passa a marca', () => {
  const best = bestOf({ sessions: [{ workoutId: 'b', workoutTitle: '', startTime: '2026-12-12T12:00:00.000Z', details: [set(60, 10), set(62.5, 5)] }, { workoutId: 'a', workoutTitle: '', startTime: '2026-12-01T12:00:00.000Z', details: [set(100, 1, null, 'warmup'), set(62.5, 5)] }] });
  assert.deepEqual([best?.set.weightKg, best?.date], [62.5, '2026-12-01']);
  const lift = (weight: string, reps: string) => {
    const live = begin([5, 8], [set(60, 8)]);
    const sets = live.exercises[0].sets.map((entry) => ({ ...entry, weight, reps }));
    return { ...toggleSet({ ...live, exercises: [{ ...live.exercises[0], sets }] }, 0, 0).exercises[0], best };
  };
  assert.equal(recordOf(lift('62,5', '5')), null);
  assert.equal(recordOf(lift('62,5', '6'))?.now, '62,5 kg × 6');
  assert.equal(recordOf(lift('65', '3'))?.before, '62,5 kg × 5');
  assert.equal(recordOf({ ...lift('65', '3'), best: null }), null);
  assert.equal(recordOf({ ...lift('65', '3'), best: undefined }), null);
  assert.equal(bestOf({ sessions: [{ workoutId: 'a', workoutTitle: '', startTime: '2026-12-01T12:00:00.000Z', details: [set(null, 12)] }] })?.set.reps, 12);
});

test('quem treina até a falha de propósito sobe a carga ao chegar ao topo', () => {
  const { exercises: [exercise] } = begin([8, 12], [set(60, 12), set(60, 12), set(60, 12, 10)]);
  const failing = { ...exercise, sets: exercise.sets.map((entry) => ({ ...entry, hint: TO_FAILURE })) };
  assert.deepEqual([adviseLoad(exercise, now)?.move, adviseLoad(failing, now)?.move], ['keep', 'up']);
});
test('com back-off e sem nota nas séries pesadas, não manda subir', () => {
  assert.deepEqual(advise([8, 12], [set(60, 12), set(60, 12), set(45, 15, 10, 'backoff')]), ['keep', 60]);
  assert.deepEqual(advise([8, 12], [set(60, 12), set(60, 12, 8), set(45, 15, 10, 'backoff')]), ['up', 62.5]);
});

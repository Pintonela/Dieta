import assert from 'node:assert/strict';
import test from 'node:test';

import { applyLoad, BEFORE_FAILURE, hintOf, startRoutine, swapExercise, toggleSet, withShares, type LiveWorkout } from '../src/domain/live-workout.ts';
import { adviseLoad, bestOf, recordOf } from '../src/domain/load-advice.ts';
import type { Routine } from '../src/domain/training.ts';
import { shape, TO_FAILURE } from '../src/domain/workout-plan.ts';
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
test('carga leve sobe depois de passar bem do topo, e uma série só não basta', () => {
  const dumbbell = { title: 'Lateral Raise (Dumbbell)' };
  assert.deepEqual(advise([8, 12], [set(12, 15), set(12, 15), set(12, 15)], dumbbell), ['up', 14]);
  assert.deepEqual(advise([5, 9], [set(20, 12), set(20, 12), set(20, 12, 10)]), ['up', 22.5]);
  assert.deepEqual(advise([5, 9], [set(100, 9)]), ['keep', 100]);
  assert.match(adviseLoad(begin([5, 9], [set(100, 9)]).exercises[0], now)!.why, /1 de 3/);
});
test('a volta de uma pausa e a queda grande baixam de verdade', () => {
  const all = [set(100, 9), set(100, 9), set(100, 9)];
  assert.deepEqual([22, 70, 180].map((ago) => advise([5, 9], all, { ago })), [['down', 90], ['down', 80], ['down', 70]]);
  assert.deepEqual(advise([5, 9], [set(100, 2), set(100, 2), set(100, 2)]), ['down', 92.5]);
});
test('trocar no meio do treino mantém a meta e a semana leve; aparelho de ajuda não manda subir', () => {
  const live = begin([5, 9], [set(100, 9)]);
  const swapped = swapExercise({ ...live, exercises: [{ ...live.exercises[0], light: true }] }, 0, { id: 'B', title: 'Chest Press', type: 'weight_reps' }, null).exercises[0];
  assert.deepEqual([swapped.light, swapped.sets.map(({ goal }) => goal)], [true, [[5, 9], [5, 9], [5, 9]]]);
  assert.equal(advise([5, 9], [set(40, 9), set(40, 9), set(40, 9)], { title: 'Graviton' }), null);
});
test('sem meta, só fala se houver nota de esforço', () => {
  assert.equal(advise(null, [set(60, 10), set(60, 10)]), null);
  assert.deepEqual(advise(null, [set(60, 10), set(60, 10, 7)]), ['up', 62.5]);
  assert.deepEqual(advise(null, [set(60, 10), set(60, 10, 8.5)]), ['keep', 60]);
});
test('não sugere sem base: primeira vez, assistido, série feita ou muito tempo parado', () => {
  assert.equal(advise([8, 12], []), null);
  assert.equal(advise([8, 12], [set(60, 12)], { title: 'Pull Up (Assisted)' }), null);
  assert.deepEqual(advise([8, 12], [set(60, 12), set(60, 12), set(60, 12)], { ago: 40 }), ['down', 55]);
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

test('a semana leve não esconde a volta depois de meses parado', () => {
  const live = begin([8, 12], [set(100, 12), set(100, 12), set(100, 12)], { ago: 150 });
  assert.deepEqual([adviseLoad({ ...live.exercises[0], light: true }, now)!.move, adviseLoad({ ...live.exercises[0], light: true }, now)!.weight], ['down', 70]);
});
test('trocar por barra livre não leva o "até a falha" junto', () => {
  const live = begin([8, 12], [], { title: 'Leg Press' });
  const failing = { ...live, exercises: [{ ...live.exercises[0], sets: live.exercises[0].sets.map((entry) => ({ ...entry, hint: TO_FAILURE })) }] };
  const hint = (title: string) => swapExercise(failing, 0, { id: 'B', title, type: 'weight_reps' }, null).exercises[0].sets[0].hint;
  assert.ok(!hint('Barbell Back Squat').includes(TO_FAILURE));
  assert.ok(hint('Leg Extension (Machine)').includes(TO_FAILURE));
});

test('barra W, T e levantamentos olímpicos também não levam o "até a falha"', () => {
  const live = begin([8, 12], [], { title: 'Leg Press' });
  const failing = { ...live, exercises: [{ ...live.exercises[0], sets: live.exercises[0].sets.map((entry) => ({ ...entry, hint: TO_FAILURE })) }] };
  for (const title of ['Barbell Hack Squat', 'EZ Bar JM Press', 'T Bar Row', 'Trap Bar Jump', 'Power Clean', 'Snatch', 'Kettlebell Snatch']) {
    assert.ok(!swapExercise(failing, 0, { id: 'B', title, type: 'weight_reps' }, null).exercises[0].sets[0].hint.includes(TO_FAILURE), title);
  }
});

test('nenhum exercício livre perigoso manda ir até a falha: treino montado, back-off, carga estimada e tipo "até a falha"', () => {
  const answers = { level: 'iniciante', purpose: 'hipertrofia', senior: false } as any;
  const effort = (title: string) => shape('musculacao', 'quadriceps', { id: 'aberta:x', title, type: 'weight_reps', steps: [] } as any, answers).effort;
  for (const title of ['Goblet Squat', 'Dumbbell Hip Thrust', 'Dumbbell Squat', 'Barbell Curl', 'Dumbbell Bench Press', 'Incline Bench Press (Dumbbell)', 'Seated Dumbbell Shoulder Press', 'Arnold Press']) assert.equal(effort(title), BEFORE_FAILURE, title);
  for (const title of ['Leg Extension (Machine)', 'Chest Press (Machine)', 'Dumbbell Curl']) assert.equal(effort(title), TO_FAILURE, title);
  const live = (title: string) => ({ title, sets: [], last: [] }) as any;
  const set = { type: 'normal', hint: 'Meta.', weight: '', reps: '' };
  for (const extra of [{ type: 'backoff', cut: 20 }, { guess: true, hint: '' }, { type: 'failure' }]) {
    assert.ok(hintOf(live('Barbell Back Squat'), { ...set, ...extra } as any).includes(BEFORE_FAILURE), JSON.stringify(extra));
    assert.ok(!hintOf(live('Leg Extension (Machine)'), { ...set, ...extra } as any).includes(BEFORE_FAILURE));
  }
  assert.match(hintOf(live('Barbell Back Squat'), { ...set, guess: true } as any), /estimada.*Meta\./);
});

test('quem tem reserva maior no treino não recebe uma menor no back-off', () => {
  const senior = 'Pare quando ainda sairiam 2 a 3 repetições (esforço de 7 a 8, de 0 a 10).';
  const live = { title: 'Barbell Back Squat', sets: [], last: [] } as any;
  for (const extra of [{ type: 'backoff', cut: 20 }, { type: 'failure' }]) {
    const said = hintOf(live, { type: 'normal', hint: senior, weight: '', reps: '', ...extra } as any);
    assert.ok(said.includes(senior) && !said.includes(BEFORE_FAILURE), said);
  }
});

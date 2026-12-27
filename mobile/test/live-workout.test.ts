import assert from 'node:assert/strict';
import test from 'node:test';

import * as live from '../src/domain/live-workout.ts';
import type { Routine } from '../src/domain/training.ts';
import { setNames, type Training } from '../src/domain/workouts.ts';

const start = new Date('2026-12-24T10:00:00.000Z');
const blank = { weightKg: null, reps: null, distanceMeters: null, durationSeconds: null };
const target = (extra = {}) => ({ type: 'normal' as const, ...blank, repsFrom: null, repsTo: null, ...extra });
const routine: Routine = { id: 'r', title: 'PUSH', exercises: [
  { templateId: 'BENCH', title: 'Bench Press (Barbell)', restSeconds: 60, sets: [target({ type: 'warmup', weightKg: 20, reps: 15 }), target({ weightKg: 60, repsFrom: 8, repsTo: 12 })] },
  { templateId: 'PLANK', title: 'Plank', restSeconds: null, sets: [target({ durationSeconds: 60 })] },
  { templateId: null, title: 'Sem código', restSeconds: null, sets: null },
] };
const training = { workouts: [{ id: 'w', title: 'PUSH', startTime: '2026-12-20T10:00:00.000Z', durationSeconds: 60, exercises: [
  { title: 'Bench Press (Barbell)', templateId: 'BENCH', sets: 2, details: [{ type: 'warmup', ...blank, weightKg: 20, reps: 12, rpe: null }, { type: 'normal', ...blank, weightKg: 57.5, reps: 9, rpe: null }] }] }] } as Pick<Training, 'workouts'>;
const begin = () => live.startRoutine(routine, [{ id: 'BENCH', type: 'weight_reps' }], training, start);

test('começa pela rotina e completa o que falta com a última vez', () => {
  const workout = begin();
  assert.deepEqual(workout.exercises.map(({ title, fields, restSeconds }) => [title, fields, restSeconds]), [['Bench Press (Barbell)', ['weight', 'reps'], 60], ['Plank', ['duration'], 90]]);
  assert.deepEqual(workout.exercises[0].sets.map(({ weight, reps, hint }) => [weight, reps, hint]), [['20', '15', ''], ['60', '9', 'Meta: 8 a 12 repetições']]);
  const unknown = live.startRoutine(routine, [], null, start);
  assert.deepEqual([unknown.exercises[0].sets[1].reps, unknown.exercises[0].fields], ['', ['weight', 'reps']], 'sem última vez, fica vazio');
  assert.throws(() => live.startRoutine({ ...routine, exercises: [] }, [], null), /não tem exercícios/);
});

test('marcar a série começa o descanso, e a última não', () => {
  let workout = live.toggleSet(begin(), 0, 0, 1000);
  assert.equal(workout.restUntil, 61_000);
  assert.deepEqual([live.restLeft(workout, 1000), live.restLeft(workout, 60_500), live.restLeft(workout, 90_000)], [60, 1, 0]);
  assert.equal(live.restLeft(live.changeRest(workout, 15, 1000), 1000), 75);
  assert.equal(live.changeRest(workout, -90, 1000).restUntil, null);
  assert.equal(live.toggleSet(workout, 0, 0, 5000).restUntil, 61_000, 'desmarcar não reinicia');
  assert.equal(live.currentExercise(workout), 0);
  workout = live.toggleSet(workout, 0, 1, 2000);
  assert.equal(live.currentExercise(workout), 1);
  assert.equal(live.toggleSet(workout, 1, 0, 3000).restUntil, null);
  assert.equal(live.toggleSet(live.setRest(begin(), 0, 0), 0, 0, 1000).restUntil, null, 'descanso desligado');
});

test('séries: mudar, somar, tirar e recusar o que não é número', () => {
  let workout = live.stepField(begin(), 0, 1, 'weight', 1);
  assert.equal(workout.exercises[0].sets[1].weight, '62,5');
  assert.equal(live.stepField(live.setField(workout, 0, 1, 'reps', ''), 0, 1, 'reps', -1).exercises[0].sets[1].reps, '0');
  workout = live.addSet(workout, 0);
  assert.deepEqual([workout.exercises[0].sets.length, workout.exercises[0].sets[2].weight, workout.exercises[0].sets[2].done], [3, '62,5', false]);
  assert.equal(live.removeSet(workout, 0, 0).exercises[0].sets.length, 2);
  for (const reps of ['', '0', '8,5', 'oito']) assert.throws(() => live.toggleSet(live.setField(workout, 0, 1, 'reps', reps), 0, 1), /repeti/i);
  assert.throws(() => live.toggleSet(live.setField(workout, 0, 1, 'weight', '1.000,5'), 0, 1), /peso/);
  assert.equal(live.setField(live.toggleSet(workout, 0, 0), 0, 0, 'reps', '3').exercises[0].sets[0].done, false, 'mudar desmarca');
});

test('trocar o exercício guarda as séries já feitas no antigo', () => {
  const picked = { id: 'DUMB', title: 'Bench Press (Dumbbell)', type: 'weight_reps' };
  assert.deepEqual(live.swapExercise(begin(), 0, picked, null).exercises.map(({ title, sets }) => [title, sets.length]), [['Bench Press (Dumbbell)', 2], ['Plank', 1]]);
  const half = live.swapExercise(live.toggleSet(begin(), 0, 0), 0, picked, training);
  assert.deepEqual(half.exercises.map(({ title, sets }) => [title, sets.length]), [['Bench Press (Barbell)', 1], ['Bench Press (Dumbbell)', 1], ['Plank', 1]]);
  assert.equal(half.exercises[1].sets[0].weight, '', 'a carga do outro exercício não é copiada');
  assert.equal(live.addExercise(live.startEmpty(start), picked, null).exercises[0].sets.length, 3);
});

test('só o que foi feito é guardado, com o mesmo fim em cada tentativa', () => {
  assert.throws(() => live.finish(begin()), /pelo menos uma série/);
  const end = start.getTime() + 45 * 60_000;
  const done = live.finish(live.toggleSet(begin(), 0, 1), end);
  assert.deepEqual(live.payloadOf(done), { title: 'PUSH', startTime: start.toISOString(), endTime: new Date(end).toISOString(),
    exercises: [{ templateId: 'BENCH', title: done.exercises[0].title, sets: [{ type: 'normal', weightKg: 60, reps: 9, distanceMeters: null, durationSeconds: null }] }] });
  assert.equal(live.elapsedSeconds(live.changeDuration(done, -5, end), end), 40 * 60);
  assert.equal(live.elapsedSeconds(live.changeDuration(done, 5, end), end), 45 * 60, 'não termina no futuro');
  assert.equal(live.elapsedSeconds(live.finish(live.toggleSet(begin(), 0, 1), start.getTime() + 40 * 3_600_000), 0), 86_400);
  assert.deepEqual([live.clock(65), live.clock(3725)], ['1:05', '1:02:05']);
});

test('o treino guardado no aparelho volta igual, e conteúdo estragado é ignorado', () => {
  const workout = begin();
  assert.deepEqual(live.parseLive(JSON.stringify(workout)), workout);
  for (const content of [null, '', '{', '{"version":1}', '{"version":1,"startedAt":"x","exercises":[]}', JSON.stringify({ ...workout, exercises: [{}] })]) assert.equal(live.parseLive(content), null);
});

test('o esforço vale para a última série de trabalho e é guardado inteiro', () => {
  let now = live.addExercise(live.startEmpty(start), { id: 'ABC', title: 'Teste', type: 'weight_reps' }, null);
  for (const set of [0, 1, 2]) now = live.toggleSet(live.setField(now, 0, set, 'reps', '8'), 0, set);
  assert.ok(live.asksEffort(now.exercises[0]));
  const sent = (effort: number | null) => live.payloadOf(live.finish(live.setEffort(now, 0, effort), start.getTime() + 3_600_000)).exercises[0].sets.map((set) => ('rpe' in set ? set.rpe : null));
  assert.deepEqual([sent(8.5), sent(5), sent(null)], [[null, null, 8.5], [null, null, 5], [null, null, null]]);
  const undone = live.toggleSet(live.setEffort(now, 0, 9), 0, 2);
  assert.equal(undone.exercises[0].effort, undefined);
  assert.ok(!live.asksEffort(undone.exercises[0]));
});

test('o aquecimento não herda a carga cheia, e a distância antiga não vira a de hoje', () => {
  const target = { weightKg: null, reps: null, distanceMeters: null, durationSeconds: null, repsFrom: 8, repsTo: 12 };
  const done = (type: 'normal' | 'warmup', weightKg: number | null, rest = {}) => ({ type, weightKg, reps: 8, distanceMeters: null, durationSeconds: null, rpe: null, ...rest });
  const before = (details: ReturnType<typeof done>[]) => ({ workouts: [{ id: 'w', title: 'A', startTime: '2026-12-20T10:00:00Z', exercises: [{ templateId: 'X', title: 'X', sets: details.length, details }] }] }) as unknown as Parameters<typeof live.startRoutine>[2];
  const routine = { id: 'r', title: 'R', exercises: [{ templateId: 'X', title: 'X', restSeconds: 60, sets: [{ ...target, type: 'warmup' as const }, { ...target, type: 'normal' as const }, { ...target, type: 'normal' as const }] }] };
  const weights = (details: ReturnType<typeof done>[]) => live.startRoutine(routine, [{ id: 'X', type: 'weight_reps' }], before(details)).exercises[0].sets.map(({ weight }) => weight);
  assert.deepEqual(weights([done('normal', 80), done('normal', 82.5)]), ['', '80', '82,5']);
  assert.deepEqual(weights([done('warmup', 40), done('normal', 80)]), ['40', '80', '']);
  const run = { ...routine, exercises: [{ ...routine.exercises[0], sets: [{ ...target, repsFrom: null, repsTo: null, durationSeconds: 180, type: 'normal' as const }] }] };
  const [set] = live.startRoutine(run, [{ id: 'X', type: 'distance_duration' }], before([done('normal', null, { reps: null, distanceMeters: 5000, durationSeconds: 1800 })])).exercises[0].sets;
  assert.deepEqual([set.distance, set.duration], ['', '180']);
});

test('aquecimento e preparatórias seguem a carga da Série 1 até a pessoa escrever a dela', () => {
  const picked = { id: 'X', title: 'X', type: 'weight_reps' };
  const { addExercise, addLadder, finish, hintOf, lastOf, payloadOf, setField, startEmpty, swapExercise, takesLadder, toggleSet } = live;
  let now = addLadder(addExercise(startEmpty(), picked, null), 0, true);
  const weights = () => now.exercises[0].sets.map(({ weight }) => weight);
  assert.deepEqual(setNames(now.exercises[0].sets), ['Aquecimento', 'Preparatória 1', 'Preparatória 2', 'Preparatória 3', 'Série 1', 'Série 2', 'Série 3']);
  assert.match(hintOf(now.exercises[0], now.exercises[0].sets[1]), /60%.*Escreva a carga/);
  now = setField(now, 0, 4, 'weight', '100');
  assert.deepEqual(weights(), ['40', '60', '80', '92,5', '100', '', '']);
  now = setField(now, 0, 2, 'weight', '70');
  now = toggleSet(now, 0, 0, 0);
  assert.equal(now.restUntil, 45_000);
  now = setField(now, 0, 4, 'weight', '6');
  assert.deepEqual(weights().slice(0, 5), ['40', '4', '70', '5', '6']);
  assert.equal(takesLadder(now.exercises[0]), false);
  assert.equal(lastOf(now.exercises[0], 1), undefined);
  now = swapExercise(now, 0, { ...picked, id: 'Y', title: 'Y' }, null);
  assert.deepEqual(setNames(now.exercises[1].sets), ['Preparatória 1', 'Preparatória 2', 'Preparatória 3', 'Série 1', 'Série 2', 'Série 3']);
  now = setField(now, 1, 3, 'weight', '50');
  now = finish(toggleSet(now, 1, 0));
  assert.deepEqual(payloadOf(now).exercises[1].sets.map(({ type, weightKg, reps }) => [type, weightKg, reps]), [['warmup', 30, 3]]);
});

const set = (extra = {}) => ({ type: 'normal' as const, done: false, hint: '', weight: '', reps: '', distance: '', duration: '', ...extra });
const one = (sets: live.LiveSet[], extra: Partial<live.LiveExercise> = {}): live.LiveWorkout => ({ ...live.startEmpty(start), exercises: [{ templateId: 'A', title: 'Bench Press (Barbell)', fields: ['weight', 'reps'], restSeconds: 60, last: [], sets, ...extra }] });

test('back-off: a carga cai conforme a experiência, só aparece depois de duas pesadas e é salva com o tipo dela', () => {
  assert.deepEqual(['iniciante', 'intermediário', 'avançado', null].map(live.backoffCut), [30, 25, 20, 30]);
  const heavy = set({ weight: '100', reps: '8' });
  let workout = one([heavy, heavy, heavy]);
  assert.equal(live.offersBackoff(workout.exercises[0], 2), false, 'nenhuma feita ainda');
  workout = live.toggleSet(live.toggleSet(workout, 0, 0), 0, 1);
  assert.equal(live.offersBackoff(workout.exercises[0], 2), true);
  const soft = live.toBackoff(workout, 0, 2, 30);
  assert.deepEqual([soft.exercises[0].sets[2].type, soft.exercises[0].sets[2].weight], ['backoff', '70']);
  assert.deepEqual(setNames(soft.exercises[0].sets), ['Série 1', 'Série 2', 'Série 3 · Back-off']);
  assert.match(live.hintOf(soft.exercises[0], soft.exercises[0].sets[2]), /30% mais leve/);
  assert.equal(live.setKind(soft, 0, 2, 'normal').exercises[0].sets[2].weight, '100', 'desfazer devolve a carga');
  assert.equal(live.applyLoad(soft, 0, 80).exercises[0].sets[2].weight, '55', 'a carga nova acompanha');
  assert.deepEqual(live.payloadOf(live.finish(live.toggleSet(soft, 0, 2))).exercises[0].sets.map(({ type }) => type), ['normal', 'normal', 'backoff']);
  assert.throws(() => live.toBackoff(one([set()]), 0, 0, 30), /carga das séries pesadas/);
});

test('cada série aceita a própria nota de esforço, e a última segue com o cartão dela', () => {
  let workout = live.toggleSet(one([set({ weight: '50', reps: '10' }), set({ weight: '50', reps: '10' })]), 0, 0);
  assert.equal(live.pendingEffort(workout.exercises[0]), 0);
  workout = live.rateSet(workout, 0, 0, 8);
  assert.equal(live.pendingEffort(workout.exercises[0]), -1);
  workout = live.setEffort(live.toggleSet(workout, 0, 1), 0, 9);
  assert.equal(live.pendingEffort(workout.exercises[0]), -1, 'a última pergunta no cartão');
  assert.deepEqual(live.payloadOf(live.finish(workout)).exercises[0].sets.map((entry) => 'rpe' in entry && entry.rpe), [8, 9]);
  assert.equal(live.toggleSet(workout, 0, 0).exercises[0].sets[0].rpe, undefined, 'corrigir a série pede a nota de novo');
  assert.equal(live.addSet(workout, 0).exercises[0].sets[2].rpe, undefined);
});

test('exercício novo: o esforço da preparatória calcula a próxima carga e a válida', () => {
  const fresh = () => live.addLadder(one([set({ reps: '10', goal: [8, 12] }), set({ reps: '10', goal: [8, 12] })]), 0, false);
  let workout = live.toggleSet(live.setField(fresh(), 0, 0, 'weight', '40'), 0, 0);
  assert.equal(live.pendingEffort(workout.exercises[0]), 0);
  // Muito leve: sobe 20% na próxima preparatória, sem chutar a válida.
  workout = live.rateSet(workout, 0, 0, 5);
  assert.deepEqual(workout.exercises[0].sets.map(({ weight }) => weight), ['40', '47,5', '', '', '']);
  workout = live.toggleSet(workout, 0, 1);
  workout = live.setField(live.toggleSet(workout, 0, 1), 0, 1, 'reps', '6');
  workout = live.rateSet(live.toggleSet(workout, 0, 1), 0, 1, 7);
  const [, , third, first, second] = workout.exercises[0].sets;
  assert.deepEqual([first.weight, first.guess, second.weight], ['37,5', true, '37,5'], 'difícil na preparatória: a válida fica abaixo');
  assert.ok(Number(third.weight.replace(',', '.')) <= Number(first.weight.replace(',', '.')), 'a preparatória nunca passa da válida');
  // A pessoa manda: carga escrita por ela não é trocada.
  const typedByHand = live.setField(live.toggleSet(live.setField(fresh(), 0, 0, 'weight', '40'), 0, 0), 0, 3, 'weight', '60');
  assert.equal(live.rateSet(typedByHand, 0, 0, 7).exercises[0].sets[3].weight, '60');
  // Com histórico, a preparatória não pergunta nem estima.
  const known = live.toggleSet(live.setField(live.addLadder(one([set({ reps: '10' })], { last: [{ type: 'normal', ...blank, weightKg: 80, reps: 8, rpe: null }] }), 0, false), 0, 0, 'weight', '40'), 0, 0);
  assert.equal(live.pendingEffort(known.exercises[0]), -1);
});

test('volume do treino: séries e carga por músculo, sem aquecimento nem ajuda da máquina', () => {
  const done = (extra: object) => set({ done: true, reps: '10', ...extra });
  const workout = one([done({ type: 'warmup', weight: '20' }), done({ weight: '50' }), done({ weight: '40' })]);
  workout.exercises.push({ ...workout.exercises[0], templateId: 'B', title: 'Pull Up (Assisted)', sets: [done({ weight: '30' })] }, { ...workout.exercises[0], templateId: 'C', title: 'Sem músculo', sets: [done({ weight: '10' })] });
  const volume = live.volumeOf(workout, ({ templateId }) => ({ A: 'chest', B: 'lats' })[templateId as 'A' | 'B'] ?? null);
  assert.deepEqual(volume, { rows: [{ muscle: 'chest', sets: 2, load: 900 }, { muscle: 'lats', sets: 1, load: 0 }], unknown: 1, sets: 4, load: 1000 });
});

test('a back-off da última vez não vira a carga da série pesada, e o exercício assistido fica fora da conta', () => {
  const sets = [target({ repsFrom: 8, repsTo: 12 }), target({ repsFrom: 8, repsTo: 12 }), target({ repsFrom: 8, repsTo: 12 })];
  const did = (type: 'normal' | 'backoff', weightKg: number, reps: number) => ({ type, ...blank, weightKg, reps, rpe: null });
  const before = { workouts: [{ id: 'w', title: 'A', startTime: '2026-12-20T10:00:00.000Z', durationSeconds: 60, exercises: [{ title: 'Row', templateId: 'ROW', sets: 3, details: [did('normal', 80, 12), did('normal', 80, 12), did('backoff', 60, 15)] }] }] } as Pick<Training, 'workouts'>;
  const [exercise] = live.startRoutine({ id: 'r', title: 'A', exercises: [{ templateId: 'ROW', title: 'Row', restSeconds: 60, sets }] }, [], before, start).exercises;
  assert.deepEqual(exercise.sets.map(({ type, weight }) => [type, weight]), [['normal', '80'], ['normal', '80'], ['normal', '80']]);
  assert.equal(live.lastOf(exercise, 2), undefined);
  const help = one([set({ weight: '30', reps: '8', done: true }), set({ weight: '30', reps: '8', done: true }), set({ weight: '30', reps: '8' })], { title: 'Pull Up (Assisted)' });
  assert.equal(live.offersBackoff(help.exercises[0], 2), false);
  assert.throws(() => live.toBackoff(help, 0, 2, 30), /ajuda da máquina/);
});

test('o anel do descanso sabe o total e a back-off leve cai na faixa', () => {
  const live0 = { ...one([set({ weight: '14', reps: '8' }), set({ weight: '14', reps: '8' }), set({ weight: '14', reps: '8' })]), restUntil: start.getTime() + 60_000, restTotal: 60 };
  assert.equal(live.changeRest(live0, 15, start.getTime()).restTotal, 75);
  assert.equal(live.changeRest(live0, -15, start.getTime()).restTotal, 60);
  assert.equal(live.toBackoff(live0, 0, 2, 20).exercises[0].sets[2].weight, '11');
});

test('treino esquecido aberto termina perto da última série', () => {
  const at = (hours: number) => start.getTime() + hours * 3_600_000;
  const done = live.toggleSet(begin(), 0, 1, at(1));
  const late = live.finish(done, at(13));
  assert.equal(live.elapsedSeconds(late, 0), 65 * 60);
  assert.equal(live.forgotten(late), true);
  const normal = live.finish(done, at(1.2));
  assert.equal(live.elapsedSeconds(normal, 0), 72 * 60);
  assert.equal(live.forgotten(normal), false);
});

test('série marcada no dia seguinte não estica o treino esquecido', () => {
  const at = (hours: number) => start.getTime() + hours * 3_600_000;
  const first = live.toggleSet(begin(), 0, 0, at(1));
  const next = live.toggleSet(first, 0, 1, at(13));
  assert.equal(live.elapsedSeconds(live.finish(next, at(13)), 0), 65 * 60);
});

test('o envio que chega atrasado só apaga o treino que foi enviado', () => {
  const sent = live.finish(live.toggleSet(begin(), 0, 0, start.getTime() + 60_000), start.getTime() + 600_000);
  assert.equal(live.sameWorkout(sent, sent), true);
  assert.equal(live.sameWorkout(live.reopen(sent), sent), false);
  const more = live.finish(live.toggleSet(live.reopen(sent), 0, 1, start.getTime() + 660_000), start.getTime() + 720_000);
  assert.equal(live.sameWorkout(more, sent), false);
  assert.equal(live.sameWorkout(null, sent), false);
});

test('a duração pode ser digitada, sem passar de agora', () => {
  const at = (hours: number) => start.getTime() + hours * 3_600_000;
  const done = live.finish(live.toggleSet(begin(), 0, 0, at(0.2)), at(3));
  assert.equal(live.elapsedSeconds(live.setDuration(done, 160, at(3)), 0), 160 * 60);
  assert.equal(live.elapsedSeconds(live.setDuration(done, 999, at(3)), 0), 180 * 60);
});

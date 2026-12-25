import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { AREAS, blockText, CARE_WARNING, careExercises, cares, parseCare, readCare, understand, type Area, type Care } from '../src/domain/body-care.ts';
import { readLibrary } from '../src/domain/exercise-library.ts';
import { asksFeeling, currentExercise, feltWorse, toggleSet } from '../src/domain/live-workout.ts';
import { buildWeekPrompt, planProgram, prefill, readWeek, type WeekAnswers } from '../src/domain/training-program.ts';
import { allowedKinds, FOCUSES, minutesOf, PLACES, planByRules, readPlan, startPlan, withCare, type Answers } from '../src/domain/workout-plan.ts';

const library = readLibrary(JSON.parse(readFileSync(new URL('../src/data/exercise-library.json', import.meta.url), 'utf8')));
const tools = { library, links: new Map() };
const care = (...areas: Area[]): Care => ({ areas, paused: [] });
const base: Answers = { purpose: 'hipertrofia', kinds: ['musculacao'], focus: 'corpo', place: 'academia', level: 'intermediário', minutes: 60, activity: '', care: care('joelho') };

test('toda sequência existe na lista, é por tempo, e tem estudo ou diz que não há', () => {
  for (const { value, before, after, avoid, study } of AREAS) {
    for (const id of [...before, ...after]) assert.equal(library.find((entry) => entry.id === `aberta:${id}`)?.type, 'duration', id);
    for (const id of avoid) assert.ok(library.some((entry) => entry.id === `aberta:${id}`), `${value} ${id}`);
    assert.ok(![...before, ...after].some((id) => avoid.includes(id)), value);
    assert.ok(value === 'outro' ? study === null : /^\d{8}$/.test(study!.pmid), value);
  }
});

test('o treino ganha a sequência antes e depois e perde o que irrita, em todo foco e lugar', () => {
  const problems: string[] = [];
  for (const { value: area, avoid } of AREAS) for (const { value: focus } of FOCUSES) for (const { value: place } of PLACES) for (const minutes of [30, 60]) {
    const plan = planByRules({ ...base, care: care(area), focus, place, minutes }, tools);
    const name = [area, focus, place, minutes].join(' ');
    const list = plan.exercises.map(({ libraryId }) => libraryId.slice(7));
    if (list.some((id) => avoid.includes(id))) problems.push(`${name}: irrita`);
    if (new Set(list).size !== list.length) problems.push(`${name}: repetido`);
    if (!plan.exercises.some(({ kind }) => kind === 'musculacao')) problems.push(`${name}: sem musculação`);
    if (area !== 'outro' && (!plan.exercises[0].care || !plan.exercises.at(-1)!.care)) problems.push(`${name}: sem sequência`);
    if (minutesOf(plan.exercises) > minutes * 1.3 + 2) problems.push(`${name}: ${minutesOf(plan.exercises)} min`);
    if (!cares(plan.answers.care)) problems.push(`${name}: sem aviso`);
  }
  assert.deepEqual(problems, []);
});

test('com área sensível não há salto, corrida nem série até a falha', () => {
  assert.deepEqual(allowedKinds(['potencia', 'musculacao'], care('canelite')), ['musculacao']);
  assert.equal(withCare({ ...base, activity: 'running', place: 'nada', care: care('canelite') }).activity, 'walking');
  assert.equal(withCare({ ...base, activity: 'treadmill-running', care: care('joelho') }).activity, 'stationary-bike');
  assert.equal(withCare({ ...base, activity: 'running', care: care('pescoco') }).activity, 'running');
  assert.match(planByRules(base, tools).exercises.find(({ kind }) => kind === 'musculacao')!.effort, /2 a 3/);
});

test('a semana também leva os cuidados, e a escolha da IA não mexe neles', () => {
  const week: WeekAnswers = { purpose: 'hipertrofia', days: prefill('cima_baixo', 4), extras: [], volume: 'certo', place: 'academia', level: 'intermediário', minutes: 60, activity: '', care: care('ombro', 'lombar') };
  const plans = planProgram(week, tools);
  const codes = [...buildWeekPrompt(plans, tools, []).matchAll(/^(E\d+) \| ([^|]+) \| ([^|]+) \| movimento/gm)];
  const treinos = plans.map(({ exercises }) => exercises.filter(({ kind }) => kind === 'musculacao').map(({ title }) => codes.find((entry) => entry[3] === title)![1]));
  const read = readWeek(JSON.stringify({ treinos }), plans, tools, []);
  assert.ok('plans' in read, JSON.stringify(read));
  for (const { exercises } of read.plans) assert.ok(exercises[0].care && exercises.at(-1)!.care && exercises.filter((entry) => entry.care).length >= 6);
});

test('entende o texto, e a IA pode somar um alerta mas nunca tirar', () => {
  assert.deepEqual(understand('Tenho canelite e meu ombro tem rotação interna').areas, ['canelite', 'ombro']);
  assert.deepEqual(understand('Desgaste no quadril e hérnia de disco').areas, ['quadril', 'outro']);
  assert.deepEqual(understand('quero treinar costas e peito'), { areas: [], signs: [] });
  const text = 'dor no peito quando subo escada';
  assert.deepEqual(readCare('{"areas":["joelho","inventada"],"sinais":[]}', text), { areas: ['joelho'], signs: ['peito'] });
  assert.deepEqual(readCare('não sei', text).signs, ['peito']);
  assert.match(blockText(['peito'])!, /192/);
  assert.match(blockText(['inchaco'])!, /médico/);
  assert.equal(blockText([]), null);
});

test('piorou: para o treino, tira o resto da sequência e ela não volta sozinha', () => {
  let live = startPlan(planByRules({ ...base, care: care('joelho', 'pescoco') }, tools), null);
  const index = live.exercises.findIndex((exercise) => exercise.care === 'joelho');
  live = toggleSet(live, index, 0);
  assert.ok(asksFeeling(live.exercises[index]));
  const before = live.exercises.filter((exercise) => exercise.care === 'pescoco').length;
  const worse = feltWorse(live, index);
  assert.equal(worse.worse, 'joelho');
  assert.equal(worse.exercises.filter((exercise) => exercise.care === 'joelho').length, 1);
  assert.equal(worse.exercises.filter((exercise) => exercise.care === 'pescoco').length, before);
  assert.ok(currentExercise(worse) >= 0);
  const paused: Care = { areas: ['joelho'], paused: ['joelho'] };
  assert.equal(careExercises(paused, 'before').length, 0);
  assert.ok(!planByRules({ ...base, care: paused }, tools).exercises.some(({ libraryId }) => libraryId === 'aberta:hack-squat'));
});

test('o aviso diz que é recomendação e a quem procurar', () => {
  assert.match(CARE_WARNING, /recomendação.*médico ou fisioterapeuta/);
  for (const file of ['workout-plan-view', 'week-builder', 'body-care']) assert.match(readFileSync(new URL(`../src/components/${file}.tsx`, import.meta.url), 'utf8'), /<CareWarning \/>/, file);
});

test('dor num exercício comum também para o treino e guarda só as séries feitas', () => {
  let live = startPlan(planByRules(base, tools), null);
  const index = live.exercises.findIndex((exercise) => !exercise.care);
  assert.equal(feltWorse(live, index).exercises.length, live.exercises.length - 1);
  live = { ...live, exercises: live.exercises.map((exercise, position) => (position === index ? { ...exercise, sets: exercise.sets.map((set, at) => ({ ...set, done: at === 0 })) } : exercise)) };
  const worse = feltWorse(live, index);
  assert.equal(worse.worse, 'geral');
  assert.equal(worse.exercises[index].sets.length, 1);
  assert.equal(worse.exercises[index].effort, null);
});

test('lê o que foi guardado e ignora o que não conhece', () => {
  assert.deepEqual(parseCare('{"areas":["joelho","x"],"worse":{"joelho":"2026-12-24","y":"z"}}'), { areas: ['joelho'], worse: { joelho: '2026-12-24' } });
  assert.deepEqual(parseCare('{'), { areas: [], worse: {} });
});

test('com algo incomodando, nem as regras nem a IA pedem poucas repetições pesadas', () => {
  const heavy: Answers = { ...base, purpose: 'forca', care: care('outro') };
  const lifts = (answers: Answers) => planByRules(answers, tools).exercises.filter(({ kind }) => kind === 'musculacao').flatMap(({ sets }) => sets.filter(({ warmup, reps }) => !warmup && reps).map(({ reps }) => reps![0]));
  assert.ok(Math.min(...lifts(heavy)) >= 8);
  assert.equal(Math.min(...lifts({ ...heavy, care: undefined })), 3);
  const answer = JSON.stringify({ exercicios: [{ id: 'E1', series: 3, min: 3, max: 5, descanso: 120 }], motivo: '' });
  assert.match(JSON.stringify(readPlan(answer, heavy, tools, [])), /carga alta demais/);
});

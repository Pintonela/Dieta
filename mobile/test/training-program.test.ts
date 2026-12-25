import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { beatsOf, cardioForm, CARDIO_MAX, CARDIO_MIN, ZONES } from '../src/domain/cardio.ts';
import { readLibrary } from '../src/domain/exercise-library.ts';
import { backToBack, buildWeekPrompt, DAY_COUNTS, planProgram, prefill, readWeek, ROTATIONS, spreadWeek, suggestDays, suggestRotation, weekNotes, weeklySets, type WeekAnswers } from '../src/domain/training-program.ts';
import { FOCUSES, groupPlans, keepPlan, keepWeek, minutesOf, patternOf, PLACES, swapInPlan } from '../src/domain/workout-plan.ts';

const tools = { library: readLibrary(JSON.parse(readFileSync(new URL('../src/data/exercise-library.json', import.meta.url), 'utf8'))), links: new Map() };
const base: WeekAnswers = { purpose: 'hipertrofia', days: prefill('cima_baixo', 4), extras: [], volume: 'certo', place: 'academia', level: 'intermediário', minutes: 60, activity: '', rest: null };
const setsOf = (week: WeekAnswers) => Object.fromEntries(weeklySets(planProgram(week, tools)).map(({ muscle, sets }) => [muscle, sets]));

test('toda divisão, quantidade de dias, lugar, nível e tempo cabe e não repete exercício no dia', () => {
  const problems: string[] = [];
  for (const { value } of ROTATIONS) for (const count of DAY_COUNTS) for (const { value: place } of PLACES) for (const level of ['iniciante', 'avançado']) for (const minutes of [30, 60, 90]) for (const rest of [null, 180]) {
    const plans = planProgram({ ...base, days: prefill(value, count), place, level, minutes, rest }, tools);
    if (plans.length !== count) problems.push('faltou treino');
    for (const plan of plans) {
      const name = [value, count, place, level, minutes, rest, plan.title].join(' ');
      if (!plan.exercises.length) problems.push(`${name}: vazio`);
      if (new Set(plan.exercises.map(({ libraryId }) => libraryId)).size !== plan.exercises.length) problems.push(`${name}: repetido`);
      if (minutesOf(plan.exercises) > minutes * 1.05 + 1) problems.push(`${name}: ${minutesOf(plan.exercises)} min`);
    }
  }
  assert.deepEqual(problems, []);
});

test('com tempo, os músculos grandes ficam com 10 a 12 séries na semana', () => {
  for (const [rotation, count, level] of [['cima_baixo', 4, 'intermediário'], ['ppl', 6, 'avançado'], ['corpo', 3, 'iniciante']] as const) {
    const sets = setsOf({ ...base, days: prefill(rotation, count), level, minutes: 90 });
    for (const muscle of ['chest', 'lats', 'quadriceps', 'hamstrings']) assert.ok(sets[muscle] >= 10 && sets[muscle] <= 12, `${rotation} ${muscle} ${sets[muscle]}`);
  }
});

test('com pouco tempo, os músculos grandes vêm antes dos pequenos', () => {
  const sets = setsOf({ ...base, days: prefill('corpo', 3), minutes: 45 });
  for (const muscle of ['chest', 'lats', 'quadriceps', 'hamstrings', 'shoulders']) assert.ok(sets[muscle] >= 9, `${muscle} ${sets[muscle]}`);
});

test('avisa o que não coube, o que falta e o que só aparece uma vez', () => {
  const short = { ...base, days: prefill('corpo', 2), minutes: 30 };
  assert.match(weekNotes(planProgram(short, tools)).join(' '), /Não coube tudo/);
  const upper: WeekAnswers = { ...base, days: ['cima', 'cima'] };
  assert.match(weekNotes(planProgram(upper, tools)).join(' '), /não treina .*quadríceps/i);
  const once: WeekAnswers = { ...base, days: prefill('abcde', 5) };
  assert.match(weekNotes(planProgram(once, tools)).join(' '), /Só uma vez/);
});

test('respeita a escolha de cada dia, o descanso e os extras', () => {
  const plans = planProgram({ ...base, days: ['empurrar', 'posterior'], rest: 120, extras: ['mobilidade', 'endurance'], activity: 'running' }, tools);
  assert.deepEqual(plans.map(({ title }) => title), ['Treino 1: Empurrar', 'Treino 2: Posterior e glúteos']);
  for (const { exercises } of plans) {
    assert.equal(exercises[0].kind, 'mobilidade');
    assert.equal(exercises.at(-1)!.kind, 'endurance');
    for (const { kind, rest, sets } of exercises) if (kind === 'musculacao' && sets[0].reps) assert.equal(rest, 120);
  }
  assert.throws(() => planProgram({ ...base, minutes: 20, extras: ['mobilidade', 'potencia', 'alongamento'] }, tools), /não sobra tempo/);
  assert.throws(() => planProgram({ ...base, days: [] }, tools));
});

test('quem não sabe montar recebe uma divisão simples; toda opção de dia tem treino', () => {
  assert.equal(suggestRotation(3, 'avançado'), 'corpo');
  assert.equal(suggestRotation(6, 'iniciante'), 'cima_baixo');
  for (const { value } of FOCUSES) assert.ok(planProgram({ ...base, days: [value] }, tools)[0].exercises.length >= 2, value);
});

test('a IA só escolhe dentro da vaga: séries e músculos não mudam', () => {
  const plans = planProgram(base, tools);
  const { sources } = plans[0];
  const codes = [...buildWeekPrompt(plans, tools, sources).matchAll(/^(E\d+) \| ([^|]+) \| ([^|]+) \| movimento: .+$/gm)].map(([, code, , title]) => ({ code, title }));
  const treinos = plans.map(({ exercises }) => exercises.map(({ title }) => codes.find((entry) => entry.title === title)!.code));
  const good = readWeek(JSON.stringify({ treinos, motivo: 'Boa [Fonte 1]. Falsa [Fonte 99].' }), plans, tools, sources);
  assert.ok('plans' in good, JSON.stringify(good));
  assert.deepEqual(weeklySets(good.plans), weeklySets(plans));
  assert.doesNotMatch(good.plans[0].rationale, /99/);
  const swapped = treinos.map((list) => [...list].reverse());
  for (const wrong of [swapped, treinos.slice(1), treinos.map((list) => list.slice(1)), treinos.map((list) => list.map(() => list[0]))]) assert.ok('error' in readWeek(JSON.stringify({ treinos: wrong }), plans, tools, sources));
  assert.ok('error' in readWeek('oi', plans, tools, sources));
});

test('trocar exercício na semana mantém as séries, e a semana é guardada junta', () => {
  const plans = planProgram(base, tools);
  const swapped = swapInPlan(plans[0], 0, tools)!;
  assert.deepEqual(weeklySets([swapped]), weeklySets([plans[0]]));
  const saved = keepPlan(keepWeek(keepWeek([], plans), plans), { ...plans[0], id: 'solto', week: undefined });
  const { single, weeks } = groupPlans(saved);
  assert.deepEqual([single.length, weeks.length, weeks[0].map(({ week }) => week!.place)], [1, 1, [0, 1, 2, 3]]);
});

test('a semana que o app escolhe sozinho treina todo músculo grande duas vezes, a partir de 2 dias', () => {
  for (const level of ['iniciante', 'intermediário', 'avançado']) for (const count of [2, 3, 4, 5, 6]) {
    const notes = weekNotes(planProgram({ ...base, level, minutes: 90, days: prefill(suggestRotation(count, level), count) }, tools)).join(' ');
    assert.doesNotMatch(notes, /Só uma vez|não treina/, `${level} ${count}`);
  }
});

const patternsOf = (exercises: { kind: string; libraryId: string }[]) => exercises.filter(({ kind }) => kind === 'musculacao').map(({ libraryId }) => patternOf(libraryId));
test('nenhum treino repete o mesmo movimento, e mulher não recebe três de empurrar', () => {
  const presses = ['supino', 'inclinado', 'fechado', 'desenvolvimento'];
  const problems: string[] = [];
  for (const female of [true, false]) for (const { value } of ROTATIONS) for (const count of DAY_COUNTS) for (const { value: place } of PLACES) for (const level of ['iniciante', 'avançado']) for (const highlight of [[], ['glutes', 'hamstrings']]) {
    for (const plan of planProgram({ ...base, days: prefill(value, count), place, level, minutes: 90, female, highlight }, tools)) {
      const found = patternsOf(plan.exercises);
      if (new Set(found).size !== found.length) problems.push(`${value} ${place} ${plan.title}: ${found}`);
      if (found.filter((name) => presses.includes(name)).length > (female ? 2 : 3)) problems.push(`${value} ${place} ${plan.title}: empurrar`);
    }
  }
  assert.deepEqual(problems, []);
});

test('a semana sugerida para mulher treina cada músculo grande duas vezes, sem empurrar e puxar separados', () => {
  for (const level of ['iniciante', 'avançado']) for (const count of [2, 3, 4, 5, 6]) {
    const days = suggestDays(count, level, true);
    assert.ok(!days.includes('empurrar') && !days.includes('puxar'));
    assert.doesNotMatch(weekNotes(planProgram({ ...base, level, days, female: true, minutes: 90 }, tools)).join(' '), /Só uma vez|não treina/, `${level} ${count}`);
  }
});

test('o que está em destaque ganha mais séries e aparece em pelo menos dois dias', () => {
  const find = (highlight: string[], muscle: string) => weeklySets(planProgram({ ...base, days: ['cima', 'pernas', 'cima'], highlight }, tools)).find((entry) => entry.muscle === muscle);
  const [plain, starred] = [find([], 'glutes'), find(['glutes'], 'glutes')!];
  assert.ok(starred.sets > (plain?.sets ?? 0) && starred.days >= 2 && starred.sets <= 16, JSON.stringify([plain, starred]));
});

test('dias de descanso separam os treinos, e o cardio fica entre os de musculação', () => {
  assert.deepEqual(spreadWeek(['corpo', 'corpo', 'corpo'], 2, true), ['corpo', 'cardio', 'corpo', null, 'corpo', 'cardio', null]);
  for (const strength of [1, 2, 3, 4, 5, 6]) for (let cardio = 0; cardio <= 7 - strength; cardio += 1) for (const spread of [true, false]) {
    const week = spreadWeek(Array(strength).fill('corpo'), cardio, spread);
    assert.deepEqual([week.length, week.filter((slot) => slot === 'corpo').length, week.filter((slot) => slot === 'cardio').length], [7, strength, cardio]);
    if (spread && strength <= 3) assert.deepEqual(backToBack(week), [], `${strength} ${cardio} ${week}`);
  }
  assert.deepEqual(backToBack(spreadWeek(['corpo', 'corpo'], 0, false)), [['seg', 'ter']]);
});

test('dia de cardio usa a zona e o tempo escolhidos, de 20 a 60 minutos', () => {
  for (const { zone } of ZONES) for (let minutes = CARDIO_MIN; minutes <= CARDIO_MAX; minutes += 5) {
    const { sets, rest } = cardioForm({ zone, minutes });
    assert.equal(sets.reduce((sum, { seconds }) => sum + seconds!, 0) + rest * (sets.length - 1), minutes * 60, `${zone} ${minutes}`);
    assert.ok(sets.every(({ seconds }) => seconds! >= 60));
  }
  const week: WeekAnswers = { ...base, days: ['corpo', 'cardio', 'corpo'], when: ['seg', 'qua', 'sex'], cardios: [null, { zone: 4, minutes: 30 }, null], activity: 'running' };
  const plans = planProgram(week, tools);
  assert.equal(plans[1].title, 'Treino 2: Cardio na zona 4, forte');
  assert.deepEqual([plans[1].exercises.length, plans.map(({ week }) => week!.day)], [1, ['seg', 'qua', 'sex']]);
  // A IA só recebe os dias com musculação, e o cardio continua no lugar.
  const codes = [...buildWeekPrompt(plans, tools, []).matchAll(/^(E\d+) \| [^|]+ \| ([^|]+) \| movimento/gm)];
  const treinos = [plans[0], plans[2]].map(({ exercises }) => exercises.map(({ title }) => codes.find(([, , name]) => name === title)![1]));
  const read = readWeek(JSON.stringify({ treinos }), plans, tools, []);
  assert.ok('plans' in read && read.plans[1].exercises[0].kind === 'endurance');
  // Com algo incomodando, a intensidade cai.
  const careful = planProgram({ ...week, care: { areas: ['joelho'], paused: [] } }, tools)[1];
  assert.match(careful.title, /zona 3/);
  for (const minutes of [15, 65]) assert.throws(() => planProgram({ ...week, cardios: [null, { zone: 2, minutes }, null] }, tools), /20 a 60/);
  assert.throws(() => planProgram({ ...week, activity: '' }, tools), /cardio/);
  assert.equal(planProgram({ ...week, days: ['cardio'], cardios: [{ zone: 2, minutes: 60 }] }, tools).length, 1);
  assert.equal(beatsOf(2, null), null);
  assert.deepEqual(beatsOf(2, 40), [108, 126]);
});

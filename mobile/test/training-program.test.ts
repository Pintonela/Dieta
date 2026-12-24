import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readLibrary } from '../src/domain/exercise-library.ts';
import { buildWeekPrompt, DAY_COUNTS, planProgram, prefill, readWeek, ROTATIONS, suggestRotation, weekNotes, weeklySets, type WeekAnswers } from '../src/domain/training-program.ts';
import { FOCUSES, groupPlans, keepPlan, keepWeek, minutesOf, PLACES, swapInPlan } from '../src/domain/workout-plan.ts';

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
  assert.throws(() => planProgram({ ...base, minutes: 20, extras: ['endurance'], activity: 'running' }, tools), /não sobra tempo/);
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
  const codes = [...buildWeekPrompt(plans, tools, sources).matchAll(/^(E\d+) \| ([^|]+) \| (.+)$/gm)].map(([, code, , title]) => ({ code, title }));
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

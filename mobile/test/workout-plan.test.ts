import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { COACH_IDEAS } from '../src/domain/coach-base.ts';
import { readLibrary } from '../src/domain/exercise-library.ts';
import { finish, outsideHevy, payloadOf, setField, toggleSet } from '../src/domain/live-workout.ts';
import { ACTIVITIES, buildPlanPrompt, describeSets, FOCUSES, keepPlan, KINDS, minutesOf, parsePlans, PLACES, planByRules, planSources, PURPOSES, readPlan, removeFromPlan, startPlan, swapInPlan, type Answers, type Links } from '../src/domain/workout-plan.ts';

const library = readLibrary(JSON.parse(readFileSync(new URL('../src/data/exercise-library.json', import.meta.url), 'utf8')));
const links: Links = new Map([['aberta:barbell-bench-press', { id: 'SUPINO', title: 'Bench Press (Barbell)', type: 'weight_reps', sessions: 9 }]]);
const tools = { library, links };
const base: Answers = { purpose: 'hipertrofia', kinds: ['mobilidade', 'musculacao'], focus: 'corpo', place: 'academia', level: 'intermediário', minutes: 60, activity: '' };

test('todo objetivo, foco, lugar, nível e tempo dá um treino com todas as partes e que cabe no tempo', () => {
  const problems: string[] = [];
  for (const { value: purpose, kinds } of PURPOSES) for (const { value: focus } of FOCUSES) for (const { value: place } of PLACES) for (const level of ['iniciante', 'avançado']) for (const minutes of [20, 45, 90]) {
    const plan = planByRules({ purpose, kinds, focus, place, level, minutes, activity: 'running' }, tools);
    const name = [purpose, focus, place, level, minutes].join(' ');
    if (kinds.some((kind) => !plan.exercises.some((exercise) => exercise.kind === kind))) problems.push(`${name}: falta parte`);
    if (new Set(plan.exercises.map(({ libraryId }) => libraryId)).size !== plan.exercises.length) problems.push(`${name}: repetido`);
    const total = minutesOf(plan.exercises);
    if (total > minutes * 1.3 + 2) problems.push(`${name}: ${total} min`);
  }
  assert.deepEqual(problems, []);
});

test('os exercícios fixos existem na lista e cada parte usa a categoria certa', () => {
  const category = { mobilidade: 'mobility', alongamento: 'stretching', potencia: 'plyometrics', musculacao: 'strength', endurance: 'cardio' };
  const raw = new Map((JSON.parse(readFileSync(new URL('../src/data/exercise-library.json', import.meta.url), 'utf8')) as { exercises: { id: string; category: string }[] }).exercises.map((entry) => [`aberta:${entry.id}`, entry.category]));
  for (const { value } of ACTIVITIES) assert.equal(raw.get(`aberta:${value}`), 'cardio', value);
  const source = readFileSync(new URL('../src/domain/workout-plan.ts', import.meta.url), 'utf8');
  for (const [, text] of source.matchAll(/ids\('([^']+)'\)/g)) for (const id of text.split(' ')) assert.ok(raw.has(`aberta:${id}`), id);
  for (const { value: focus } of FOCUSES) for (const exercise of planByRules({ ...base, focus, kinds: KINDS.map(({ value }) => value), activity: 'running', minutes: 90 }, tools).exercises) assert.equal(raw.get(exercise.libraryId), category[exercise.kind], exercise.libraryId);
});

test('prefere o que a pessoa já faz, mas não dá barra pesada a iniciante', () => {
  const chest = (level: string) => planByRules({ ...base, level }, tools).exercises.find(({ muscle }) => muscle === 'chest');
  assert.equal(chest('intermediário')?.id, 'SUPINO');
  assert.equal(chest('iniciante')?.libraryId, 'aberta:machine-chest-press');
});

test('tiros só para quem já treina; iniciante fica no ritmo de conversa', () => {
  const run = (level: string) => planByRules({ ...base, purpose: 'endurance', kinds: ['endurance'], activity: 'running', level, minutes: 40 }, tools).exercises[0];
  assert.equal(run('iniciante').sets.length, 1);
  assert.ok(run('avançado').sets.length > 3 && run('avançado').sets[0].warmup);
  assert.throws(() => planByRules({ ...base, kinds: ['endurance'], activity: '' }, tools), /cardio/);
});

const codes = (prompt: string) => [...prompt.matchAll(/^(E\d+) \| (\w+) \| ([^|\n]+)/gm)].map(([, code, kind, muscle]) => ({ code, kind, muscle }));
test('a proposta da IA só passa inteira e dentro dos limites', () => {
  const sources = planSources(base, { evidence: [], notes: [], library: null, failed: [] });
  assert.ok(sources.some(({ kind }) => kind === 'treinador') && sources.some(({ kind }) => kind === 'base'));
  const list = codes(buildPlanPrompt(base, tools, sources));
  const mobility = list.filter(({ kind }) => kind === 'mobilidade').slice(0, 3).map(({ code }) => ({ id: code, series: 1, min: 30, max: 40, descanso: 10 }));
  const strength = list.filter(({ kind, muscle }, index) => kind === 'musculacao' && list.findIndex((other) => other.muscle === muscle) === index).slice(0, 5).map(({ code }) => ({ id: code, series: 3, min: 8, max: 12, descanso: 90 }));
  const read = (exercicios: unknown[], motivo = 'Volume dividido [Fonte 1]. Inventado [Fonte 99].') => readPlan(`Aqui: ${JSON.stringify({ exercicios, motivo })}`, base, tools, sources);
  const good = read([...strength, ...mobility]);
  assert.ok('plan' in good, JSON.stringify(good));
  assert.equal(good.plan.exercises[0].kind, 'mobilidade');
  assert.match(good.plan.rationale, /Fonte 1/);
  assert.doesNotMatch(good.plan.rationale, /99/);
  const chest = list.filter(({ muscle }) => muscle.trim() === list.find(({ code }) => code === strength[1].id)!.muscle.trim()).map(({ code }) => ({ ...strength[1], id: code }));
  const bench = read([...mobility, ...strength.filter(({ id }) => id !== strength[1].id), ...chest]);
  assert.match('error' in bench ? bench.error : '', /repetiu demais/);
  const noLegs = read([...mobility, ...strength.slice(1)]);
  assert.match('error' in noLegs ? noLegs.error : '', /esqueceu/);
  for (const bad of [read(strength), read([...mobility, ...strength, { ...strength[0], id: 'E999' }]), read([...mobility, ...strength, strength[0]]), read([...mobility, ...strength.map((item) => ({ ...item, series: 40 }))]), read([...mobility, strength[0]]), readPlan('não sei', base, tools, sources)]) assert.ok('error' in bad);
});

test('trocar e remover mantêm o aquecimento só no primeiro exercício com carga', () => {
  const plan = planByRules(base, tools);
  const warm = (value: typeof plan) => value.exercises.filter(({ kind, sets }) => kind === 'musculacao' && sets.some(({ warmup }) => warmup)).length;
  const first = plan.exercises.findIndex(({ kind }) => kind === 'musculacao');
  const swapped = swapInPlan(plan, first, tools)!;
  assert.notEqual(swapped.exercises[first].libraryId, plan.exercises[first].libraryId);
  assert.deepEqual([warm(plan), warm(swapped), warm(removeFromPlan(plan, first))], [1, 1, 1]);
  assert.match(describeSets(plan.exercises[first]), /^3 × 6 a 12 repetições$/);
});

test('o treino começa com metas, e só o que existe no Hevy vai para lá', () => {
  let live = startPlan(planByRules(base, tools), null, new Date('2026-12-24T10:00:00Z'));
  const bench = live.exercises.findIndex(({ templateId }) => templateId === 'SUPINO');
  const last = live.exercises[bench].sets.length - 1;
  assert.match(live.exercises[bench].sets[last].hint, /6 a 12.*ainda sairiam/);
  live = toggleSet(live, 0, 0);
  const alone = finish(live, Date.parse('2026-12-24T11:00:00Z'));
  assert.equal(outsideHevy(alone).length, 1);
  assert.throws(() => payloadOf(alone, true));
  live = toggleSet(setField(live, bench, last, 'reps', '8'), bench, last);
  assert.deepEqual(payloadOf(finish(live, Date.parse('2026-12-24T11:00:00Z')), true).exercises.map(({ templateId }) => templateId), ['SUPINO']);
});

test('cardio pode ser marcado só com o tempo', () => {
  const live = startPlan(planByRules({ ...base, purpose: 'endurance', kinds: ['endurance'], activity: 'running', level: 'iniciante', minutes: 30 }, tools), null);
  assert.ok(toggleSet(live, 0, 0).exercises[0].sets[0].done);
  assert.throws(() => toggleSet(setField(live, 0, 0, 'duration', ''), 0, 0));
});

test('guarda e lê os treinos, ignorando o que não entende', () => {
  const plan = planByRules(base, tools);
  assert.equal(parsePlans(JSON.stringify([plan, { id: 'x' }])).length, 1);
  assert.deepEqual(parsePlans('{'), []);
  assert.equal(keepPlan(keepPlan([], plan), plan).length, 1);
});

test('toda ideia de treinador tem vídeo e o que os estudos dizem', () => {
  for (const { url, check, pmid } of COACH_IDEAS) assert.ok(url.startsWith('https://www.youtube.com/') && check && (pmid === null || /^\d{8}$/.test(pmid)));
});

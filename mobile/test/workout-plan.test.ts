import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { COACH_IDEAS } from '../src/domain/coach-base.ts';
import { readLibrary } from '../src/domain/exercise-library.ts';
import { finish, payloadOf, setField, toggleSet } from '../src/domain/live-workout.ts';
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

test('o primeiro exercício de cada músculo grande esquenta; o seguinte começa nas preparatórias', () => {
  const before = (minutes: number) => planByRules({ ...base, kinds: ['musculacao'], focus: 'empurrar', minutes }, tools).exercises.map(({ muscle, sets }) => `${muscle} ${sets.filter(({ warmup }) => warmup).map(({ share }) => share).join('/')}`);
  const long = before(90);
  assert.deepEqual(long.slice(0, 4), ['chest 40/60/80/92.5', 'shoulders 40/60/80/92.5', 'triceps ', 'chest 80']);
  assert.deepEqual(before(30).slice(0, 2), ['chest 40/80', 'shoulders 40/80']);
  const arms = planByRules({ ...base, kinds: ['musculacao'], focus: 'bracos', minutes: 60 }, tools).exercises;
  assert.equal(arms[0].sets[0].share, 40);
  const home = planByRules({ ...base, kinds: ['musculacao'], place: 'nada' }, tools).exercises;
  assert.ok(home.every(({ sets }) => sets.every(({ warmup }) => !warmup)));
});

test('as séries de antes usam a última carga e não inventam nada sem histórico', () => {
  const plan = planByRules({ ...base, kinds: ['musculacao'], focus: 'peito' }, tools);
  const done = (type: 'warmup' | 'normal', weightKg: number) => ({ type, weightKg, reps: 8, distanceMeters: null, durationSeconds: null, rpe: null });
  const past = { workouts: [{ id: 'a', startTime: '2026-12-20T10:00:00Z', title: 'A', durationSeconds: null, exercises: [{ title: 'Bench Press (Barbell)', templateId: 'SUPINO', sets: 2, details: [done('warmup', 20), done('normal', 80)] }] }] };
  const numbers = (live: ReturnType<typeof startPlan>) => live.exercises.find(({ templateId }) => templateId === 'SUPINO')!.sets.map(({ weight, reps }) => [weight, reps]);
  assert.deepEqual(numbers(startPlan(plan, past)).slice(0, 5), [['32,5', '6'], ['47,5', '3'], ['65', '1'], ['75', '1'], ['80', '8']]);
  assert.deepEqual(numbers(startPlan(plan, null)).slice(0, 4), [['', '6'], ['', '3'], ['', '1'], ['', '1']]);
});

test('trocar e remover refazem as séries de antes', () => {
  const plan = planByRules(base, tools);
  const warm = (value: typeof plan) => value.exercises.find(({ kind }) => kind === 'musculacao')!.sets.filter(({ warmup }) => warmup).length;
  const first = plan.exercises.findIndex(({ kind }) => kind === 'musculacao');
  const swapped = swapInPlan(plan, first, tools)!;
  assert.notEqual(swapped.exercises[first].libraryId, plan.exercises[first].libraryId);
  assert.deepEqual([warm(plan), warm(swapped), warm(removeFromPlan(plan, first))], [4, 4, 4]);
  assert.match(describeSets(plan.exercises[first]), /^3 × 5 a 9 repetições$/);
});

test('o treino começa com metas, e tudo o que foi feito é guardado', () => {
  let live = startPlan(planByRules(base, tools), null, new Date('2026-12-24T10:00:00Z'));
  const bench = live.exercises.findIndex(({ templateId }) => templateId === 'SUPINO');
  const last = live.exercises[bench].sets.length - 1;
  assert.match(live.exercises[bench].sets[last].hint, /[25] a [69].*(ainda sairiam|falha|reserva)/);
  assert.deepEqual([live.exercises[0].stretch, live.exercises[bench].stretch], [true, undefined]);
  live = toggleSet(live, 0, 0);
  const alone = finish(live, Date.parse('2026-12-24T11:00:00Z'));
  assert.match(payloadOf(alone).exercises[0].templateId, /^aberta:/);
  live = toggleSet(setField(live, bench, last, 'reps', '8'), bench, last);
  const both = payloadOf(finish(live, Date.parse('2026-12-24T11:00:00Z'))).exercises;
  assert.deepEqual([both.length, both[1].templateId], [2, 'SUPINO']);
  assert.ok(both.every(({ title }) => title));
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

test('toda ideia de treinador tem origem e o que os estudos dizem', () => {
  for (const { url, check, pmid } of COACH_IDEAS) assert.ok(/^https:\/\/(www\.youtube\.com|duduhaluch\.com\.br)\//.test(url) && check && (pmid === null || /^\d{8}$/.test(pmid)));
});

test('no treino avulso, a IA não recebe barra livre para iniciante nem baixa das repetições do nível', () => {
  for (const senior of [false, true]) {
    const beginner: Answers = { ...base, kinds: ['musculacao'], level: 'iniciante', senior };
    const prompt = buildPlanPrompt(beginner, tools, []);
    assert.doesNotMatch(prompt, /Barbell Back Squat|Barbell Bench Press|Barbell Romanian/);
    const codes = [...prompt.matchAll(/^(E\d+) \| musculacao/gm)].map(([, id]) => id);
    const answer = readPlan(JSON.stringify({ exercicios: codes.slice(0, 1).map((id) => ({ id, series: 3, min: 2, max: 4, descanso: 90 })) }), beginner, tools, []);
    assert.match(JSON.stringify(answer), /carga alta demais para o seu nível/);
  }
});

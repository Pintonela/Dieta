import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { beatsOf, cardioForm, CARDIO_MAX, CARDIO_MIN, ZONES } from '../src/domain/cardio.ts';
import { readLibrary } from '../src/domain/exercise-library.ts';
import { backToBack, buildWeekPrompt, DAY_COUNTS, highlightMuscles, planProgram, prefill, readWeek, ROTATIONS, splitCardio, spreadWeek, suggestDays, suggestRotation, weekNotes, weeklySets, type WeekAnswers } from '../src/domain/training-program.ts';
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
  // Glúteos e abdômen também precisam caber: os grandes ficam com pelo menos 80% das 10 séries, contando meia por remada nos dorsais.
  for (const muscle of ['chest', 'quadriceps', 'hamstrings']) assert.ok(sets[muscle] >= 8, `${muscle} ${sets[muscle]}`);
  assert.ok(sets.lats + (sets.upper_back ?? 0) / 2 >= 8, String(sets.lats));
  assert.ok(sets.glutes >= 4 && sets.abdominals >= 4, `${sets.glutes} ${sets.abdominals}`);
  // Os empurrões já trabalham os ombros: a conta direta deles é três quartos da dos outros.
  assert.ok(sets.shoulders >= 6, String(sets.shoulders));
});

test('avisa o que não coube, o que falta e o que só aparece uma vez', () => {
  const short = { ...base, days: prefill('corpo', 2), minutes: 30 };
  assert.match(weekNotes(planProgram(short, tools)).join(' '), /A semana ficou menor que a ideal/);
  const upper: WeekAnswers = { ...base, days: ['cima', 'cima'] };
  assert.match(weekNotes(planProgram(upper, tools)).join(' '), /não treina .*quadríceps/i);
  const once: WeekAnswers = { ...base, days: prefill('abcde', 5) };
  assert.match(weekNotes(planProgram(once, tools)).join(' '), /Só uma vez/);
});

test('a partir dos 60 anos: nada sem apoio numa perna só, e um minuto de equilíbrio com apoio', () => {
  const week: WeekAnswers = { ...base, purpose: 'saude', days: prefill('corpo', 2), minutes: 30, level: 'iniciante', place: 'nada' };
  const exercises = planProgram(week, tools, undefined, 68).flatMap((plan) => plan.exercises);
  const strength = exercises.filter(({ kind }) => kind === 'musculacao').map(({ libraryId }) => libraryId);
  assert.ok(strength.length > 0 && !strength.some((id) => /single-leg|split-squat|lunge|pike/.test(id)), strength.join());
  assert.match(exercises.find(({ libraryId }) => libraryId === 'aberta:single-leg-balance')!.effort, /cadeira ou parede/);
  assert.ok(!planProgram(week, tools, undefined, 40).some((plan) => plan.exercises.some(({ libraryId }) => libraryId === 'aberta:single-leg-balance')));
  // Sem peso em casa, não manda subir a carga.
  assert.doesNotMatch(planProgram(week, tools).flatMap(({ notes }) => notes).join(' '), /suba (um pouco a carga|o peso)/i);
});

test('nenhum exercício livre ou numa perna só vai até o limite', () => {
  for (const plan of planProgram({ ...base, days: prefill('corpo', 3) }, tools)) for (const { kind, effort } of plan.exercises) if (kind === 'musculacao') assert.doesNotMatch(effort, /sairiam 0/);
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
  for (const { value } of FOCUSES) assert.ok(planProgram({ ...base, days: [value, value] }, tools)[0].exercises.length >= 2, value);
  assert.throws(() => planProgram({ ...base, days: ['corpo'] }, tools), /de 2 a 6/);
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

test('a prioridade segue a ordem escolhida: mais séries para a primeira, e ela abre o treino', () => {
  assert.deepEqual(highlightMuscles(['ombros', 'costas', 'bracos']), ['shoulders', 'lats', 'upper_back', 'biceps', 'triceps']);
  for (const level of ['iniciante', 'intermediário']) for (const order of [['ombros', 'costas', 'bracos'], ['bracos', 'peito', 'ombros'], ['gluteos', 'posterior', 'quadriceps']]) {
    const plans = planProgram({ ...base, level, days: ['cima', 'pernas', 'cima', 'pernas'], minutes: 90, highlight: highlightMuscles(order) }, tools);
    const places = order.map((value) => highlightMuscles([value]));
    for (const plan of plans) {
      const seen = plan.exercises.filter(({ kind }) => kind === 'musculacao').map(({ muscle }) => { const at = places.findIndex((muscles) => muscles.includes(muscle!)); return at < 0 ? 9 : at; });
      assert.deepEqual(seen, [...seen].sort((a, b) => a - b), `${level} ${order} ${plan.title}: ${seen}`);
    }
  }
  const sets = (order: string[]) => Object.fromEntries(weeklySets(planProgram({ ...base, days: ['cima', 'pernas', 'cima', 'pernas'], minutes: 90, highlight: highlightMuscles(order) }, tools)).map(({ muscle, sets }) => [muscle, sets]));
  assert.ok(sets(['ombros', 'peito']).shoulders >= sets(['peito', 'ombros']).shoulders);
});

test('abdômen em prioridade ganha séries, mas não abre o treino', () => {
  for (const plan of planProgram({ ...base, highlight: highlightMuscles(['abdomen']) }, tools)) assert.notEqual(plan.exercises.find(({ kind }) => kind === 'musculacao')?.muscle, 'abdominals');
});

test('cardio em outro horário vira um treino próprio no mesmo dia', () => {
  const week: WeekAnswers = { ...base, extras: ['endurance'], activity: 'treadmill-incline-walk', cardio: { zone: 2, minutes: 30 }, days: ['cima', 'cardio', 'pernas'], when: ['seg', 'ter', 'qua'], cardios: [null, { zone: 3, minutes: 40 }, null] };
  const before = splitCardio(week, 'antes');
  assert.deepEqual([before.days, before.when, before.extras], [['cardio', 'cima', 'cardio', 'cardio', 'pernas'], ['seg', 'seg', 'ter', 'qua', 'qua'], []]);
  assert.deepEqual(splitCardio(week, 'depois').days, ['cima', 'cardio', 'cardio', 'pernas', 'cardio']);
  assert.equal(splitCardio(week, 'junto'), week);
  const plans = planProgram(before, tools);
  assert.deepEqual(plans.map(({ week }) => week?.day), ['seg', 'seg', 'ter', 'qua', 'qua']);
  assert.ok(plans[1].exercises.every(({ kind }) => kind !== 'endurance'));
  assert.match(weekNotes(plans).join(' '), /3 horas/);
  // Seis dias de musculação com cardio separado também cabem.
  assert.equal(planProgram(splitCardio({ ...week, days: prefill('ppl', 6), when: ['seg', 'ter', 'qua', 'qui', 'sex', 'sab'], cardios: undefined }, 'depois'), tools).length, 12);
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

test('iniciante vai até a falha onde é seguro; com 60 anos ou mais, ou com dor, guarda repetições', () => {
  const efforts = (week: Partial<WeekAnswers>, age: number | null = null) => planProgram({ ...base, days: prefill('corpo', 3), level: 'iniciante', ...week }, tools, undefined, age).flatMap(({ exercises }) => exercises).filter(({ kind, type }) => kind === 'musculacao' && type !== 'duration');
  const young = efforts({});
  assert.ok(young.some(({ effort }) => /0 na reserva/.test(effort)));
  for (const { libraryId, effort } of young) if (/barbell|lunge|split-squat|deadlift/.test(libraryId) && !/dumbbell-(bench|row|curl)/.test(libraryId)) assert.match(effort, /não vá até a falha/, libraryId);
  for (const list of [efforts({}, 68), efforts({ care: { areas: ['ombro'], paused: [] } }), efforts({ level: 'intermediário' })]) assert.ok(list.every(({ effort }) => !/0 na reserva/.test(effort)));
});

test('60 anos ou mais: de 2 a 5 dias de 30 minutos cabem, e mais dias não tiram séries', () => {
  const week = (count: number) => planProgram({ ...base, purpose: 'saude', level: 'iniciante', minutes: 30, place: 'nada', days: suggestDays(count, 'iniciante', true) }, tools, undefined, 68);
  const legs = [2, 3, 4, 5].map((count) => weeklySets(week(count)).find(({ muscle }) => muscle === 'quadriceps')!.sets);
  assert.ok(legs.every((sets, index) => sets >= 4 && (!index || sets >= legs[index - 1])), legs.join());
});

test('faixas de repetições: barra livre 2 a 6, máquinas e halteres 5 a 9, isolados 8 a 12', () => {
  const reps = new Map(planProgram({ ...base, days: ['empurrar', 'puxar', 'pernas', 'cima', 'pernas'], level: 'avançado', minutes: 90 }, tools).flatMap(({ exercises }) => exercises).map(({ libraryId, sets }) => [libraryId.slice(7), sets.at(-1)!.reps?.join('-')]));
  assert.deepEqual(['barbell-romanian-deadlift', 'leg-press', 'lat-pulldown', 'leg-extension', 'cable-curl'].map((id) => reps.get(id)), ['2-6', '5-9', '5-9', '8-12', '8-12']);
  for (const plan of planProgram({ ...base, days: prefill('corpo', 3), level: 'iniciante' }, tools)) for (const { kind, sets } of plan.exercises) if (kind === 'musculacao' && sets.at(-1)!.reps) assert.ok(sets.at(-1)!.reps![0] >= 5);
});

test('corpo inteiro tem cadeira extensora, e as costas alternam pegada aberta e fechada', () => {
  for (const level of ['iniciante', 'intermediário']) {
    const plans = planProgram({ ...base, days: prefill('corpo', 3), level, minutes: 60 }, tools);
    assert.ok(plans.every(({ exercises }) => exercises.some(({ libraryId }) => libraryId === 'aberta:leg-extension')), level);
    const used = plans.flatMap(({ exercises }) => exercises.map(({ libraryId }) => patternOf(libraryId)));
    for (const grip of ['puxada', 'puxada_fechada', 'remada', 'remada_fechada']) assert.ok(used.includes(grip), `${level} ${grip}`);
  }
  const back = planProgram({ ...base, days: ['costas', 'pernas'], minutes: 60 }, tools)[0].exercises.map(({ libraryId }) => patternOf(libraryId));
  for (const grip of ['puxada', 'puxada_fechada', 'remada', 'remada_fechada']) assert.ok(back.includes(grip), grip);
});

test('avisa quando a semana fica cheia demais', () => {
  const six = { ...base, days: prefill('ppl', 6), when: ['seg', 'ter', 'qua', 'qui', 'sex', 'sab'] as WeekAnswers['when'] };
  const plans = planProgram(splitCardio({ ...six, extras: ['endurance'], activity: 'treadmill-incline-walk', cardios: undefined }, 'depois'), tools);
  assert.match(weekNotes(plans).join(' '), /12 treinos na semana/);
  const full = plans.map((plan, index) => (index === plans.length - 1 ? { ...plan, week: { ...plan.week!, day: 'dom' as const } } : plan));
  assert.match(weekNotes(full).join(' '), /nenhum dia livre/);
  assert.doesNotMatch(weekNotes(planProgram(base, tools)).join(' '), /treinos na semana|dia livre/);
});

test('barra livre não vem depois de a prioridade já ter cansado o corpo', () => {
  const free = new Set(['aberta:barbell-back-squat', 'aberta:barbell-bench-press', 'aberta:barbell-romanian-deadlift', 'aberta:barbell-hip-thrust']);
  for (const highlight of [['posterior'], ['ombro_atras'], ['bracos'], ['ombros', 'costas', 'bracos']]) for (const age of [30, 68]) {
    const chosen = highlightMuscles(highlight);
    for (const { exercises } of planProgram({ ...base, days: prefill('corpo', 3), highlight: chosen, senior: age >= 60 } as WeekAnswers, tools, undefined, age)) {
      const start = exercises.findIndex(({ muscle }) => chosen.includes(muscle ?? ''));
      const late = exercises.filter(({ libraryId, muscle }, index) => start >= 0 && index > start && free.has(libraryId) && !chosen.includes(muscle ?? ''));
      assert.deepEqual(late.map(({ libraryId }) => libraryId), [], `${highlight} ${age}`);
    }
  }
});

test('treino de 30 minutos dá pelo menos uma série a cada músculo grande, e os ombros somam até 16', () => {
  for (const level of ['iniciante', 'avançado']) for (const order of [[], ['ombros', 'costas', 'bracos'], ['ombros', 'ombro_atras'], ['bracos', 'ombro_atras', 'panturrilhas']]) for (const minutes of [30, 60, 90]) for (const count of [2, 3, 5]) {
    const sets = setsOf({ ...base, days: prefill('corpo', count), level, minutes, volume: 'mais', highlight: highlightMuscles(order) });
    assert.ok((sets.shoulders ?? 0) + (sets.shoulders_back ?? 0) <= 16, `${level} ${order} ${minutes} ${count}`);
    if (minutes === 30) for (const muscle of ['chest', 'lats', 'quadriceps', 'hamstrings']) assert.ok(sets[muscle] >= 1, `${muscle}: ${level} ${order} ${count}`);
  }
});

test('com prioridade, em 45 e 60 minutos, nenhum músculo grande fica sem série na semana', () => {
  const missing: string[] = [];
  for (const [rotation, count] of [['corpo', 2], ['corpo', 3], ['cima_baixo', 4]] as const) for (const minutes of [45, 60]) for (const level of ['iniciante', 'avançado']) for (const purpose of ['forca', 'hipertrofia'] as const) for (const order of [['ombros', 'costas', 'bracos'], ['peito'], ['gluteos'], ['posterior', 'abdomen']]) {
    const sets = setsOf({ ...base, purpose, level, minutes, days: prefill(rotation, count), highlight: highlightMuscles(order) });
    for (const muscle of ['chest', 'lats', 'quadriceps', 'hamstrings', 'shoulders']) if (!sets[muscle]) missing.push(`${rotation} ${count}x${minutes} ${level} ${purpose} ${order}: ${muscle}`);
  }
  assert.deepEqual(missing, []);
});

test('a IA não recebe barra livre para montar o treino de iniciante, e trocar também não a oferece', () => {
  const plans = planProgram({ ...base, level: 'iniciante', days: prefill('corpo', 3) }, tools);
  assert.doesNotMatch(buildWeekPrompt(plans, tools, []), /Barbell (Back Squat|Bench Press|Romanian)|Back Squat \(Barbell\)|Bench Press \(Barbell\)/);
  const [plan] = plans;
  plan.exercises.forEach((exercise, index) => {
    if (exercise.kind !== 'musculacao') return;
    let now: typeof plan | null = plan;
    for (let step = 0; step < 6 && now; step += 1) {
      now = swapInPlan(now, index, tools);
      assert.doesNotMatch(now?.exercises[index].libraryId ?? '', /barbell-(back-squat|bench-press|romanian)/);
    }
  });
});

test('toda semana de 5 ou 6 dias tem musculação em todos os dias, e o ombro não passa de 16 séries', () => {
  const problems: string[] = [];
  for (const { value } of ROTATIONS) for (const count of [5, 6]) for (const purpose of ['saude', 'manutencao', 'hipertrofia'] as const) for (const volume of ['menos', 'certo'] as const) for (const level of ['iniciante', 'avançado']) for (const minutes of [30, 60]) {
    const plans = planProgram({ ...base, purpose, volume, level, minutes, days: prefill(value, count) }, tools);
    const name = [value, count, purpose, volume, level, minutes].join(' ');
    if (plans.some((plan) => !plan.exercises.some(({ kind }) => kind === 'musculacao'))) problems.push(`${name}: dia vazio`);
    const sets = Object.fromEntries(weeklySets(plans).map((entry) => [entry.muscle, entry.sets]));
    if ((sets.shoulders ?? 0) + (sets.shoulders_back ?? 0) > 16) problems.push(`${name}: ombro`);
  }
  assert.deepEqual(problems, []);
});

test('quatro dias iguais sem equipamento, aos 68 anos, não deixam um dia só com equilíbrio', () => {
  for (const focus of ['corpo', 'cima'] as const) for (const minutes of [45, 60]) {
    const plans = planProgram({ ...base, purpose: 'manutencao', place: 'nada', level: 'iniciante', minutes, days: Array(4).fill(focus) }, tools, undefined, 68);
    for (const plan of plans) assert.ok(plan.exercises.some(({ kind }) => kind === 'musculacao'), `${focus} ${minutes}: ${plan.title}`);
  }
});
test('a IA não devolve a barra livre que as regras tiraram depois da prioridade', () => {
  const plans = planProgram({ ...base, days: ['corpo', 'corpo', 'corpo'], minutes: 60, highlight: highlightMuscles(['ombros', 'costas']) }, tools);
  const codes = [...buildWeekPrompt(plans, tools, []).matchAll(/^(E\d+) \| (.+?) \| (.+?) \| movimento/gm)].map(([, code, muscle, title]) => ({ code, muscle, title }));
  const strength = plans.map((plan) => plan.exercises.filter(({ kind }) => kind === 'musculacao'));
  const code = (title: string) => codes.find((entry) => entry.title === title)!.code;
  const answer = strength.map((list) => list.map(({ title }) => code(title)));
  const heavy = codes.find(({ title }) => title === 'Barbell Back Squat')!;
  const at = strength[0].findIndex(({ muscle }) => muscle === 'quadriceps');
  answer[0][at] = heavy.code;
  const read = readWeek(JSON.stringify({ treinos: answer }), plans, tools, []);
  assert.ok('plans' in read, JSON.stringify(read).slice(0, 200));
  assert.ok(!read.plans[0].exercises.some(({ libraryId }) => libraryId === 'aberta:barbell-back-squat'));
});

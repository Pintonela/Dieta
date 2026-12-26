import assert from 'node:assert/strict';
import test from 'node:test';

import { answerExercise, answerToday, assertPlanFood, findChoices, findExercises, foodOf, pickChoice, problemOf, readReading, understand, wantedOption, writeByHand, type DraftItem, type Intent, type Mode } from '../src/domain/chat.ts';
import { searchFoods } from '../src/domain/diary.ts';
import { describeRequest, parseRequest, readWorkoutRequest } from '../src/domain/workout-request.ts';
import { parseCloudState } from '../src/domain/orbe-state.ts';

/** Quarta-feira. */
const now = new Date(2026, 11, 23, 12);
const TODAY = '2026-12-23';
const food = (name: string, key: string, grams: number, kcal: number, p = 10) => ({ name, key, qty: `${grams} g`, grams, kcal, p, c: 10, g: 1, f: 1 });
const state = (extra = {}) => parseCloudState(JSON.stringify({ state: { mealsByDay: { qua: [
  { id: 'cafe', title: 'Café da manhã', items: [food('Aveia em flocos', 'aveia', 50, 200), food('Morango', 'morango', 90, 30)] },
  { id: 'almoco', title: 'Almoço', items: [food('Peito de frango grelhado', 'frango', 150, 240, 48), food('Arroz branco cozido', 'arroz', 150, 190)] },
  { id: 'jantar', title: 'Jantar', items: [food('Peito de frango grelhado', 'frango', 120, 190, 38)] },
] }, checks: {}, checkDates: {}, measurements: [], ...extra } }), now);
const snapshot = state();
const empty = parseCloudState(JSON.stringify({ state: { mealsByDay: {}, checks: {}, checkDates: {}, measurements: [] } }), now);
const ask = (text: string, mode: Mode = null, on = snapshot) => understand(on, text, mode, now);
function itemsOf(intent: Intent): DraftItem[] {
  assert.equal(intent.kind, 'food', JSON.stringify(intent));
  return intent.kind === 'food' ? intent.items : [];
}
const eaten = (text: string, mode: Mode = null) => itemsOf(ask(text, mode, empty));
const brief = (text: string) => eaten(text).map(({ choice, byUnit, amount }) => [choice?.name ?? null, byUnit ? 'un' : 'g', amount]);

test('comida com quantidade vira rascunho com o nome da tabela', () => {
  assert.deepEqual(brief('comi 100g de arroz e 2 maçãs'), [['Arroz cozido', 'g', '100'], ['Maçã Fuji', 'un', '2']]);
  assert.deepEqual(brief('Hoje eu comi cento e vinte gramas de lentilha, uma maçã e meia banana'), [['Lentilha cozida', 'g', '120'], ['Maçã Fuji', 'un', '1'], ['Banana prata', 'un', '0,5']]);
  assert.deepEqual(brief('jantei macarrão 200 g com tomate 50g'), [['Macarrão cozido', 'g', '200'], ['Tomate', 'g', '50']]);
  assert.deepEqual(brief('comi 62,5 g de aveia no café da manhã'), [['Aveia em flocos', 'g', '62,5']]);
  assert.deepEqual(brief('comi dois pães franceses e meio, e tomate'), [['Pão francês', 'un', '2,5'], ['Tomate', 'g', '']]);
  assert.deepEqual(brief('comi meio pão francês'), [['Pão francês', 'un', '0,5']]);
  assert.deepEqual(brief('comi 0,5 kg de melancia'), [['Melancia', 'g', '500']]);
  const [apple] = eaten('comi 2 maçãs');
  assert.deepEqual([foodOf(apple, now).grams, foodOf(apple, now).qty], [260, '2 maçãs']);
});

test('sem quantidade, com medida caseira ou "um pouco", a quantidade é perguntada', () => {
  for (const text of ['comi lentilha', 'comi um pouco de lentilha', 'comi 2 conchas de lentilha', 'tomei 300 ml de lentilha']) {
    const [item] = eaten(text);
    assert.deepEqual([item.choice?.name, item.amount], ['Lentilha cozida', ''], text);
    assert.match(problemOf(item)!, /quantos gramas/, text);
  }
  assert.equal(eaten('comi 2 conchas de lentilha')[0].heard.measure, '2 conchas');
});

test('alimento fora da tabela ou ambíguo é perguntado, sem inventar calorias', () => {
  const [bread] = eaten('comi três pães de queijo');
  assert.deepEqual([bread.said, bread.choice, bread.options.length, bread.byHand], ['três pães de queijo', null, 0, true]);
  assert.equal(foodOf(bread, now).kcal, null);
  assert.deepEqual([foodOf({ ...bread, kcal: '270' }, now).kcal, foodOf({ ...bread, kcal: '270' }, now).p], [270, null]);
  const [chicken] = eaten('comi 100 g de frango');
  assert.equal(chicken.choice, null);
  assert.ok(chicken.options.length > 1);
  assert.match(problemOf(chicken)!, /Escolha/);
  assert.equal(foodOf(pickChoice(chicken, chicken.options[0]), now).grams, 100);
  assert.equal(problemOf(writeByHand(chicken)), null);
  // "Biscoito" não pode virar um cracker de queijo sem perguntar.
  assert.equal(findChoices(empty, 'biscoito').sure, null);
  assert.equal(findChoices(empty, 'pão de queijo').options.length, 0);
});

test('mistura com azeite não aparece na lista como alimento puro', () => {
  assert.ok(!searchFoods(empty, 'frango', 50).some(({ name }) => name === 'Frango'));
  assert.ok(!searchFoods(empty, 'aveia', 50).some(({ name }) => name === 'Aveia'));
});

test('o que está no plano de hoje pergunta de onde veio, para não somar duas vezes', () => {
  const [chicken] = itemsOf(ask('comi frango'));
  assert.deepEqual([chicken.planned.map(({ title }) => title), chicken.source], [['Almoço', 'Jantar'], null]);
  assert.match(problemOf(chicken)!, /plano/);
  assert.equal(problemOf({ ...chicken, source: 0 }), null);
  const marked = state({ checks: { 'qua:almoco:0': true, 'qua:jantar:0': true }, checkDates: { 'qua:almoco:0': TODAY, 'qua:jantar:0': TODAY } });
  assert.deepEqual(itemsOf(ask('comi frango', null, marked))[0].planned, []);
  const yesterday = ask('ontem comi 100 g de tomate');
  assert.deepEqual([yesterday.kind === 'food' && yesterday.date, itemsOf(yesterday)[0].choice?.name], ['2026-12-22', 'Tomate']);
  assert.throws(() => assertPlanFood(snapshot, TODAY, chicken.planned, new Date(2026, 11, 24, 0, 5)), /dia mudou/);
  assert.throws(() => assertPlanFood(empty, TODAY, chicken.planned, now), /dieta mudou/);
  assertPlanFood(snapshot, TODAY, chicken.planned, now);
});

test('refeição inteira é marcada no plano', () => {
  for (const text of ['almocei', 'comi o almoço', 'comi tudo do almoço']) {
    const meal = ask(text);
    assert.deepEqual([meal.kind, meal.kind === 'meal' && meal.foods.length], ['meal', 2], text);
  }
  assert.equal(ask('comi a ceia').kind, 'say');
  assert.equal(ask('almocei 100 g de tomate').kind, 'food');
});

test('troca usa as opções prontas, só do que está na dieta de hoje', () => {
  for (const text of ['não tenho frango, o que uso?', 'acabou o frango', 'Quero trocar o frango', 'frango']) {
    const swap = ask(text, text === 'frango' ? 'troca' : null);
    assert.equal(swap.kind, 'swap', text);
    if (swap.kind === 'swap') assert.deepEqual([swap.places.map(({ title }) => title), swap.places[0].options.length], [['Almoço', 'Jantar'], 3]);
  }
  const wanted = ask('trocar o arroz por macarrão');
  assert.equal(wanted.kind === 'swap' && wantedOption(wanted.places[0].options, wanted.wanted)?.name, 'Macarrão cozido');
  assert.match((ask('não tenho salmão') as { text: string }).text, /Não achei “salmão”/);
  assert.equal(ask('enjoei de arroz').kind, 'swap');
  assert.equal(ask('comi tomate no lugar do arroz').kind, 'food');
});

test('perguntas sobre os próprios dados são respondidas sem IA', () => {
  const partial = state({ checks: { 'qua:almoco:0': true }, checkDates: { 'qua:almoco:0': TODAY } });
  assert.equal((ask('quanto falta de proteína hoje?', null, partial) as { text: string }).text, 'Faltam 68 g de proteína. Comeu 48 de 116.');
  assert.match((ask('quantas calorias faltam?', null, partial) as { text: string }).text, /^Faltam 610 kcal\. Comeu 240 de 850\.$/);
  assert.match(answerToday(empty, ['protein'], now), /Não há dieta planejada/);
  const open = state({ diary: { [TODAY]: { extras: [{ id: 'x', name: 'Bolo', kcal: null }] } } });
  assert.match(answerToday(open, ['kcal'], now), /a conta pode mudar/);
  assert.match((ask('qual é o meu peso?', null, state({ diary: { '2026-12-20': { weight: 80.4 } } })) as { text: string }).text, /80,4 kg, de 20\/12\/2026/);
  assert.match((ask('quanto estou pesando') as { text: string }).text, /não há peso/);
  assert.equal(ask('quantos dias treinei essa semana?').kind, 'week');
  assert.equal(ask('qual foi minha última carga no supino?').kind, 'exercise');
});

test('dúvida geral, pedido de treino e o que não foi entendido', () => {
  for (const text of ['quanta proteína por dia para ganhar músculo?', 'posso comer ovo todo dia?', 'falta de proteína faz mal?', 'quantos treinos devo fazer por semana?', 'como aumentar a carga no supino?']) assert.equal(ask(text).kind, 'question', text);
  assert.equal(ask('creatina', 'duvida').kind, 'question');
  assert.deepEqual([ask('monta um treino de perna'), ask('quero montar minha dieta')], [{ kind: 'workout', request: { focus: 'pernas' } }, { kind: 'go', to: 'diet' }]);
  assert.equal(ask('hoje foi um dia puxado').kind, 'unknown');
  assert.equal(ask('2 maçãs e 100 g de tomate').kind, 'food');
  assert.equal(ask('ainda não comi nada').kind, 'say');
  assert.equal(ask('bebi água').kind, 'go');
  assert.equal(ask('   ').kind, 'say');
});

test('exercício é achado pelo nome em português, só entre os já feitos', () => {
  const list = ['Bench Press (Barbell)', 'Incline Bench Press (Dumbbell)', 'Lying Leg Curl (Machine)', 'Bicep Curl (Cable)'].map((title, index) => ({ id: String(index), title, sessions: 1, lastTime: `2026-12-0${index + 1}T10:00:00Z` }));
  const names = (text: string) => findExercises(list, text).map(({ title }) => title);
  assert.deepEqual(names('carga no supino com barra'), ['Bench Press (Barbell)']);
  assert.equal(names('recorde no supino').length, 2);
  assert.deepEqual([names('rosca'), names('flexora'), names('agachamento')], [['Bicep Curl (Cable)'], ['Lying Leg Curl (Machine)'], []]);
  const set = (weightKg: number) => [{ type: 'normal' as const, weightKg, reps: 8, distanceMeters: null, durationSeconds: null, rpe: null }];
  const text = answerExercise('Bench Press', { title: null, more: false, sessions: [{ workoutId: 'b', startTime: '2026-12-10T12:00:00Z', workoutTitle: '', details: set(70) }, { workoutId: 'a', startTime: '2026-12-01T12:00:00Z', workoutTitle: '', details: set(80) }] }, false);
  assert.match(text, /Última vez: 70 kg × 8, em 10\/12\/2026\.\nMaior marca: 80 kg × 8, em 01\/12\/2026\./);
});

test('a leitura da IA só vale no que está na frase', () => {
  const text = 'mandei ver em dois tomates depois da corrida';
  const read = (value: unknown) => readReading(empty, JSON.stringify(value), text, now);
  const good = itemsOf(read({ tipo: 'comida', itens: [{ nome: 'tomates', quantidade: 2, unidade: null }, { nome: 'picanha', quantidade: 300, unidade: 'g' }] })!);
  assert.deepEqual([good.length, good[0].choice?.name, good[0].heard.count, good[0].amount], [1, 'Tomate', 2, '']);
  assert.equal(itemsOf(read({ tipo: 'comida', itens: [{ nome: 'tomates', quantidade: 200, unidade: 'g' }] })!)[0].amount, '');
  assert.equal(read({ tipo: 'outro', itens: [] }), null);
  assert.equal(readReading(empty, 'não sei', text, now), null);
  assert.equal(read({ tipo: 'duvida' })?.kind, 'question');
});

test('o pedido de treino leva só o que foi dito, e trocar exercício não vira troca de comida', () => {
  const cases: [string, object][] = [
    ['monta um treino de peito de 40 minutos na academia', { focus: 'peito', minutes: 30, place: 'academia' }],
    ['quero um treino para ganhar massa, 1h e meia, corpo inteiro', { purpose: 'hipertrofia', focus: 'corpo', minutes: 90 }],
    ['cria um treino de peito e costas sem equipamento', { place: 'nada' }],
    ['faz um treino de cardio de meia hora', { purpose: 'endurance', minutes: 30 }],
    ['quero um treino', {}],
  ];
  for (const [text, request] of cases) {
    assert.deepEqual(readWorkoutRequest(text), request, text);
    assert.deepEqual(parseRequest(JSON.stringify(request)), request);
  }
  assert.deepEqual([parseRequest('{"minutes":7,"focus":"x"}'), parseRequest('{'), parseRequest('null')], [{}, {}, {}]);
  assert.equal(describeRequest({ focus: 'pernas', minutes: 45 }), 'Pernas · 45 minutos');
  for (const text of ['trocar o supino', 'quero trocar um exercício']) assert.equal(ask(text).kind, 'swapExercise', text);
});

test('o horário do treino não vira duração', () => {
  assert.equal(readWorkoutRequest('treino de peito às 7h').minutes, undefined);
  assert.equal(readWorkoutRequest('treino de peito às 7h30 por 45 minutos').minutes, 45);
  assert.equal(readWorkoutRequest('treino de peito de 1h30').minutes, 90);
});

test('outras formas de dizer a hora também não viram duração', () => {
  for (const text of ['treino 7h da manhã', 'treino amanhã 7h', 'treino umas 7h', 'treino até 8h', 'treino 1h da tarde']) assert.equal(readWorkoutRequest(text).minutes, undefined, text);
  assert.equal(readWorkoutRequest('chego 7h e tenho 45 min').minutes, 45);
  assert.equal(readWorkoutRequest('treino de 1h').minutes, 60);
  for (const said of ['amanhã 1h de treino', 'até 1 hora']) assert.equal(readWorkoutRequest(said).minutes, 60, said);
});

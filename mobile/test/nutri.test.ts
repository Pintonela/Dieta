import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { buildWriteScript } from '../src/data/cloud-write.ts';
import { parseCloudState } from '../src/domain/orbe-state.ts';
import { createDraft, draftChanges, freeDayKcal, mealSlots, mealsByRules, prepareDraft, proteinWeight, type NutriAnswers } from '../src/domain/nutri-draft.ts';
import { GOALS } from '../src/domain/goals.ts';
import { FOOD_LABELS, foodCatalog, onlySoyBlocksPowder, PEA_POWDER, readFoodRules } from '../src/domain/nutri-foods.ts';
import { parseLibrary, sourceLabel } from '../src/domain/nutri-library.ts';
import { draftWithModel } from '../src/domain/nutri-model.ts';

const file = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = file('../../dieta_evolu_o_recomposi_o_corporal.html');
const now = new Date(2026, 11, 23, 12);
const food = (name: string, key: string, grams: number) => ({ name, key, grams, qty: `${grams} g`, kcal: grams, p: 1, c: 1, g: 1 });
const assessment = (id: string, date: string, extra = {}) => ({ id, date, weight: 80, energy: { status: 'calculated', tmb: 1700, get: 2400 }, ...extra });
const sample = (measurements: unknown[] = [assessment('m-1', '2026-12-10')]): any => ({
  mealsByDay: {
    seg: [{ id: 'cafe', title: 'Meu café', time: '06:15', nota: 'fica', items: [food('Ovo', 'ovo', 120)] }, { id: 'almoco', title: 'Almoço', time: '12:30', items: [food('Arroz', 'arroz', 100)] },
      { id: 'lanche', title: 'Lanche', time: '16:00', items: [food('Maçã', 'maca', 130)] }, { id: 'jantar', title: 'Jantar', time: '20:00', items: [food('Frango', 'frango', 90)] }],
    ter: [],
  },
  checks: { 'seg:cafe:0': true, 'qua:cafe:0': true }, checkDates: { 'seg:cafe:0': '2026-12-21', 'qua:cafe:0': '2026-12-23' },
  macroDietBaseByDay: { seg: [1] }, priorityFoodsByDay: { seg: ['cafe:0'] }, measurements,
});
const read = (state: unknown) => parseCloudState(JSON.stringify({ state }), now);
const answers = (extra: Partial<NutriAnswers> = {}): NutriAnswers => ({ goal: 'recomposição corporal', mealCount: 4, preferences: '', restrictions: '', health: ['none'], removed: [], ...extra });
const keysOf = (draft: { meals: { items: { key?: string }[] }[] }) => draft.meals.flatMap((meal) => meal.items.map((item) => item.key!));

test('o núcleo e o catálogo são os do site', () => {
  assert.equal(file('../src/domain/nutri-core.mjs'), file('../../orbe-nutri-ai-core.mjs'));
  const labels = new Function(`${html.match(/const ORBE_NUTRI_FOOD_LABELS = \{[\s\S]*?\n    \};/)![0]} return ORBE_NUTRI_FOOD_LABELS;`)();
  assert.deepEqual(FOOD_LABELS, labels);
  assert.ok(foodCatalog().length > 15);
  assert.ok(foodCatalog().every(({ source, per100 }) => source && per100.kcal > 0));
});

test('a refeição livre entra só nos dias pedidos, com as calorias informadas', () => {
  const snapshot = read(sample());
  const draft = createDraft(snapshot, ['seg', 'ter'], answers());
  const free = { days: ['ter' as const], mealId: 'jantar', kcal: 900 };
  const [monday, tuesday] = draftChanges(draft, snapshot, free).map(({ meals }) => meals.find(({ id }) => id === 'jantar')!.items);
  assert.ok(monday.length > 1);
  assert.deepEqual([tuesday.length, tuesday[0].key, tuesday[0].kcal, tuesday[0].p], [1, 'refeed', 900, null]);
  const { replaced, total } = freeDayKcal(draft, free)!;
  assert.ok(replaced > 0 && Math.abs(total - (draft.total.kcal - replaced + 900)) < 1e-6);
  assert.equal(freeDayKcal(draft, { ...free, kcal: null }), null);
});

test('todo objetivo e número de refeições gera um rascunho dentro da faixa', () => {
  const snapshot = read(sample());
  const ranges: Record<string, [number, number]> = { emagrecimento: [0.8, 0.9], hipertrofia: [1, 1.08], 'ganho de massa muscular': [1, 1.08], 'recomposição corporal': [0.9, 1], manutenção: [0.95, 1.05] };
  for (const { value } of GOALS) {
    for (const mealCount of [3, 4, 5, 6]) {
      const draft = createDraft(snapshot, ['seg'], answers({ goal: value, mealCount }));
      const [min, max] = ranges[value];
      const nuts = draft.meals.flatMap((meal) => meal.items).filter(({ key }) => key === 'castanhaPara');
      assert.ok(nuts.length <= 1 && nuts.every(({ grams }) => grams! <= 10), 'castanha-do-pará tem limite por causa do selênio');
      assert.equal(draft.meals.length, mealCount);
      assert.ok(draft.total.kcal >= 2400 * min && draft.total.kcal <= 2400 * max, `${value} ${mealCount}: ${draft.total.kcal}`);
      assert.ok(draft.meals.every((meal) => meal.items.length && meal.items.every((item) => item.grams! > 0 && !/^0 /.test(item.qty!))));
      const { protein, carbs, fat, kcal } = draft.total;
      assert.ok(Math.abs(protein * 4 + carbs * 4 + fat * 9 - kcal) < 1e-6);
    }
  }
});

test('só a avaliação mais recente vale, sem m-init e sem completar com a antiga', () => {
  const recent = assessment('m-2', '2026-12-20', { weight: 70, energy: { status: 'calculated', tmb: 1600, get: 2200 } });
  const draft = createDraft(read(sample([assessment('m-1', '2026-01-01'), recent, assessment('m-init', '2026-12-22')])), ['seg'], answers());
  assert.deepEqual([draft.assessment.id, draft.assessment.date, draft.settings.assessmentDate], ['m-2', '2026-12-20', '2026-12-20']);
  const incomplete = sample([assessment('m-1', '2026-01-01'), { id: 'm-3', date: '2026-12-21', weight: 79 }]);
  assert.throws(() => createDraft(read(incomplete), ['seg'], answers()), /Avaliações antigas não são usadas/);
  assert.throws(() => createDraft(read(sample([assessment('m-init', '2026-12-22')])), ['seg'], answers()), /Não há avaliação/);
  assert.throws(() => createDraft(read(sample([assessment('m-1', '2026-12-10', { age: 16 })])), ['seg'], answers()), /são para adultos/);
});

test('restrições entendidas tiram o alimento; as outras impedem o rascunho', () => {
  const snapshot = read(sample());
  const cases: [string, string[]][] = [
    ['leite', ['iogurte', 'whey', 'chocolate']], ['Alergia grave a amendoim e nozes', ['amendoim', 'nozes', 'castanhaPara']], ['sem glúten', ['aveia', 'pao_frances', 'macarrao']],
    ['Alergias: peixe', ['tilapia', 'atumAgua']], ['não como frango, tomate', ['frango', 'tomate']], ['sou vegano', ['frango', 'tilapia', 'atumAgua', 'iogurte', 'whey']],
  ];
  for (const [restrictions, banned] of cases) {
    const rules = readFoodRules(restrictions, '');
    assert.deepEqual([rules.unknown, banned.filter((key) => !rules.excluded.has(key))], [[], []], restrictions);
    const used = keysOf(createDraft(snapshot, ['seg'], answers({ goal: 'emagrecimento', mealCount: 3, restrictions })));
    assert.deepEqual(used.filter((key) => banned.includes(key)), [], restrictions);
  }
  for (const text of ['corante amarelo', 'diabetes', 'leite sem lactose', 'frutas, exceto maçã', 'posso comer peixe', 'leite, mas iogurte pode', 'gosto de peixe', 'leite e jaca']) {
    assert.ok(readFoodRules(text, '').unknown.length, text);
    assert.throws(() => createDraft(snapshot, ['seg'], answers({ restrictions: text })), /Não sei interpretar/, text);
  }
  // Macarrão restrito não pode tirar a maçã: os nomes se parecem sem acento.
  assert.ok(!readFoodRules('macarrão', '').excluded.has('maca'));
  assert.throws(() => createDraft(snapshot, ['seg'], answers({ restrictions: null })), /Responda se há/);
});

test('restrição escrita nas preferências também conta', () => {
  assert.deepEqual([...readFoodRules('', 'não gosto de peixe, tomate. Gosto de frango').excluded].sort(), ['atumAgua', 'sardinha', 'tilapia', 'tomate']);
  assert.deepEqual(readFoodRules('', 'não gosto de peixe, gosto de frango').preferred, [{ text: 'frango', keys: ['frango'] }]);
  for (const text of ['vegetariana', 'sou vegetariano', 'gosto de comida, vegana']) assert.ok(readFoodRules('', text).excluded.has('frango'), text);
  assert.ok(readFoodRules('', 'alergia a camarão').excluded.has('tilapia'));
  assert.deepEqual(readFoodRules('', 'pão sem glúten').unknown, ['pao sem gluten']);
  assert.deepEqual(readFoodRules('', 'comida caseira, arroz'), { excluded: new Set(), preferred: [{ text: 'arroz', keys: ['arroz'] }], unknown: [], ignored: ['comida caseira'] });
  for (const text of ['estou grávida', 'arroz, pressão alta', 'tenho problema renal']) assert.ok(readFoodRules('', text).unknown.length, text);
  assert.deepEqual(readFoodRules('', 'gosto de feijão feito na panela de pressão').unknown, []);
  assert.ok(readFoodRules('', 'leite, não tomo leite').excluded.has('iogurte'));
  for (const text of ['gosto de tudo, menos peixe', 'nunca como peixe, frango', 'leite me faz mal, ovo', 'tudo exceto peixe']) assert.ok(readFoodRules('', text).unknown.length, text);
  // Quem prefere ovo não está pedindo macarrão, embora alergia a ovo tire os dois.
  assert.deepEqual(readFoodRules('', 'ovo').preferred, [{ text: 'ovo', keys: ['ovo'] }]);
});

test('restrição registrada na avaliação não some em silêncio', () => {
  const snapshot = read(sample());
  Object.assign(snapshot.measurements[0], { focus: { primary: '', mealCount: '', foodPreferences: '', foodRestrictions: 'amendoim' } });
  assert.throws(() => createDraft(snapshot, ['seg'], answers()), /registra esta restrição: “amendoim”/);
  assert.match(createDraft(snapshot, ['seg'], answers({ restrictions: 'nozes' })).warnings.join(' '), /registrado na avaliação é outro/);
  assert.doesNotMatch(createDraft(snapshot, ['seg'], answers({ restrictions: 'amendoim' })).warnings.join(' '), /é outro/);
});

test('a proteína segue o objetivo: 1,2 g por kg para manter e 1,6 para ganhar músculo', () => {
  const target = (goal: string) => prepareDraft(read(sample()), ['ter'], answers({ goal })).targets.protein;
  assert.ok(Math.abs(target('hipertrofia') / target('manutenção') - 1.6 / 1.2) < 0.001);
  assert.equal(target('emagrecimento'), target('hipertrofia'));
});

test('preferências entram, e o que não coube é avisado', () => {
  const draft = createDraft(read(sample()), ['ter'], answers({ mealCount: 3, preferences: 'macarrão, lentilha, ovo, pão integral, whey', goal: 'manutenção' }));
  const keys = keysOf(draft);
  for (const key of ['macarrao', 'lentilha', 'ovo', 'whey']) assert.ok(keys.includes(key), key);
  assert.match(draft.warnings.join(' '), /não entraram: pao integral\./);
  assert.ok(!keysOf(createDraft(read(sample()), ['ter'], answers())).includes('whey'), 'suplemento só com pedido ou uso atual');
  assert.ok(!keysOf(createDraft(read(sample()), ['ter'], answers({ removed: ['frango'] }))).includes('frango'));
});

test('as refeições seguem o número pedido, sem tirar café, almoço e jantar', () => {
  const meals = read(sample()).plan!.meals.seg!;
  assert.deepEqual(mealSlots(meals, 3).map(({ id }) => id), ['cafe', 'almoco', 'jantar']);
  assert.deepEqual(mealSlots(meals, 5).map(({ id }) => id), ['cafe', 'almoco', 'lanche', 'lanche-2', 'jantar']);
  assert.deepEqual(mealSlots([], 6).map(({ id }) => id), ['cafe', 'lanche', 'almoco', 'lanche-2', 'lanche-3', 'jantar']);
  assert.match(createDraft(read(sample()), ['ter', 'seg'], answers({ mealCount: 3 })).warnings.join(' '), /Segunda-feira: sai a refeição Lanche/);
});

test('aplicar em vários dias mantém nome e horário e recusa dados que mudaram', () => {
  const snapshot = read(sample());
  const draft = createDraft(snapshot, ['seg', 'ter'], answers());
  const [monday, tuesday] = draftChanges(draft, snapshot);
  assert.deepEqual([monday.day, tuesday.day, monday.kind], ['seg', 'ter', 'draft']);
  assert.deepEqual([monday.meals[0].title, monday.meals[0].time, monday.meals[0].nota], ['Meu café', '06:15', 'fica']);
  // Só o almoço pode mudar entre os dias, por causa da carne vermelha da semana.
  const others = (meals: typeof monday.meals) => meals.filter(({ id }) => id !== 'almoco').map(({ items }) => items);
  assert.deepEqual(others(monday.meals), others(tuesday.meals));
  const changed = sample();
  changed.mealsByDay.seg[0].items[0].grams = 60;
  assert.throws(() => draftChanges(draft, read(changed)), /A dieta mudou/);
  assert.throws(() => draftChanges(draft, read(sample([assessment('m-9', '2026-12-22')]))), /avaliação mais recente mudou/);
});

// Passa a valer sozinho quando cloud-write.ts souber gravar o rascunho.
test('a gravação troca o dia, limpa as marcações dele e guarda a versão anterior', { skip: !buildWriteScript([]).includes("'draft'") }, async () => {
  let state = sample();
  const before = structuredClone(state);
  const changes = draftChanges(createDraft(read(state), ['seg'], answers()), read(state));
  const run = (list: unknown[]) => new Promise<any>((resolve) => {
    const cloud = async (_: string, options: any) => {
      if (options.method === 'PUT') state = JSON.parse(options.body).state;
      return new Response(JSON.stringify({ state, version: 1 }));
    };
    new Function('fetch', 'window', buildWriteScript(list as any))(cloud, { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } });
  });
  assert.equal((await run(changes)).skipped, 0);
  assert.deepEqual(state.mealsByDay.seg, JSON.parse(JSON.stringify(changes[0].meals)));
  assert.deepEqual([state.checks, state.macroDietBaseByDay.seg, state.priorityFoodsByDay.seg], [{ 'qua:cafe:0': true }, undefined, undefined]);
  await run([{ kind: 'revert', day: 'seg', before: JSON.stringify(state.mealsByDay.seg.map((meal: any) => [meal.id, meal.items.map((item: any) => [item.name, item.grams])])) }]);
  for (const field of ['mealsByDay', 'checks', 'checkDates', 'macroDietBaseByDay', 'priorityFoodsByDay']) assert.deepEqual(state[field], before[field], field);
});

test('dois cardápios na semana, proteína pelo peso de referência e aviso de cálcio', () => {
  const week = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'] as const;
  const draft = createDraft(read(sample()), [...week], answers());
  assert.ok(draft.second);
  assert.deepEqual(draft.second.days, ['ter', 'qui', 'sab']);
  assert.ok(Math.abs(draft.second.settings.kcal - draft.total.kcal) < draft.total.kcal * 0.05);
  assert.equal(createDraft(read(sample()), ['seg', 'ter'], answers()).second, null);
  assert.match(createDraft(read(sample()), ['seg'], answers({ restrictions: 'leite' })).warnings.join(' '), /cálcio/);
  assert.doesNotMatch(draft.warnings.join(' '), /cálcio/);
  assert.deepEqual([proteinWeight(118, 175), proteinWeight(70, 178), proteinWeight(118, null)], [92, 70, 118]);
  // Pessoa de 118 kg, 3 refeições e começo suave: antes a dieta era recusada.
  const heavy = assessment('m-1', '2026-12-10', { weight: 118, energy: { status: 'calculated', tmb: 2090, get: 2600 } });
  const habits = { date: '2026-12-23', kcal: 3300, source: 'typed', foods: [], adherence: 'low', barriers: ['fome'] } as unknown as NutriAnswers['habits'];
  assert.ok(createDraft(read(sample([heavy])), ['seg'], answers({ goal: 'emagrecimento', mealCount: 3, habits })).total.kcal <= 2340);
});

test('o modelo nunca passa por cima do validador', async () => {
  const snapshot = read(sample());
  const prepared = prepareDraft(snapshot, ['seg'], answers({ restrictions: 'amendoim' }));
  const rules = mealsByRules(prepared);
  assert.ok(rules.ok);
  let prompt = '';
  const model = (reply: string) => ({ complete: async (text: string) => { prompt = text; return reply; } });
  assert.equal((await draftWithModel(model(JSON.stringify(rules.draft)), snapshot, prepared)).from, 'model');
  // Esta avaliação não informa idade nem altura: o modelo não pode receber valores inventados.
  assert.doesNotMatch(prompt, /"age"|"height"|"sex"/);
  assert.doesNotMatch(prompt, /"key":"amendoim"/);
  for (const reply of ['não sei', JSON.stringify({ meals: rules.draft.meals.map((meal) => ({ ...meal, items: [{ key: 'amendoim', grams: 50 }] })) })]) {
    assert.equal((await draftWithModel(model(reply), snapshot, prepared)).from, 'rules');
  }
  // Castanha-do-pará tem limite por causa do selênio, mesmo quando as calorias fecham.
  const nuts = (grams: number) => {
    const [first, ...others] = rules.draft.meals.map((meal) => ({ ...meal, items: meal.items.filter(({ key }) => key !== 'castanhaPara') }));
    return JSON.stringify({ ...rules.draft, meals: [{ ...first, items: [...first.items, { key: 'castanhaPara', grams }] }, ...others] });
  };
  assert.equal((await draftWithModel(model(nuts(5)), snapshot, prepared)).from, 'model');
  assert.equal((await draftWithModel(model(nuts(12)), snapshot, prepared)).from, 'rules');
});

test('os trechos trazem título e página certos, ou dizem que a página não é conhecida', () => {
  const results = [
    { name: 'Guia', documentId: 'a', chunkIndex: 3, content: 'Final da página anterior sobre sono. [Página 12] A proteína ajuda na recuperação muscular. Outra frase. [Página 13] Texto sobre água.' },
    { name: 'Livro', documentId: 'b', chunkIndex: 1, content: 'A proteína do feijão combina com a do arroz. [Página 5] Assunto diferente.' },
    { name: 'Artigo', documentId: 'c', chunkIndex: 9, content: 'ina 7] Comer proteína em cada refeição.' },
    { name: 'Solto', documentId: 'd', chunkIndex: 2, content: 'Trecho de proteína sem nenhuma marca.' },
  ];
  for (const question of ['proteína', 'proteínas']) {
    const { passages, documents } = parseLibrary(JSON.stringify({ documents: [{ id: 'a', name: 'Guia' }], results }), question);
    const labels = passages.map(sourceLabel).sort();
    assert.deepEqual(labels, ['Artigo · página 7', 'Guia · página 12', 'Livro · antes da página 5', 'Solto · página não identificada']);
    assert.ok(passages.every(({ text }) => /prote[ií]na/i.test(text) && !text.includes('Página')));
    assert.equal(documents.length, 1);
  }
  const titleOnly = { documents: [], results: [{ name: 'Proteína', documentId: 'e', chunkIndex: 0, content: '[Página 1] Sumário do livro.' }] };
  assert.deepEqual(parseLibrary(JSON.stringify(titleOnly), 'proteína').passages, []);
});

test('sem resposta de saúde ou com cuidado especial, não monta sozinho', () => {
  assert.throws(() => createDraft(read(sample()), ['seg'], answers({ health: [] })), /pergunta de saúde/);
  assert.throws(() => createDraft(read(sample()), ['seg'], answers({ health: ['pregnancy'] })), /médico ou nutricionista/);
});

const person = (weight: number, tmb: number, get: number, age: number, sex: 'male' | 'female') => read({ ...sample([{ ...assessment('m-1', '2026-12-10'), weight, age, sex, metrics: { height: 165 }, energy: { status: 'calculated', tmb, get } }]), mealsByDay: { seg: [], ter: [] } });
const habit = (extra: object) => ({ date: '2026-12-23', kcal: null, source: null, foods: [], adherence: null, barriers: [], ...extra });
const SWEET = ['chocolate', 'pacoca', 'goiabada', 'pipoca'];

test('60 anos ou mais, para manter: proteína perto de 1 g por kg e um doce pequeno', () => {
  const draft = createDraft(person(62, 1094, 1650, 68, 'female'), ['seg', 'ter'], answers({ goal: 'manutenção', mealCount: 3 }));
  assert.ok(draft.settings.proteinPerKg >= 0.8 && draft.settings.proteinPerKg <= 1.25, String(draft.settings.proteinPerKg));
  assert.ok(keysOf(draft).some((key) => SWEET.includes(key)));
  const none = createDraft(person(62, 1094, 1650, 68, 'female'), ['seg', 'ter'], answers({ goal: 'manutenção', mealCount: 3, habits: habit({ treat: false }) }));
  assert.ok(!keysOf(none).some((key) => SWEET.includes(key)));
  // Alergia vale mais que o doce: nem paçoca, nem chocolate.
  const allergic = createDraft(person(62, 1094, 1650, 68, 'female'), ['seg', 'ter'], answers({ goal: 'manutenção', mealCount: 3, restrictions: 'amendoim, leite' }));
  for (const menu of [allergic, ...(allergic.second ? [allergic.second] : [])]) assert.ok(!keysOf(menu).some((key) => ['pacoca', 'chocolate', 'amendoim'].includes(key)));
});

test('quem gasta muito e treina à tarde come mais antes e depois do treino, com menos arroz no almoço', () => {
  const make = (training?: string) => createDraft(person(70, 1683, 2700, 27, 'male'), ['seg', 'ter'], answers({ goal: 'hipertrofia', mealCount: 5, habits: habit(training ? { training } : {}) }));
  const [usual, late] = [make(), make('tarde')];
  const part = (draft: ReturnType<typeof make>, ...ids: string[]) => draft.meals.filter(({ id }) => ids.includes(id)).flatMap(({ items }) => items).reduce((sum, item) => sum + item.kcal!, 0) / draft.total.kcal;
  const snack = late.meals[late.meals.findIndex(({ id }) => id === 'jantar') - 1].id;
  assert.ok(part(late, snack, 'jantar') > part(usual, snack, 'jantar') + 0.05);
  const rice = (draft: ReturnType<typeof make>) => draft.meals.find(({ id }) => id === 'almoco')!.items.find(({ key }) => key === 'arroz')!.grams!;
  assert.ok(rice(late) < rice(usual), `${rice(late)} ${rice(usual)}`);
});

test('proteína por objetivo: músculo em qualquer posição usa a faixa de músculo, e fora da faixa a pessoa é avisada com o valor real', () => {
  const senior = (goal: string, others: string[]) => prepareDraft(person(75, 1500, 2200, 68, 'male'), ['seg'], answers({ goal, others, mealCount: 4 }));
  assert.equal(senior('manutenção', []).gentle, true);
  const both = senior('manutenção', ['hipertrofia']);
  assert.deepEqual([both.gentle, both.keeping], [false, false]);
  assert.ok(both.targets.protein / both.leanWeight >= 1.5);
  let warned = 0;
  for (const weight of [50, 60, 75, 90]) for (const goal of ['manutenção', 'hipertrofia']) {
    const draft = createDraft(person(weight, 1300, 2100, 35, 'female'), ['seg'], answers({ goal, mealCount: 4 }));
    const [low, high] = goal === 'manutenção' ? [0.8, 1.2] : [1.5, 2.3];
    // O almoço de carne vermelha conta no dia em que entra.
    const p = (items: { p?: number }[]) => items.reduce((sum, item) => sum + Number(item.p), 0);
    const lunch = draft.red[0];
    const protein = draft.total.protein + (lunch ? p(lunch.items as any) - p(draft.meals.find(({ id }) => id === lunch.mealId)!.items as any) : 0);
    const real = Number((protein / prepareDraft(person(weight, 1300, 2100, 35, 'female'), ['seg'], answers({ goal, mealCount: 4 })).leanWeight).toFixed(1));
    const said = draft.warnings.some((text) => /(abaixo|acima) da faixa/.test(text));
    assert.equal(said, real < low || real > high, `${goal} ${weight} kg: ${real}`);
    warned += Number(said);
  }
  assert.ok(warned > 0);
  const powder = createDraft(person(60, 1300, 1900, 30, 'female'), ['seg'], answers({ goal: 'hipertrofia', mealCount: 4, restrictions: 'vegetariano', preferences: 'whey' }));
  assert.ok(!powder.warnings.some((text) => /[Ee]screver whey/.test(text)), 'já usa whey: não repete o conselho');
});

test('sem carne: tofu e soja completam a proteína, e o pó vegetal só entra quando a comida não chega à faixa', () => {
  const vegan = (extra: object, days: any = ['seg', 'ter', 'qua', 'qui']) => createDraft(person(60, 1300, 2300, 30, 'female'), days, answers({ goal: 'hipertrofia', mealCount: 4, restrictions: 'vegano', ...extra }));
  const keysOf = (draft: any) => new Set([...draft.meals, ...(draft.second?.meals ?? [])].flatMap(({ items }: any) => items.map(({ key }: any) => key)));
  const full = vegan({});
  assert.ok(keysOf(full).has('tofu') && keysOf(full).has('proteinaSoja'));
  assert.ok(full.total.protein / 60 >= 1.5, String(full.total.protein / 60));
  assert.equal(full.warnings.some((text) => /Incluí proteína vegetal em pó/.test(text)), keysOf(full).has('proteinaVegetal'));
  assert.ok(!keysOf(vegan({ removed: ['proteinaVegetal'] })).has('proteinaVegetal'), 'quem tira o pó não recebe');
  for (const key of ['tofu', 'proteinaSoja', 'proteinaVegetal']) assert.ok(readFoodRules('soja', '').excluded.has(key), key);
  const meat = createDraft(person(60, 1300, 2300, 30, 'female'), ['seg'], answers({ goal: 'hipertrofia', mealCount: 4, restrictions: '' }));
  assert.ok(!['tofu', 'proteinaSoja', 'proteinaVegetal'].some((key) => keysOf(meat).has(key)), 'quem come carne não recebe soja sem pedir');
});

test('alergia a soja: a proteína de ervilha só entra com a confirmação da pessoa e com o nome certo', () => {
  const build = (extra: object) => createDraft(person(65, 1370, 2000, 35, 'female'), ['seg', 'ter', 'qua', 'qui'], answers({ goal: 'hipertrofia', mealCount: 4, restrictions: 'vegano, soja, glúten', ...extra }));
  const powder = (draft: any) => [...draft.meals, ...(draft.second?.meals ?? [])].flatMap(({ items }: any) => items).filter(({ key }: any) => key === 'proteinaVegetal');
  assert.equal(powder(build({})).length, 0);
  const pea = build({ peaPowder: true });
  assert.ok(powder(pea).length > 0 && powder(pea).every(({ name }: any) => name === PEA_POWDER));
  assert.ok(pea.warnings.some((text) => /sem soja/.test(text)));
  assert.ok(pea.total.protein > build({}).total.protein);
  for (const other of ['vegano, soja, glúten, ervilha', 'vegano, soja, glúten, proteína vegetal']) assert.equal(powder(build({ restrictions: other, peaPowder: true })).length, 0, other);
  assert.ok(!onlySoyBlocksPowder('vegano', '') && onlySoyBlocksPowder('alergia a soja', ''));
});

test('vegetariano que come leite recebe whey, e não duas proteínas em pó', () => {
  const draft = createDraft(person(75, 1450, 2150, 40, 'female'), ['seg'], answers({ goal: 'emagrecimento', mealCount: 4, restrictions: 'vegetariano' }));
  const keys = new Set(keysOf(draft));
  assert.ok(keys.has('whey') && !keys.has('proteinaVegetal'));
  assert.ok(draft.warnings.some((text) => /Incluí whey/.test(text)));
});

test('vegano sem soja: o seitan leva a proteína à faixa, e nunca aparece para quem não pode com glúten', () => {
  const build = (restrictions: string) => createDraft(person(65, 1370, 2000, 35, 'female'), ['seg', 'ter', 'qua', 'qui'], answers({ goal: 'hipertrofia', mealCount: 4, restrictions }));
  const has = (draft: any) => [...draft.meals, ...(draft.second?.meals ?? [])].some(({ items }: any) => items.some(({ key }: any) => key === 'glutenTrigo'));
  const draft = build('vegano, soja');
  assert.ok(has(draft) && draft.total.protein / 65 >= 1.5, String(draft.total.protein / 65));
  assert.ok(draft.warnings.some((text: string) => /molho de soja/.test(text)));
  for (const other of ['vegano, soja, glúten', 'vegano, soja, doença celíaca', 'vegano, soja, trigo', 'vegano', '', 'soja']) assert.ok(!has(build(other)), other);
});

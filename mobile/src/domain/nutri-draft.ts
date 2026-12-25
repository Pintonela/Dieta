/**
 * Rascunho de dieta por regras, sem modelo de IA. Parte só da avaliação mais recente salva.
 * São estimativas para revisar, não prescrição: nada é gravado antes de a pessoa aplicar.
 */
import { goalLabels, goalRange, GOALS } from './goals.ts';
import { composedFood, copyOf, totalsOf, type MacroSettings, type RawMeal } from './engine.ts';
import { dietKey } from './diet.ts';
import { FRUITS, LEAVES, MIN_FRUIT, VEGETABLES } from './food-groups.ts';
import { freeItem } from './free-meal.ts';
import { ADHERENCE, BARRIERS, startingKcal, type Habits, type Split } from './habits.ts';
import { validateDietDraft, type CoreContext, type CoreMeals, type CoreResult } from './nutri-core.mjs';
import { foodCatalog, readFoodRules, type FoodRules } from './nutri-foods.ts';
import { RED_KEYS, redDays, redMeatOf } from './red-meat.ts';
import { solvePortions, type Portion } from './nutri-portions.ts';
import { DAYS, type DayId, type Measurement, type OrbeSnapshot } from './orbe-state.ts';
import { CARE_TEXT, dotted, kcalFloor, needsCare } from './safety.ts';

/** O que a avaliação guarda sobre a dieta. Texto vazio quer dizer "não informado", e não "nenhuma". */
export type Focus = { primary: string; mealCount: string; foodPreferences: string; foodRestrictions: string };
/** `focus` falta em dados lidos antes de o app guardar esse campo. */
export type AssessmentWithFocus = Measurement & { focus?: Focus };

/** Respostas da tela. `restrictions: null` significa que a pessoa ainda não respondeu; '' é "não tenho". */
export type NutriAnswers = { goal: string; /** Objetivos seguintes, em ordem. */ others?: string[]; mealCount: number; preferences: string; restrictions: string | null; /** Resposta de saúde; lista vazia é "ainda não respondeu". */ health: string[]; removed: string[]; /** O que a pessoa come hoje e quanto costuma seguir. */ habits?: Habits; /** Porcentagens escolhidas à mão. */ split?: Split | null };

/** Troca o dia inteiro e, como os alimentos são outros, apaga as marcações de consumo dele. Pode ser desfeita em Planejar. */
export type DietDraft = { kind: 'draft'; day: DayId; before: string; meals: RawMeal[]; settings: MacroSettings; /** Anamnese usada na conta: fica guardada na conta da pessoa. */ habits?: Habits };

/** Ponto de partida quando não há meta salva, em g por kg de peso (Morton 2018, na base inicial do ORBE Nutri). */
export const PROTEIN_PER_KG = 1.6;
/** Para quem diz que a fome atrapalha. */
const HUNGER_PROTEIN = 1.8;
const FAT_SHARE = 0.25;
const MAIN_MEALS = ['cafe', 'almoco', 'jantar'];

export function latestAssessment(snapshot: OrbeSnapshot): AssessmentWithFocus | null {
  return snapshot.measurements.find(({ id }) => id !== 'm-init') ?? null;
}

const mealsOf = (snapshot: OrbeSnapshot, day: DayId): RawMeal[] => snapshot.plan?.meals[day] ?? [];

type Slot = { id: string; title: string; time: string };

/** Refeições do dia ajustadas ao número pedido. Café, almoço e jantar nunca saem; lanches entram ou saem. */
export function mealSlots(existing: RawMeal[], count: number): Slot[] {
  const slots: Slot[] = existing.map(({ id, title, time }) => ({ id, title: title ?? 'Refeição', time: typeof time === 'string' ? time : '' }));
  if (!slots.length) slots.push({ id: 'cafe', title: 'Café da manhã', time: '07:30' }, { id: 'almoco', title: 'Almoço', time: '12:30' }, { id: 'jantar', title: 'Jantar', time: '19:30' });
  while (slots.length > count) {
    const extra = slots.findLastIndex(({ id }) => !MAIN_MEALS.includes(id));
    if (extra < 0) break;
    slots.splice(extra, 1);
  }
  while (slots.length < count) {
    let number = 1;
    const idOf = () => (number === 1 ? 'lanche' : `lanche-${number}`);
    while (slots.some(({ id }) => id === idOf())) number++;
    const morning = number === 1 && count >= 5;
    const dinner = slots.findIndex(({ id }) => id === 'jantar');
    slots.splice(morning ? 1 : dinner < 0 ? slots.length : dinner, 0, { id: idOf(), title: number === 1 ? 'Lanche' : `Lanche ${number}`, time: morning ? '10:00' : '16:00' });
  }
  return slots;
}

export type Prepared = {
  assessment: AssessmentWithFocus; days: DayId[]; goal: (typeof GOALS)[number]; goals: string[];
  /** O que um modelo pode ler: só dados reais. */
  prompt: CoreContext;
  /** O que o validador do site confere. O catálogo já vem sem os alimentos restritos. */
  check: CoreContext;
  /** Carnes vermelhas permitidas. */
  red: CoreContext['catalog'];
  targets: { kcal: number; protein: number; fat: number };
  /** Meta cheia do objetivo, antes de aproximar do que a pessoa já faz. */
  fullKcal: number; habits?: Habits; split: Split | null;
  preferred: string[]; wishes: FoodRules['preferred']; known: Set<string>; warnings: string[];
};

/** Confere tudo o que o rascunho exige. Lança a explicação quando falta algo ou uma restrição não foi entendida. */
export function prepareDraft(snapshot: OrbeSnapshot, days: DayId[], answers: NutriAnswers): Prepared {
  if (!snapshot.plan) throw new Error('Atualize os dados da nuvem em Mais para montar uma dieta.');
  const assessment = latestAssessment(snapshot);
  if (!assessment) throw new Error('Não há avaliação física salva. Registre uma em Evolução para começar.');
  if (!assessment.weight || !assessment.get) {
    throw new Error('A avaliação mais recente não tem tudo para calcular o gasto diário: peso, altura, idade, sexo e nível de atividade. Avaliações antigas não são usadas para completar.');
  }
  if (assessment.body?.age && assessment.body.age < 18) throw new Error('As contas do app são para adultos. Antes dos 18 anos, monte a dieta com um profissional.');
  if (!days.length) throw new Error('Escolha pelo menos um dia.');
  const goal = GOALS.find(({ value }) => value === answers.goal);
  if (!goal) throw new Error('Escolha o objetivo.');
  if (answers.restrictions === null) throw new Error('Responda se há alergia, restrição ou alimento que você não come.');
  if (!answers.health.length) throw new Error('Responda à pergunta de saúde.');
  if (needsCare(answers.health)) throw new Error(CARE_TEXT);
  const recorded = assessment.focus?.foodRestrictions.trim() ?? '';
  const typed = answers.restrictions.trim();
  const rules = readFoodRules(typed, answers.preferences);
  if (rules.unknown.length) {
    throw new Error(`Não sei interpretar com segurança: ${rules.unknown.map((text) => `“${text}”`).join(', ')}. Escreva o nome de cada alimento, separado por vírgula. Para uma condição de saúde, monte a dieta com um profissional.`);
  }
  if (!typed && recorded && readFoodRules(recorded, '').unknown.length + readFoodRules(recorded, '').excluded.size > 0) {
    throw new Error(`A avaliação registra esta restrição: “${recorded}”. Marque Sim e confira o texto.`);
  }

  const warnings: string[] = [];
  if (recorded && recorded !== typed) warnings.push(`O texto registrado na avaliação é outro: “${recorded}”. Vale o que você escreveu agora.`);
  if (typed) warnings.push('Confira os rótulos: o app não conhece traços de alérgenos nem os ingredientes de cada marca.');
  if (rules.ignored.length) warnings.push(`Preferências que não entendi e não usei: ${rules.ignored.join(', ')}.`);
  const goals = [goal.value, ...(answers.others ?? []).filter((value) => value !== goal.value)];
  const { habits, split = null } = answers;
  const start = startingKcal(assessment.get, goals, habits)!;
  const floor = kcalFloor(assessment.tmb);
  // Subir até o piso só vale dentro da faixa do objetivo; fora dela, a conta não serve para esta pessoa.
  if (start.kcal < floor && floor > assessment.get * goalRange(goals)![1]) throw new Error(`Para este objetivo, a dieta ficaria abaixo de ${dotted(floor)} kcal por dia. Por segurança, escolha manter o peso ou monte com um nutricionista.`);
  const [kcal, fullKcal] = [Math.max(start.kcal, floor), Math.max(start.full, floor)];
  if (habits?.kcal && habits.kcal < assessment.get * 0.7) warnings.push('O que você disse comer hoje é bem menos do que o seu gasto estimado. É comum esquecer bebidas, óleo e beliscos. Por isso, a dieta não foi reduzida por causa desse número.');
  if (start.kcal < floor) warnings.push(`Subi a meta para ${dotted(floor)} kcal por dia, o mínimo seguro que eu uso para você.`);

  const permitted = foodCatalog().filter(({ key }) => !rules.excluded.has(key) && !answers.removed.includes(key));
  // A carne vermelha tem limite por semana: entra depois, só em alguns almoços.
  const catalog = permitted.filter(({ key }) => !RED_KEYS.includes(key));
  const red = permitted.filter(({ key }) => RED_KEYS.includes(key));
  const slots = mealSlots(mealsOf(snapshot, days[0]), answers.mealCount);
  const shared = { mealSlots: slots, catalog };
  return {
    red, assessment, days, goal, goals, warnings, wishes: rules.preferred, preferred: rules.preferred.flatMap(({ keys }) => keys),
    known: new Set([...(habits?.foods ?? []).map(({ key }) => key), ...days.flatMap((day) => mealsOf(snapshot, day).flatMap((meal) => meal.items.map((item) => item.key ?? '')))]),
    targets: split ? { kcal, protein: (kcal * split.protein) / 400, fat: (kcal * split.fat) / 900 }
      : { kcal, protein: assessment.weight * (habits?.barriers.includes('fome') ? HUNGER_PROTEIN : PROTEIN_PER_KG), fat: (kcal * FAT_SHARE) / 9 },
    fullKcal, habits, split,
    prompt: { ...shared,
      assessment: { date: assessment.date, weight: assessment.weight, bodyFatPercent: assessment.bodyFat, waist: assessment.waist, tmb: assessment.tmb, get: assessment.get,
        ...(assessment.body?.height ? { height: assessment.body.height } : {}), ...(assessment.body?.age ? { age: assessment.body.age } : {}), ...(assessment.body?.sex ? { sex: assessment.body.sex === 'male' ? 'masculino' : 'feminino' } : {}) },
      focus: { primary: goal.value, ordem: goalLabels(goals), foodPreferences: answers.preferences, foodRestrictions: typed, metaCalorias: `cerca de ${kcal} kcal por dia`, ...habitsForModel(habits) } },
    // O gasto diário só existe quando idade, altura e sexo foram informados: aqui vai apenas essa confirmação, sem valores.
    // As restrições já saíram do catálogo; repetir o texto faria o site confundir "macarrão" com "maçã".
    check: { ...shared, assessment: { weight: assessment.weight, get: assessment.get, age: 1, height: 1, sex: 'informado' }, focus: { primary: goal.value } },
  };
}

/** Alimentos que a pessoa já come e que continuam na dieta nova. */
export const keptFoods = ({ habits, meals }: Pick<NutriDraft, 'habits' | 'meals'>) => {
  const keys = new Set((habits?.foods ?? []).map(({ key }) => key).filter(Boolean));
  return [...new Set(meals.flatMap(({ items }) => items.filter(({ key }) => key && keys.has(key)).map(({ name }) => name ?? '')))].filter(Boolean);
};

/** O que a IA precisa saber para a proposta caber na vida da pessoa. Só entra o que foi respondido. */
function habitsForModel(habits: Habits | undefined): Record<string, string> {
  if (!habits) return {};
  const meals = [...new Set(habits.foods.map(({ meal }) => meal ?? ''))];
  const foods = meals.map((meal) => `${meal ? `${meal}: ` : ''}${habits.foods.filter((food) => (food.meal ?? '') === meal).map(({ name }) => name).join(', ')}`).join('; ').slice(0, 900);
  return {
    ...(habits.kcal ? { consumoAtual: `cerca de ${habits.kcal} kcal por dia` } : {}),
    ...(habits.adherence ? { adesaoADietas: ADHERENCE.find(({ value }) => value === habits.adherence)!.label } : {}),
    ...(habits.barriers.length ? { oQueAtrapalha: habits.barriers.join(', ') } : {}),
    ...(foods ? { alimentosQueJaCome: `${foods}. Parta desta dieta: mantenha estes alimentos, na mesma refeição, quando estiverem no catálogo, e melhore o que falta.` } : {}),
  };
}

const PROTEINS = ['frango', 'tilapia', 'atumAgua', 'patinhoMoido'];
const STARCHES = ['arroz', 'batataDoce', 'macarrao'];
const LEGUMES = ['feijao', 'lentilha', 'graoDeBico'];
const NUTS = ['nozes', 'amendoim', 'castanhaPara', 'chia'];

/** Para metas baixas com muitas refeições, `light` leva as oleaginosas para o café: os lanches ficam só com fruta. */
type Size = 'light' | 'usual' | 'large';
/** Escolhe os alimentos de cada refeição e os limites de porção. `large` acrescenta itens para metas altas. */
function menuFor({ prompt: { catalog, mealSlots: slots }, preferred, known, split, targets, assessment }: Prepared, size: Size): Portion[] {
  const large = size === 'large';
  const allowed = new Map(catalog.map((food) => [food.key, food]));
  const rank = (key: string) => (preferred.includes(key) ? 0 : known.has(key) ? 1 : 2);
  const sorted = (pool: string[]) => pool.filter((key) => allowed.has(key)).sort((a, b) => rank(a) - rank(b));
  const portions: Portion[] = [];
  const add = (meal: string, key: string | undefined, min: number, usual: number, max: number, step = 5) => {
    // Uma castanha-do-pará tem muito selênio: poucas gramas, uma vez por dia.
    if (key === 'castanhaPara') {
      if (portions.some((entry) => entry.key === key)) return;
      [min, usual, max] = [5, 5, 10];
    }
    if (key && allowed.has(key) && !portions.some((entry) => entry.meal === meal && entry.key === key)) portions.push({ meal, key, min, usual, max, step, per100: allowed.get(key)!.per100 });
  };
  const snacks = slots.filter(({ id }) => !MAIN_MEALS.includes(id));
  // De 3 a 5 porções por dia, em refeições diferentes. Nenhuma fruta passa de duas porções, e o total fica abaixo do limite do validador.
  const fruits = sorted(FRUITS);
  const fruitMeals = ['cafe', ...snacks.map(({ id }) => id), 'almoco', 'jantar'].slice(0, Math.min(5, Math.max(MIN_FRUIT, snacks.length + 1)));
  const fruitTurns = Math.min(fruitMeals.length, fruits.length * 2);
  // Com mais refeições, cada porção pode ser menor: o dia continua com 240 g.
  const fruitMin = Math.max(50, Math.ceil((MIN_FRUIT * 80) / Math.max(MIN_FRUIT, fruitTurns) / 5) * 5);
  const fruitMax = Math.min(150, Math.floor(430 / Math.max(1, fruitTurns) / 5) * 5);
  let turn = 0;
  const addFruit = (meal: string) => {
    if (turn >= fruitTurns || !fruitMeals.includes(meal)) return;
    const key = fruits[turn++ % fruits.length];
    if (key === 'maca') return add(meal, key, 130, 130, 130, 130);
    // Mamão tem limite próprio de 160 g por dia, somando até duas porções.
    add(meal, key, fruitMin, Math.min(100, fruitMax), key === 'mamao' ? Math.min(fruitMax, fruitTurns > fruits.length ? 80 : 150) : fruitMax);
  };
  const [protein, secondProtein] = sorted(PROTEINS);
  const [starch, secondStarch] = sorted(STARCHES);
  const [legume, secondLegume] = sorted(LEGUMES);
  const [nut, secondNut] = sorted(NUTS);
  // A porção diária de oleaginosas. A castanha-do-pará tem limite pequeno e só vem sozinha quando não há outra.
  const dailyNut = sorted(NUTS).find((key) => key !== 'castanhaPara') ?? nut;
  const nutMeal = (size === 'light' ? null : snacks[0]?.id) ?? 'cafe';
  const [vegetable, secondVegetable, thirdVegetable = vegetable] = sorted(VEGETABLES);
  const [leaf] = sorted(LEAVES);

  const moreProtein = split !== null && targets.protein > assessment.weight! * PROTEIN_PER_KG;
  for (const { id } of slots) {
    if (id === 'cafe') {
      // Pediu mais proteína do que o ponto de partida: os limites de almoço e jantar não bastam.
      if (moreProtein) add(id, sorted(['frango', 'atumAgua'])[0], 30, 70, 120);
      add(id, 'aveia', 30, 50, 80);
      if (allowed.has('pao_frances')) add(id, 'pao_frances', 50, 50, large ? 200 : 100, 50);
      else {
        add(id, 'cuscuz', 50, 150, large ? 400 : 250);
        add(id, sorted(['batataDoce', 'macarrao'])[0], 50, 100, large ? 400 : 250);
      }
      add(id, 'iogurte', 100, 170, 170);
      // Suplemento só entra quando a pessoa já usa ou pediu.
      if (rank('whey') < 2) add(id, 'whey', 15, 30, 40);
      addFruit(id);
      if (id === nutMeal) add(id, dailyNut, 15, 20, 40);
      add(id, sorted(['abacate', ...NUTS])[0], 15, 40, 120);
      if (large) add(id, nut, 5, 20, 40);
      if (!allowed.has('iogurte')) add(id, secondNut, 5, 20, 50);
    } else if (id === 'almoco') {
      add(id, protein, 60, 120, 130);
      add(id, starch, 50, 150, large ? 450 : 350);
      add(id, legume, 50, 100, large ? 300 : 200);
      if (!protein) add(id, secondLegume, 50, 100, 300);
      if (large) add(id, secondStarch, 50, 150, 300);
      add(id, vegetable, 80, 100, 100);
      add(id, secondVegetable, 80, 100, 120);
      add(id, leaf, 30, 40, 60);
      add(id, 'azeite', 4, 7, 20, 1);
      addFruit(id);
    } else if (id === 'jantar') {
      add(id, secondProtein && rank(secondProtein) === rank(protein) ? secondProtein : protein, 40, 90, 100);
      if (!protein) add(id, legume, 40, 80, 200);
      add(id, secondStarch ?? starch, 30, 80, 250);
      add(id, thirdVegetable, 80, 100, 100);
      add(id, 'azeite', 2, 3, 10, 1);
      addFruit(id);
    } else {
      addFruit(id);
      if (id === nutMeal) add(id, dailyNut, 15, 20, 40);
      else if (large) add(id, nut, 5, 15, 40);
    }
  }
  if (preferred.includes('chocolate')) add(snacks[0]?.id ?? 'cafe', 'chocolate', 10, 15, 25);
  return portions;
}

const SHARES: Record<string, number> = { cafe: 0.42, almoco: 0.36, jantar: 0.12 };
/** Sem lanche vale a divisão do site: 45%, 40% e 15%. */
function sharesOf(slots: Slot[]) {
  const snacks = slots.filter(({ id }) => !MAIN_MEALS.includes(id)).length;
  const weights = slots.map(({ id }) => (snacks ? SHARES[id] ?? 0.1 / snacks : { cafe: 0.45, almoco: 0.4, jantar: 0.15 }[id]!));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return Object.fromEntries(slots.map(({ id }, index) => [id, weights[index] / total]));
}

/** Monta as refeições com regras. Tudo passa pelo mesmo validador que o site usa para a IA. */
export function mealsByRules(prepared: Prepared): CoreResult {
  let result: CoreResult = { ok: false, error: 'Não foi possível montar o rascunho.' };
  const { targets, split } = prepared;
  let best = Infinity;
  let chosen: CoreResult | null = null;
  // Se as porcentagens pedidas não cabem nos limites de porção, chega o mais perto que dá, em vez de recusar.
  const usual = { kcal: targets.kcal, protein: prepared.assessment.weight! * PROTEIN_PER_KG, fat: (targets.kcal * FAT_SHARE) / 9 };
  const between = (part: number) => ({ kcal: targets.kcal, protein: usual.protein + (targets.protein - usual.protein) * part, fat: usual.fat + (targets.fat - usual.fat) * part });
  for (const part of split ? [1, 0.75, 0.5, 0.25] : [1]) for (const size of ['usual', 'large', 'light'] as const) {
    if (part < 1 && chosen) break;
    const solved = solvePortions(menuFor(prepared, size), split ? between(part) : targets, sharesOf(prepared.prompt.mealSlots), split ? 5 : 1);
    const meals: CoreMeals = prepared.prompt.mealSlots.map(({ id }) => ({ id, items: solved.filter(({ meal }) => meal === id).map(({ key, grams }) => ({ key, grams })) }));
    result = validateDietDraft({ status: 'draft', meals }, prepared.check);
    if (!result.ok) continue;
    if (!split) break;
    // Com porcentagens pedidas, fica o cardápio que chega mais perto delas.
    const { protein, fat } = result.draft.targets;
    const miss = Math.abs(protein - targets.protein) * 4 + Math.abs(fat - targets.fat) * 9;
    if (miss < best) [best, chosen] = [miss, result];
  }
  result = chosen ?? result;
  return result.ok ? result : { ...result, error: `As regras não fecharam uma dieta segura com esses alimentos, por isso não há rascunho. Tente outro número de refeições ou libere algum alimento. Motivo: ${result.error}` };
}

/** Almoço de um dia com carne vermelha, já conferido. */
export type RedLunch = { day: DayId; mealId: string; items: RawMeal['items']; name: string; grams: number };

/** Troca a carne do almoço por carne vermelha com a mesma proteína e tira azeite para compensar a gordura. */
function redLunches(snapshot: OrbeSnapshot, prepared: Prepared, meals: CoreMeals, compose: (item: { key: string; grams: number }) => RawMeal['items'][number]): RedLunch[] {
  const lunch = meals.find(({ id }) => id === 'almoco');
  const lean = lunch?.items.find(({ key }) => PROTEINS.includes(key));
  if (!lunch || !lean) return [];
  const foods = new Map([...prepared.prompt.catalog, ...prepared.red].map((food) => [food.key, food.per100]));
  const check = { ...prepared.check, catalog: [...prepared.prompt.catalog, ...prepared.red] };
  const options = [...prepared.red].sort((a, b) => Number(prepared.preferred.includes(b.key)) - Number(prepared.preferred.includes(a.key))).flatMap(({ key, name }) => {
    const { p, g } = foods.get(key)!;
    const grams = Math.min(130, Math.round((foods.get(lean.key)!.p * lean.grams) / p / 5) * 5);
    const extra = (g * grams - foods.get(lean.key)!.g * lean.grams) / 100;
    const items = lunch.items.map((item) => (item === lean ? { key, grams } : item.key === 'azeite' ? { key: item.key, grams: Math.max(4, Math.round(item.grams - extra)) } : item));
    const result = validateDietDraft({ status: 'draft', meals: meals.map((meal) => (meal === lunch ? { ...meal, items } : meal)) }, check);
    return result.ok ? [{ items, name, grams }] : [];
  });
  if (!options.length) return [];
  const portion = Math.max(...options.map(({ grams }) => grams));
  return redDays(prepared.days, redMeatOf(snapshot, prepared.days), portion).map((day, index) => {
    const { items, name, grams } = options[index % options.length];
    return { day, mealId: lunch.id, name, grams, items: items.map(compose) };
  });
}

export type NutriDraft = {
  assessment: { id: string; date: string; get: number; weight: number };
  goal: (typeof GOALS)[number]; goals: string[]; days: DayId[]; meals: RawMeal[];
  /** Explicação escrita pelo modelo; vazia quando o rascunho veio das regras. */
  rationale: string; settings: MacroSettings;
  total: { kcal: number; protein: number; carbs: number; fat: number };
  warnings: string[];
  startKcal: number; fullKcal: number; habits?: Habits; split: Split | null;
  /** Dicas de adesão, pelo que a pessoa disse que atrapalha. */
  tips: string[];
  /** Almoços com carne vermelha e o total dela na semana, contando os dias que não mudam. */
  red: RedLunch[]; redTotal: number;
  /** Dieta que cada dia tinha quando o rascunho foi feito. */
  before: Partial<Record<DayId, string>>;
};

/** Transforma refeições já validadas, venham de regras ou de um modelo, no rascunho que a tela mostra. */
export function finishDraft(snapshot: OrbeSnapshot, prepared: Prepared, result: CoreResult): NutriDraft {
  if (!result.ok) throw new Error(result.error);
  const { assessment, goal, days, prompt } = prepared;
  const names = new Map([...prompt.catalog, ...prepared.red].map(({ key, name }) => [key, name]));
  const compose = ({ key, grams }: { key: string; grams: number }) => {
    const food = composedFood({ key, name: names.get(key) }, grams);
    if (!food?.nutritionVerified) throw new Error(`Não foi possível conferir a composição de ${names.get(key)}.`);
    return food;
  };
  const meals = prompt.mealSlots.map((slot): RawMeal => ({
    ...slot,
    items: result.draft.meals.find(({ id }) => id === slot.id)!.items.map(compose),
  }));
  const { p, c, g } = totalsOf(meals);
  const kcal = p * 4 + c * 4 + g * 9;
  const weight = assessment.weight!;
  const warnings = [...prepared.warnings];
  if (!prepared.split && p / weight < PROTEIN_PER_KG - 0.2) warnings.push('A proteína ficou abaixo do ponto de partida para este objetivo, por causa dos limites de porção e dos alimentos permitidos.');
  const red = redLunches(snapshot, prepared, result.draft.meals, compose);
  const used = new Set([...meals.flatMap((meal) => meal.items), ...red.flatMap(({ items }) => items)].map((item) => item.key));
  const left = prepared.wishes.filter(({ keys }) => !keys.some((key) => used.has(key)));
  if (left.length) warnings.push(`Preferências que não entraram: ${left.map(({ text }) => text).join(', ')}. O alimento está restrito, não coube nas regras ou só tem valor nutricional aproximado.`);
  for (const day of days) {
    const removed = mealsOf(snapshot, day).filter(({ id }) => !meals.some((meal) => meal.id === id));
    if (removed.length) warnings.push(`${DAYS.find(({ id }) => id === day)!.name}: sai a refeição ${removed.map(({ title }) => title ?? 'sem nome').join(', ')}.`);
  }
  return {
    assessment: { id: assessment.id, date: assessment.date, get: assessment.get!, weight }, goal, goals: prepared.goals, days, meals, warnings, rationale: '',
    red, redTotal: redMeatOf(snapshot, days) + red.reduce((sum, { grams }) => sum + grams, 0), startKcal: prepared.targets.kcal, fullKcal: prepared.fullKcal, habits: prepared.habits, split: prepared.split,
    tips: BARRIERS.filter(({ value }) => prepared.habits?.barriers.includes(value)).filter(({ value }) => value !== 'fome' || !prepared.split).map(({ tip }) => tip),
    settings: { kcal, proteinPerKg: p / weight, carbsPercent: (c * 400) / kcal, fatPercent: (g * 900) / kcal, assessmentWeight: weight, assessmentDate: assessment.date },
    total: { kcal, protein: p, carbs: c, fat: g },
    before: Object.fromEntries(days.map((day) => [day, dietKey(mealsOf(snapshot, day))])),
  };
}

export function createDraft(snapshot: OrbeSnapshot, days: DayId[], answers: NutriAnswers) {
  const prepared = prepareDraft(snapshot, days, answers);
  return finishDraft(snapshot, prepared, mealsByRules(prepared));
}

/** Refeição livre pedida junto com a dieta: nos dias escolhidos, ela entra no lugar de uma refeição do rascunho. */
export type FreePlan = { days: DayId[]; mealId: string; kcal: number | null };

/** Quanto cada dia com refeição livre fica; null quando as calorias dela não foram informadas. */
export function freeDayKcal(draft: NutriDraft, { mealId, kcal }: FreePlan) {
  const meal = draft.meals.find(({ id }) => id === mealId);
  if (kcal === null || !meal) return null;
  const { p, c, g } = totalsOf([meal]);
  return { replaced: p * 4 + c * 4 + g * 9, total: draft.total.kcal - (p * 4 + c * 4 + g * 9) + kcal };
}

/** Uma mudança por dia. Recusa se a avaliação ou a dieta mudou depois da revisão. */
export function draftChanges(draft: NutriDraft, snapshot: OrbeSnapshot, free: FreePlan | null = null): DietDraft[] {
  const latest = latestAssessment(snapshot);
  const { assessment } = draft;
  if (latest?.id !== assessment.id || latest.date !== assessment.date || latest.get !== assessment.get || latest.weight !== assessment.weight) {
    throw new Error('A avaliação mais recente mudou. Monte o rascunho de novo.');
  }
  return draft.days.map((day) => {
    const current = mealsOf(snapshot, day);
    if (dietKey(current) !== draft.before[day]) throw new Error('A dieta mudou depois do rascunho. Monte de novo para não apagar a mudança.');
    const meals = draft.meals.map((meal) => ({ ...copyOf(current.find(({ id }) => id === meal.id) ?? {}), ...copyOf(meal) }));
    // O título e o horário de cada dia continuam os dele.
    for (const meal of meals) {
      const own = current.find(({ id }) => id === meal.id);
      if (own) Object.assign(meal, { title: own.title, time: own.time });
      const redLunch = draft.red.find((entry) => entry.day === day && entry.mealId === meal.id);
      if (redLunch) meal.items = copyOf(redLunch.items);
      if (free?.mealId === meal.id && free.days.includes(day)) meal.items = [freeItem(free.kcal)];
    }
    return { kind: 'draft', day, before: draft.before[day]!, meals, settings: draft.settings, ...(draft.habits ? { habits: draft.habits } : {}) };
  });
}

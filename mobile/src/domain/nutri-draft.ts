/**
 * Rascunho de dieta por regras, sem modelo de IA. Parte só da avaliação mais recente salva.
 * São estimativas para revisar, não prescrição: nada é gravado antes de a pessoa aplicar.
 */
import { energyFactor, goalLabels, GOALS } from './goals.ts';
import { composedFood, copyOf, totalsOf, type MacroSettings, type RawMeal } from './engine.ts';
import { dietKey } from './diet.ts';
import { freeItem } from './free-meal.ts';
import { validateDietDraft, type CoreContext, type CoreMeals, type CoreResult } from './nutri-core.mjs';
import { foodCatalog, readFoodRules, type FoodRules } from './nutri-foods.ts';
import { solvePortions, type Portion } from './nutri-portions.ts';
import { DAYS, type DayId, type Measurement, type OrbeSnapshot } from './orbe-state.ts';

/** O que a avaliação guarda sobre a dieta. Texto vazio quer dizer "não informado", e não "nenhuma". */
export type Focus = { primary: string; mealCount: string; foodPreferences: string; foodRestrictions: string };
/** `focus` falta em dados lidos antes de o app guardar esse campo. */
export type AssessmentWithFocus = Measurement & { focus?: Focus };

/** Respostas da tela. `restrictions: null` significa que a pessoa ainda não respondeu; '' é "não tenho". */
export type NutriAnswers = { goal: string; /** Objetivos seguintes, em ordem. */ others?: string[]; mealCount: number; preferences: string; restrictions: string | null; removed: string[] };

/** Troca o dia inteiro e, como os alimentos são outros, apaga as marcações de consumo dele. Pode ser desfeita em Planejar. */
export type DietDraft = { kind: 'draft'; day: DayId; before: string; meals: RawMeal[]; settings: MacroSettings };

/** Ponto de partida quando não há meta salva, em g por kg de peso (Morton 2018, na base inicial do ORBE Nutri). */
export const PROTEIN_PER_KG = 1.6;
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
  targets: { kcal: number; protein: number; fat: number };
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
  const kcal = Math.round(assessment.get * energyFactor(goals)!);
  if (assessment.tmb && kcal < assessment.tmb) warnings.push('A meta ficou abaixo do metabolismo basal estimado. Converse com um profissional antes de seguir.');

  const catalog = foodCatalog().filter(({ key }) => !rules.excluded.has(key) && !answers.removed.includes(key));
  const slots = mealSlots(mealsOf(snapshot, days[0]), answers.mealCount);
  const shared = { mealSlots: slots, catalog };
  return {
    assessment, days, goal, goals, warnings, wishes: rules.preferred, preferred: rules.preferred.flatMap(({ keys }) => keys),
    known: new Set(days.flatMap((day) => mealsOf(snapshot, day).flatMap((meal) => meal.items.map((item) => item.key ?? '')))),
    targets: { kcal, protein: assessment.weight * PROTEIN_PER_KG, fat: (kcal * FAT_SHARE) / 9 },
    prompt: { ...shared,
      assessment: { date: assessment.date, weight: assessment.weight, bodyFatPercent: assessment.bodyFat, waist: assessment.waist, tmb: assessment.tmb, get: assessment.get,
        ...(assessment.body?.height ? { height: assessment.body.height } : {}), ...(assessment.body?.age ? { age: assessment.body.age } : {}), ...(assessment.body?.sex ? { sex: assessment.body.sex === 'male' ? 'masculino' : 'feminino' } : {}) },
      focus: { primary: goal.value, ordem: goalLabels(goals), foodPreferences: answers.preferences, foodRestrictions: typed } },
    // O gasto diário só existe quando idade, altura e sexo foram informados: aqui vai apenas essa confirmação, sem valores.
    // As restrições já saíram do catálogo; repetir o texto faria o site confundir "macarrão" com "maçã".
    check: { ...shared, assessment: { weight: assessment.weight, get: assessment.get, age: 1, height: 1, sex: 'informado' }, focus: { primary: goal.value } },
  };
}

const PROTEINS = ['frango', 'tilapia', 'atumAgua', 'patinhoMoido'];
const STARCHES = ['arroz', 'batataDoce', 'macarrao'];
const LEGUMES = ['feijao', 'lentilha', 'graoDeBico'];
const NUTS = ['nozes', 'castanhaPara', 'amendoim', 'chia'];
const FRUITS = ['morango', 'mamao', 'maca', 'abacaxi', 'uva'];

/** Escolhe os alimentos de cada refeição e os limites de porção. `large` acrescenta itens para metas altas. */
function menuFor({ prompt: { catalog, mealSlots: slots }, preferred, known }: Prepared, large: boolean): Portion[] {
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
  // A maçã é contada inteira (130 g): só cabe quando há uma única fruta no dia.
  const fruits = sorted(FRUITS).filter((key) => key !== 'maca' || !snacks.length);
  const fruitTurns = Math.min(snacks.length + 1, fruits.length * 2);
  const fruitMax = Math.min(150, Math.floor(200 / Math.max(1, fruitTurns) / 5) * 5);
  let turn = 0;
  const addFruit = (meal: string) => {
    if (turn >= fruitTurns) return;
    const key = fruits[turn++ % fruits.length];
    if (key === 'maca') return add(meal, key, 130, 130, 130, 130);
    // Mamão tem limite próprio de 160 g por dia, somando até duas porções.
    add(meal, key, 40, Math.min(100, fruitMax), key === 'mamao' ? Math.min(fruitMax, fruitTurns > fruits.length ? 80 : 150) : fruitMax);
  };
  const [protein, secondProtein] = sorted(PROTEINS);
  const [starch, secondStarch] = sorted(STARCHES);
  const [legume, secondLegume] = sorted(LEGUMES);
  const [nut, secondNut] = sorted(NUTS);

  for (const { id } of slots) {
    if (id === 'cafe') {
      add(id, 'aveia', 30, 50, 80);
      if (allowed.has('pao_frances')) add(id, 'pao_frances', 50, 50, large ? 200 : 100, 50);
      else add(id, sorted(['batataDoce', 'macarrao'])[0], 50, 150, 400);
      add(id, 'iogurte', 100, 170, 170);
      // Suplemento só entra quando a pessoa já usa ou pediu.
      if (rank('whey') < 2) add(id, 'whey', 15, 30, 40);
      addFruit(id);
      add(id, sorted(['abacate', ...NUTS])[0], 5, 40, 120);
      if (large) add(id, nut, 5, 20, 40);
      if (!allowed.has('iogurte')) add(id, secondNut, 5, 20, 50);
    } else if (id === 'almoco') {
      add(id, protein, 60, 120, 130);
      add(id, starch, 50, 150, large ? 450 : 350);
      add(id, legume, 50, 100, large ? 300 : 200);
      if (!protein) add(id, secondLegume, 50, 100, 300);
      if (large) add(id, secondStarch, 50, 150, 300);
      add(id, 'tomate', 50, 80, 100);
      add(id, 'azeite', 2, 6, 20, 1);
    } else if (id === 'jantar') {
      add(id, secondProtein && rank(secondProtein) === rank(protein) ? secondProtein : protein, 40, 90, 100);
      if (!protein) add(id, legume, 40, 80, 200);
      add(id, secondStarch ?? starch, 30, 80, 250);
      add(id, 'tomate', 50, 80, 100);
      add(id, 'azeite', 1, 3, 10, 1);
    } else {
      addFruit(id);
      add(id, nut, 5, 15, 40);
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
  for (const large of [false, true]) {
    const solved = solvePortions(menuFor(prepared, large), prepared.targets, sharesOf(prepared.prompt.mealSlots));
    const meals: CoreMeals = prepared.prompt.mealSlots.map(({ id }) => ({ id, items: solved.filter(({ meal }) => meal === id).map(({ key, grams }) => ({ key, grams })) }));
    result = validateDietDraft({ status: 'draft', meals }, prepared.check);
    if (result.ok) break;
  }
  return result.ok ? result : { ...result, error: `As regras não fecharam uma dieta segura com esses alimentos, por isso não há rascunho. Tente outro número de refeições ou libere algum alimento. Motivo: ${result.error}` };
}

export type NutriDraft = {
  assessment: { id: string; date: string; get: number; weight: number };
  goal: (typeof GOALS)[number]; goals: string[]; days: DayId[]; meals: RawMeal[];
  /** Explicação escrita pelo modelo; vazia quando o rascunho veio das regras. */
  rationale: string; settings: MacroSettings;
  total: { kcal: number; protein: number; carbs: number; fat: number };
  warnings: string[];
  /** Dieta que cada dia tinha quando o rascunho foi feito. */
  before: Partial<Record<DayId, string>>;
};

/** Transforma refeições já validadas, venham de regras ou de um modelo, no rascunho que a tela mostra. */
export function finishDraft(snapshot: OrbeSnapshot, prepared: Prepared, result: CoreResult): NutriDraft {
  if (!result.ok) throw new Error(result.error);
  const { assessment, goal, days, prompt } = prepared;
  const names = new Map(prompt.catalog.map(({ key, name }) => [key, name]));
  const meals = prompt.mealSlots.map((slot): RawMeal => ({
    ...slot,
    items: result.draft.meals.find(({ id }) => id === slot.id)!.items.map(({ key, grams }) => {
      const food = composedFood({ key, name: names.get(key) }, grams);
      if (!food?.nutritionVerified) throw new Error(`Não foi possível conferir a composição de ${names.get(key)}.`);
      return food;
    }),
  }));
  const { p, c, g } = totalsOf(meals);
  const kcal = p * 4 + c * 4 + g * 9;
  const weight = assessment.weight!;
  const warnings = [...prepared.warnings];
  if (p / weight < PROTEIN_PER_KG - 0.2) warnings.push('A proteína ficou abaixo do ponto de partida para este objetivo, por causa dos limites de porção e dos alimentos permitidos.');
  const used = new Set(meals.flatMap((meal) => meal.items.map((item) => item.key)));
  const left = prepared.wishes.filter(({ keys }) => !keys.some((key) => used.has(key)));
  if (left.length) warnings.push(`Preferências que não entraram: ${left.map(({ text }) => text).join(', ')}. O alimento está restrito, não coube nas regras ou só tem valor nutricional aproximado.`);
  for (const day of days) {
    const removed = mealsOf(snapshot, day).filter(({ id }) => !meals.some((meal) => meal.id === id));
    if (removed.length) warnings.push(`${DAYS.find(({ id }) => id === day)!.name}: sai a refeição ${removed.map(({ title }) => title ?? 'sem nome').join(', ')}.`);
  }
  return {
    assessment: { id: assessment.id, date: assessment.date, get: assessment.get!, weight }, goal, goals: prepared.goals, days, meals, warnings, rationale: '',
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
      if (free?.mealId === meal.id && free.days.includes(day)) meal.items = [freeItem(free.kcal)];
    }
    return { kind: 'draft', day, before: draft.before[day]!, meals, settings: draft.settings };
  });
}

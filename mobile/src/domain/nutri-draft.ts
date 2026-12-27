/**
 * Rascunho de dieta por regras, sem modelo de IA. Parte só da avaliação mais recente salva.
 * São estimativas para revisar, não prescrição: nada é gravado antes de a pessoa aplicar.
 */
import { goalLabels, goalRange, GOALS } from './goals.ts';
import { latestAssessment, type AssessmentWithFocus } from './latest-assessment.ts';
import { composedFood, copyOf, totalsOf, type MacroSettings, type RawMeal } from './engine.ts';
import { dietKey } from './diet.ts';
import { FRUITS, LEAVES, MIN_FRUIT, VEGETABLES } from './food-groups.ts';
import { freeItem } from './free-meal.ts';
import { ADHERENCE, BARRIERS, startingKcal, suggestsTreat, type Habits, type Split, type TrainingTime } from './habits.ts';
import { validateDietDraft, type CoreContext, type CoreMeals, type CoreResult } from './nutri-core.mjs';
import { exactFood, foodCatalog, onlySoyBlocksPowder, PEA_POWDER, readFoodRules, type FoodRules } from './nutri-foods.ts';
import { RED_KEYS, redDays, redMeatOf } from './red-meat.ts';
import { solvePortions, type Portion } from './nutri-portions.ts';
import { DAYS, type DayId, type OrbeSnapshot } from './orbe-state.ts';
import { withRealSpend } from './projection.ts';
import { CARE_TEXT, dotted, kcalFloor, needsCare, underweight, UNDERWEIGHT_TEXT } from './safety.ts';

/** Respostas da tela. `restrictions: null` significa que a pessoa ainda não respondeu; '' é "não tenho". */
export type NutriAnswers = { goal: string; /** Objetivos seguintes, em ordem. */ others?: string[]; mealCount: number; preferences: string; restrictions: string | null; /** Resposta de saúde; lista vazia é "ainda não respondeu". */ health: string[]; removed: string[]; /** Só para quem não pode com soja: já usa proteína de ervilha com "sem soja" no rótulo. */ peaPowder?: boolean; /** O que a pessoa come hoje e quanto costuma seguir. */ habits?: Habits; /** Porcentagens escolhidas à mão. */ split?: Split | null };

/** Troca o dia inteiro e, como os alimentos são outros, apaga as marcações de consumo dele. Pode ser desfeita em Planejar. */
export type DietDraft = { kind: 'draft'; day: DayId; before: string; meals: RawMeal[]; settings: MacroSettings; /** Anamnese usada na conta: fica guardada na conta da pessoa. */ habits?: Habits };

/** Ponto de partida para ganhar ou manter músculo, em g por kg (Morton 2018). A faixa, de 1,5 a 2,3, foi decidida por nutricionista em 26/12/2026. */
export const PROTEIN_PER_KG = 1.6;
/** A partir dos 60 anos, para manter o peso: faixa de 0,8 a 1,2 g por kg, decidida por nutricionista em 25/12/2026. A conta mira o meio dela. */
const SENIOR_PROTEIN = 1;
const SENIOR_AGE = 60;
/** Para manter o corpo como está, em qualquer idade: de 0,8 a 1,2 g por kg, decidida por nutricionista em 26/12/2026. */
const KEEP_PROTEIN = 1.2;
const MUSCLE_LEAST = 1.5;
const MUSCLE_MOST = 2.3;
const KEEP_LEAST = 0.8;
/** Para quem diz que a fome atrapalha. */
const HUNGER_PROTEIN = 1.8;
const FAT_SHARE = 0.25;
/** Acima disto, os limites de almoço e jantar não bastam e o café também leva proteína. */
const LEAN_BREAKFAST = 115;
/** Com muito peso, a proteína não cresce junto: a conta para no peso que daria IMC 30. Sem altura, vale o peso total. */
const HEAVY_BMI = 30;
export const proteinWeight = (weight: number, height?: number | null) => (height ? Math.min(weight, Math.round(HEAVY_BMI * (height / 100) ** 2)) : weight);
/** Até onde a proteína pode ceder para uma dieta sem carne fechar, em g por kg. */
const LEAST_PROTEIN = 1.1;
const MAIN_MEALS = ['cafe', 'almoco', 'jantar'];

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
  /** Peso usado na conta da proteína. */
  leanWeight: number;
  /** Proteína mais baixa, para manter o peso a partir dos 60 anos. */
  gentle: boolean;
  /** Só quer manter o corpo como está. */
  keeping: boolean;
  /** Quando treina quem gasta muito: a energia vai para antes e depois do treino. */
  training: TrainingTime | null;
  /** Um doce ou lanche gostoso por dia, dentro da meta. */
  treat: boolean;
  /** A proteína em pó é a de ervilha, sem soja, que a pessoa confirmou usar. */
  peaPowder: boolean;
  /** Sem carne e com uma medida de proteína em pó que não bastou: a conta parte de uma porção maior. */
  morePowder?: boolean;
  preferred: string[]; wishes: FoodRules['preferred']; known: Set<string>; warnings: string[];
};

/** Confere tudo o que o rascunho exige. Lança a explicação quando falta algo ou uma restrição não foi entendida. */
export function prepareDraft(snapshot: OrbeSnapshot, days: DayId[], answers: NutriAnswers): Prepared {
  if (!snapshot.plan) throw new Error('Atualize os dados da nuvem em Mais para montar uma dieta.');
  const latest = latestAssessment(snapshot);
  const assessment = latest && withRealSpend(snapshot, latest);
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
  if (assessment.get !== latest!.get) warnings.push(`Usei o gasto que está na sua meta, ${dotted(assessment.get)} kcal por dia, e não o da avaliação.`);
  const start = startingKcal(assessment.get, goals, habits)!;
  if (underweight(assessment.weight, assessment.body) && start.full < assessment.get) throw new Error(UNDERWEIGHT_TEXT);
  const floor = kcalFloor(assessment.tmb);
  // Subir até o piso só vale dentro da faixa do objetivo; fora dela, a conta não serve para esta pessoa.
  if (start.kcal < floor && floor > assessment.get * goalRange(goals)![1]) throw new Error(goal.value === 'manutenção' ? `O seu gasto estimado fica abaixo de ${dotted(floor)} kcal por dia, o mínimo seguro que eu uso. Para o seu corpo, a dieta precisa de um nutricionista.` : `Para este objetivo, a dieta ficaria abaixo de ${dotted(floor)} kcal por dia. Por segurança, escolha manter o peso ou monte com um nutricionista.`);
  const [kcal, fullKcal] = [Math.max(start.kcal, floor), Math.max(start.full, floor)];
  if (habits?.kcal && habits.kcal < assessment.get * 0.7) warnings.push('O que você disse comer hoje é bem menos do que o seu gasto estimado. É comum esquecer bebidas, óleo e beliscos. Por isso, a dieta não foi reduzida por causa desse número.');
  if (start.kcal < floor) warnings.push(`Subi a meta para ${dotted(floor)} kcal por dia, o mínimo seguro que eu uso para você.`);

  const leanWeight = proteinWeight(assessment.weight, assessment.body?.height);
  if (leanWeight < assessment.weight && !split) warnings.push(`Calculei a proteína para ${leanWeight} kg, e não para o seu peso total: com mais peso, a necessidade não cresce na mesma medida.`);
  const keeping = !split && goals.every((value) => value === 'manutenção');
  const gentle = keeping && (assessment.body?.age ?? 0) >= SENIOR_AGE;
  const training = !split && kcal > HEAVY && ['manha', 'tarde', 'noite'].includes(habits?.training ?? '') ? habits!.training! : null;
  const treat = habits?.treat ?? (suggestsTreat(assessment.body) || habits?.barriers.includes('doce') || Boolean(training));
  if (gentle) warnings.push('A partir dos 60 anos, para manter o peso, uso cerca de 1 g de proteína por kg. Se você tem doença nos rins ou perdeu peso sem querer, fale antes com um nutricionista.');
  if (training) warnings.push('Coloquei mais energia antes e depois do treino. O que sobra vai para os lanches.');
  const peaPowder = Boolean(answers.peaPowder) && onlySoyBlocksPowder(typed, answers.preferences);
  if (peaPowder) rules.excluded.delete('proteinaVegetal');
  const permitted = foodCatalog().filter(({ key }) => !rules.excluded.has(key) && !answers.removed.includes(key)).map((food) => (peaPowder && food.key === 'proteinaVegetal' ? { ...food, name: PEA_POWDER } : food));
  // A carne vermelha tem limite por semana: entra depois, só em alguns almoços.
  const catalog = permitted.filter(({ key }) => !RED_KEYS.includes(key));
  const red = permitted.filter(({ key }) => RED_KEYS.includes(key));
  const slots = mealSlots(mealsOf(snapshot, days[0]), answers.mealCount);
  const shared = { mealSlots: slots, catalog };
  return {
    leanWeight, gentle, keeping, training, treat, peaPowder, red, assessment, days, goal, goals, warnings, wishes: rules.preferred, preferred: rules.preferred.flatMap(({ keys }) => keys),
    known: new Set([...(habits?.foods ?? []).map(({ key }) => key), ...days.flatMap((day) => mealsOf(snapshot, day).flatMap((meal) => meal.items.map((item) => item.key ?? '')))]),
    targets: split ? { kcal, protein: (kcal * split.protein) / 400, fat: (kcal * split.fat) / 900 }
      : { kcal, protein: leanWeight * (gentle ? SENIOR_PROTEIN : keeping ? KEEP_PROTEIN : habits?.barriers.includes('fome') ? HUNGER_PROTEIN : PROTEIN_PER_KG), fat: (kcal * FAT_SHARE) / 9 },
    fullKcal, habits, split,
    prompt: { ...shared,
      assessment: { date: assessment.date, weight: assessment.weight, bodyFatPercent: assessment.bodyFat, waist: assessment.waist, tmb: assessment.tmb, get: assessment.get,
        ...(assessment.body?.height ? { height: assessment.body.height } : {}), ...(assessment.body?.age ? { age: assessment.body.age } : {}), ...(assessment.body?.sex ? { sex: assessment.body.sex === 'male' ? 'masculino' : 'feminino' } : {}) },
      focus: { primary: goal.value, ordem: goalLabels(goals), foodPreferences: answers.preferences, foodRestrictions: typed, metaCalorias: `cerca de ${kcal} kcal por dia`, ...habitsForModel(habits) } },
    // O gasto diário só existe quando idade, altura e sexo foram informados: aqui vai apenas essa confirmação, sem valores.
    // As restrições já saíram do catálogo; repetir o texto faria o site confundir "macarrão" com "maçã".
    check: { ...shared, ...(training ? { aroundTraining: true } : {}), assessment: { weight: assessment.weight, ...(split ? {} : { proteinWeight: leanWeight }), get: assessment.get, age: 1, height: 1, sex: 'informado' }, focus: { primary: goal.value } },
  };
}

const permittedKeys = ({ prompt }: Prepared) => new Set(prompt.catalog.map(({ key }) => key));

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

const PROTEINS = ['frango', 'tilapia', 'atumAgua', 'patinhoMoido', 'sardinha'];
const STARCHES = ['arroz', 'batataDoce', 'macarrao'];
const LEGUMES = ['feijao', 'lentilha', 'graoDeBico'];
const NUTS = ['nozes', 'amendoim', 'castanhaPara', 'chia'];

/** Para metas baixas com muitas refeições, `light` leva as oleaginosas para o café: os lanches ficam só com fruta. */
const HEAVY = 2600;
type Size = 'light' | 'usual' | 'full' | 'large' | 'larger' | 'huge';
/** Porções pequenas: de 60 a 120 kcal. */
const TREATS: Record<string, [number, number, number]> = { chocolate: [10, 15, 20], pacoca: [20, 20, 20], goiabada: [25, 25, 30], pipoca: [15, 20, 25] };
/** Segundo cardápio da semana: a mesma conta com outros alimentos. O que a pessoa prefere ou já come continua na frente. */
const SECOND: Record<string, string[]> = {
  frango: ['tilapia', 'frango', 'atumAgua'], arroz: ['macarrao', 'arroz', 'batataDoce'], feijao: ['lentilha', 'feijao', 'graoDeBico'], nozes: ['amendoim', 'nozes', 'castanhaPara', 'chia'],
  banana: ['laranja', 'pera', 'uva', 'morango', 'abacaxi', 'melancia', 'banana', 'mamao', 'maca'], brocolis: ['abobrinha', 'tomate', 'cenoura', 'brocolis'], alface: ['couve', 'alface'],
};
/** Escolhe os alimentos de cada refeição e os limites de porção. `large` acrescenta itens para metas altas. */
function menuFor({ prompt: { catalog, mealSlots: slots }, preferred, known, targets, keeping: gentle, training, treat, morePowder }: Prepared, size: Size, second = false): Portion[] {
  const small = size === 'light';
  const huge = size === 'huge';
  // Entre o grande e o enorme: um segundo cereal no almoço, em pouca quantidade.
  const larger = size === 'larger';
  // Só quem gasta muito precisa de dois acompanhamentos pesados na mesma refeição.
  const heavy = targets.kcal > HEAVY;
  const large = size === 'large' || larger || huge;
  // Mais comida sem nenhum prato gigante: a tentativa antes dos tamanhos grandes.
  const full = size === 'full';
  const allowed = new Map(catalog.map((food) => [food.key, food]));
  const rank = (key: string) => (preferred.includes(key) ? 0 : known.has(key) ? 1 : 2);
  const sorted = (pool: string[]) => ((second && SECOND[pool[0]]) || pool).filter((key) => allowed.has(key)).sort((a, b) => rank(a) - rank(b));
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
  // Quem gasta muito come fruta no almoço também: menos arroz para a mesma energia.
  // Quem gasta muito come banana nos dois cardápios: tem mais energia e deixa o almoço menor.
  const fruits = heavy && second && allowed.has('banana') ? ['banana', ...sorted(FRUITS).slice(1)] : sorted(FRUITS);
  const fruitMeals = ['cafe', ...snacks.map(({ id }) => id), 'almoco', 'jantar'].slice(0, Math.min(5, Math.max(MIN_FRUIT, snacks.length + (heavy ? 2 : 1))));
  const fruitTurns = Math.min(fruitMeals.length, fruits.length * 2);
  // Com mais refeições, cada porção pode ser menor: o dia continua com 240 g.
  const fruitMin = Math.max(50, Math.ceil((MIN_FRUIT * 80) / Math.max(MIN_FRUIT, fruitTurns) / 5) * 5);
  // Fruta demais nos lanches tiraria espaço do café e do almoço de quem gasta muito.
  const fruitMax = Math.min(heavy ? 110 : 150, Math.floor(430 / Math.max(1, fruitTurns) / 5) * 5);
  let turn = 0;
  const addFruit = (meal: string) => {
    if (turn >= fruitTurns || !fruitMeals.includes(meal)) return;
    const key = fruits[turn++ % fruits.length];
    if (key === 'maca') return add(meal, key, 130, 130, 130, 130);
    // Mamão tem limite próprio de 160 g por dia, somando até duas porções.
    add(meal, key, fruitMin, Math.min(100, fruitMax), key === 'mamao' ? Math.min(fruitMax, fruitTurns > fruits.length ? 80 : 150) : fruitMax);
  };
  // Sem laticínios, a sardinha em lata (com a espinha, que é macia) é a melhor fonte de cálcio da lista: entra no segundo cardápio.
  const dairyFree = !allowed.has('iogurte') && !allowed.has('leiteDesnatado');
  const [leanProtein, secondProtein] = sorted(PROTEINS);
  const sardines = dairyFree && second && allowed.has('sardinha') && rank(leanProtein) > 0;
  const protein = sardines ? 'sardinha' : leanProtein;
  // Quem gasta muito precisaria de macarrão e arroz no mesmo prato: melhor arroz no almoço e macarrão no jantar.
  const starches = sorted(STARCHES);
  const [starch, secondStarch] = heavy && starches[0] === 'macarrao' && starches[1] ? [starches[1], starches[0]] : starches;
  const [legume, secondLegume] = sorted(LEGUMES);
  const [nut, secondNut] = sorted(NUTS);
  // A porção diária de oleaginosas. A castanha-do-pará tem limite pequeno e só vem sozinha quando não há outra.
  const dailyNut = sorted(NUTS).find((key) => key !== 'castanhaPara') ?? nut;
  // O lanche do treino leva pão, fruta e leite; a gordura fica longe dele, porque demora a digerir.
  const [workoutSnack, late] = [workoutSnackOf(slots, training), training === 'tarde' || training === 'noite'];
  const nutMeal = (size === 'light' ? null : snacks.find(({ id }) => id !== workoutSnack)?.id) ?? 'cafe';
  const [vegetable, secondVegetable, thirdVegetable = vegetable] = sorted(VEGETABLES);
  const [leaf] = sorted(LEAVES);

  // Ovo primeiro; sem ele, frango desfiado ou atum, que combinam com o pão. Peixe assado, não.
  const breakfastMeat = ['ovo', 'frango', 'atumAgua'].filter((key) => allowed.has(key)).sort((a, b) => rank(a) - rank(b))[0];
  const moreProtein = targets.protein > LEAN_BREAKFAST;
  const soy = (second ? ['tofu', 'proteinaSoja'] : ['proteinaSoja', 'tofu']).filter((key) => allowed.has(key));
  // Sem carne e sem soja, o seitan traz proteína barata e com poucas calorias; o feijão do prato completa os aminoácidos.
  const plants = soy.length ? soy : ['glutenTrigo'].filter((key) => allowed.has(key));
  const [plantLunch, plantDinner = plantLunch] = plants;
  /** A texturizada é pesada seca: 30 g viram cerca de 90 g no prato. */
  const plantSize = (key: string | undefined, lunch: boolean): [number, number, number] =>
    key === 'glutenTrigo' ? (gentle ? [10, 15, 20] : lunch ? [20, 30, 40] : [15, 20, 30]) :
    key === 'tofu' ? (gentle ? [50, 80, 120] : lunch ? [100, 150, 200] : [80, 100, 150]) : gentle ? [10, 15, 25] : lunch ? [25, 40, 50] : [15, 25, 35];
  for (const { id } of slots) {
    if (id === 'cafe') {
      // Sem iogurte, o café também ficaria quase sem proteína. E o ovo entra para quem pediu ou já come.
      const lean = moreProtein || (breakfastMeat === 'ovo' && rank('ovo') < 2) || heavy || full || large || !allowed.has('iogurte');
      if (lean && breakfastMeat === 'ovo') add(id, 'ovo', 60, 120, 120, 60);
      else if (lean) add(id, breakfastMeat, 30, 60, 80);
      add(id, 'aveia', 30, 50, 80);
      if (allowed.has('pao_frances')) add(id, 'pao_frances', 50, 50, heavy && !larger && !huge ? (second ? 150 : 100) : large || full ? 200 : 100, 50);
      else {
        add(id, 'cuscuz', 50, 150, large ? 400 : 250);
        add(id, sorted(['batataDoce', 'macarrao'])[0], 50, 100, large ? 400 : 250);
      }
      if (huge && heavy) add(id, sorted(['batataDoce', 'cuscuz'])[0], 50, 150, 400);
      // Com lanche e gasto alto, o iogurte vai para o lanche e o café leva leite.
      if (heavy && snacks.length && allowed.has('leiteDesnatado') && allowed.has('iogurte')) add(id, 'leiteDesnatado', 200, 200, 300, 50);
      else add(id, 'iogurte', 100, 170, 170);
      // Suplemento só entra quando a pessoa já usa ou pediu.
      // Sem carne, até duas medidas por dia; com lanche, a segunda vai para ele.
      const scoops = !protein && !snacks.length ? 60 : 40;
      const least = morePowder ? scoops - 10 : 15;
      if (rank('whey') < 2) add(id, 'whey', least, Math.max(30, least), scoops);
      if (rank('proteinaVegetal') < 2) add(id, 'proteinaVegetal', least, Math.max(30, least), scoops);
      // Sem ovo nem carne, tofu mexido no pão.
      if (!breakfastMeat) add(id, 'tofu', 50, gentle ? 60 : 100, gentle ? 100 : 150);
      addFruit(id);
      if (id === nutMeal) add(id, dailyNut, 15, 20, 40);
      // Sem lanche, as oleaginosas do dia já estão no café: um segundo alimento gorduroso só se as calorias pedirem.
      const spread = sorted(['abacate', ...NUTS])[0];
      if (id !== nutMeal || size !== 'usual') add(id, spread, spread === 'abacate' ? 30 : 15, 40, heavy ? 60 : 120);
      if (large || (heavy && id !== nutMeal)) add(id, nut, 5, 20, large ? 40 : 25);
      if (!allowed.has('iogurte')) add(id, 'chia', 10, 15, 20);
      if (!allowed.has('iogurte') && !breakfastMeat) add(id, secondNut, 5, 20, 50);
    } else if (id === 'almoco') {
      if (sardines) add(id, protein, gentle ? 50 : 70, gentle ? 60 : 85, 100);
      else if (gentle) add(id, protein, 50, 70, 100);
      else add(id, protein, small || huge ? 60 : larger ? 110 : 120, 125, 130);
      add(id, starch, small ? 50 : 100, 150, late && !larger && !huge ? 220 : huge ? 500 : larger ? 360 : heavy ? 280 : large ? 340 : 300);
      add(id, legume, small || huge ? 50 : heavy ? 120 : 80, heavy ? 160 : 120, huge ? 400 : larger ? (heavy ? 300 : 200) : large && heavy ? 250 : 200);
      // Sem carne, soja e feijão completam a proteína: a texturizada em um cardápio e o tofu no outro.
      if (!protein) add(id, plantLunch, ...plantSize(plantLunch, true));
      if (!protein && !plantLunch) add(id, secondLegume, 50, 100, 300);
      // Um cereal só por prato; dois, só para quem gasta tanto que não há outro jeito.
      // Arroz com batata-doce combina melhor do que arroz com macarrão.
      if ((huge || larger) && heavy) add(id, starch !== 'batataDoce' && allowed.has('batataDoce') ? 'batataDoce' : secondStarch, 50, 100, huge ? 450 : 250);
      add(id, vegetable, 80, 100, 100);
      add(id, secondVegetable, 80, 100, 120);
      // Sem laticínios, a couve ajuda no cálcio.
      if (!allowed.has('iogurte') && allowed.has('couve')) add(id, 'couve', 60, 80, 100);
      else add(id, leaf, 30, 40, 60);
      if (dairyFree) add(id, 'gergelim', sardines ? 10 : 15, sardines ? 10 : 15, 20);
      add(id, 'azeite', sardines ? 2 : 4, sardines ? 3 : 7, 20, 1);
      addFruit(id);
    } else if (id === 'jantar') {
      add(id, secondProtein && rank(secondProtein) === rank(protein) ? secondProtein : protein, gentle ? 40 : small || huge ? 40 : sardines ? 100 : heavy && !larger ? 80 : 70, gentle ? 50 : sardines ? 100 : 90, gentle ? 80 : 100);
      if (!protein) add(id, plantDinner, ...plantSize(plantDinner, false));
      if (!protein) add(id, legume, 40, 80, plantDinner ? 120 : 200);
      add(id, secondStarch ?? starch, small ? 30 : 80, 120, huge ? 450 : larger || late ? 350 : large ? 300 : 250);
      add(id, thirdVegetable, 80, 100, 100);
      add(id, 'azeite', sardines ? 3 : 2, 3, 10, 1);
      addFruit(id);
    } else {
      addFruit(id);
      const powder = POWDERS.find((key) => rank(key) < 2);
      if (powder && !protein && !gentle && id === snacks[0]?.id) add(id, powder, morePowder ? 20 : 10, 20, 30);
      // Proteína também no lanche de quem gasta muito.
      if (heavy && allowed.has('leiteDesnatado') && allowed.has('iogurte')) {
        if (id === snacks[0]?.id) add(id, 'iogurte', 100, 170, 170);
        else add(id, 'leiteDesnatado', 200, 200, 200, 200);
      }
      if (id === workoutSnack) {
        add(id, 'pao_frances', 50, 100, 100, 50);
        continue;
      }
      if (id === nutMeal) add(id, dailyNut, 15, 20, 40);
      else if (large) add(id, nut, 10, 10, heavy && !huge ? 10 : 40);
      if (huge || (full && id === snacks[0]?.id && !(heavy && second))) add(id, 'pao_frances', 50, 50, 100, 50);
    }
  }
  // Sobremesa do almoço ou parte do lanche. O segundo cardápio traz outro.
  if (treat) {
    const sweet = sorted(second ? ['pacoca', 'goiabada', 'pipoca', 'chocolate'] : ['chocolate', 'goiabada', 'pacoca', 'pipoca'])[0];
    const place = snacks.filter(({ id }) => id !== workoutSnack).at(-1)?.id ?? 'almoco';
    if (sweet) add(place, sweet, ...TREATS[sweet]);
  } else if (preferred.includes('chocolate')) add(snacks[0]?.id ?? 'cafe', 'chocolate', 10, 15, 25);
  return portions;
}

/** Lanche mais perto do treino: o da manhã depois dele, ou o último antes do jantar. */
function workoutSnackOf(slots: Slot[], training: TrainingTime | null) {
  const before = slots.slice(0, slots.findIndex(({ id }) => id === 'jantar')).filter(({ id }) => !MAIN_MEALS.includes(id));
  if (training === 'manha') return before.length > 1 ? before[0].id : undefined;
  return training === 'tarde' || training === 'noite' ? before.at(-1)?.id : undefined;
}
/** Energia em volta do treino. O que sobra vai para os outros lanches. Null: vale a divisão de sempre. */
function aroundTraining(slots: Slot[], training: TrainingTime | null) {
  const snack = workoutSnackOf(slots, training);
  if (!training || (training === 'manha' && !snack)) return null;
  const main: Record<string, number> = training === 'manha' ? { cafe: 0.34, almoco: 0.34, jantar: 0.13 } : snack ? { cafe: 0.28, almoco: 0.29, jantar: 0.21 } : { cafe: 0.33, almoco: 0.36, jantar: 0.31 };
  const others = slots.filter(({ id }) => !MAIN_MEALS.includes(id) && id !== snack).length;
  const weights = slots.map(({ id }) => main[id] ?? (id === snack ? 0.14 : 0.08 / others));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return Object.fromEntries(slots.map(({ id }, index) => [id, weights[index] / total]));
}

const SHARES: Record<string, number> = { cafe: 0.39, almoco: 0.39, jantar: 0.15 };
/** Sem lanche vale a divisão do site: 45%, 40% e 15%. */
function sharesOf(slots: Slot[], training: TrainingTime | null = null) {
  const around = aroundTraining(slots, training);
  if (around) return around;
  const snacks = slots.filter(({ id }) => !MAIN_MEALS.includes(id)).length;
  const weights = slots.map(({ id }) => (snacks ? SHARES[id] ?? 0.07 / snacks : { cafe: 0.45, almoco: 0.4, jantar: 0.15 }[id]!));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return Object.fromEntries(slots.map(({ id }, index) => [id, weights[index] / total]));
}

/** `startKcal` é a meta que fechou, quando não foi a primeira. */
type RulesResult = CoreResult & { startKcal?: number; /** Meta de proteína que fechou, quando precisou ceder. */ protein?: number };
/** Whey primeiro: tem mais proteína com menos calorias. Quem não come leite fica com a vegetal. */
const POWDERS = ['whey', 'proteinaVegetal'];
/** Monta as refeições com regras. Sem carne nem peixe e com objetivo de músculo, uma proteína em pó entra só quando a comida não chega à faixa. */
export function mealsByRules(prepared: Prepared, second = false, least = prepared.leanWeight * (prepared.keeping ? KEEP_LEAST : LEAST_PROTEIN)): RulesResult {
  const food = rulesMenu(prepared, second, least);
  const permitted = permittedKeys(prepared);
  const enough = food.ok && food.draft.targets.protein >= prepared.leanWeight * MUSCLE_LEAST;
  if (enough || prepared.split || prepared.keeping || PROTEINS.some((key) => permitted.has(key))) return food;
  let best = food;
  for (const [key, morePowder] of POWDERS.filter((powder) => permitted.has(powder)).flatMap((powder) => [[powder, false], [powder, true]] as const)) {
    const powder = rulesMenu({ ...prepared, morePowder, preferred: [...prepared.preferred, key] }, second, least);
    if (powder.ok && (!best.ok || powder.draft.targets.protein > best.draft.targets.protein)) best = powder;
    if (best.ok && best.draft.targets.protein >= prepared.leanWeight * MUSCLE_LEAST) break;
  }
  return best;
}

/** Tudo passa pelo mesmo validador que o site usa para a IA. */
function rulesMenu(prepared: Prepared, second: boolean, least: number): RulesResult {
  const { kcal } = prepared.targets;
  let first: RulesResult | null = null;
  // Começo suave perto do limite da faixa pode não fechar por causa do arredondamento: tenta a meta cheia antes de desistir.
  for (const goal of [...new Set([kcal, Math.round((kcal + prepared.fullKcal) / 2), prepared.fullKcal])]) {
    const factor = goal / kcal;
    const targets = { kcal: goal, protein: prepared.split ? prepared.targets.protein * factor : prepared.targets.protein, fat: prepared.targets.fat * factor };
    const result = closestMenu({ ...prepared, targets }, second);
    if (result.ok) return goal === kcal ? result : { ...result, startKcal: goal };
    first ??= result;
  }
  // Se o doce não couber na conta, a dieta sai sem ele.
  if (prepared.treat) return rulesMenu({ ...prepared, treat: false }, second, least);
  // Sem carne, a proteína toda viria de feijão e lentilha, e as calorias passariam da meta: ela cede aos poucos, até 1,1 g por kg, e a pessoa é avisada.
  const less = prepared.targets.protein * 0.9;
  if (!prepared.split && !prepared.gentle && less >= least) {
    const given = rulesMenu({ ...prepared, targets: { ...prepared.targets, protein: less } }, second, least);
    return given.ok ? { protein: less, ...given } : given;
  }
  return first!;
}

function closestMenu(prepared: Prepared, second: boolean): CoreResult {
  let result: CoreResult = { ok: false, error: 'Não foi possível montar o rascunho.' };
  const { targets, split } = prepared;
  let best = Infinity;
  let chosen: CoreResult | null = null;
  // Se as porcentagens pedidas não cabem nos limites de porção, chega o mais perto que dá, em vez de recusar.
  const usual = { kcal: targets.kcal, protein: prepared.leanWeight * PROTEIN_PER_KG, fat: (targets.kcal * FAT_SHARE) / 9 };
  const between = (part: number) => ({ kcal: targets.kcal, protein: usual.protein + (targets.protein - usual.protein) * part, fat: usual.fat + (targets.fat - usual.fat) * part });
  for (const part of split ? [1, 0.75, 0.5, 0.25] : [1]) for (const size of ['usual', 'full', 'large', 'larger', 'huge', 'light'] as const) {
    // Porções pequenas só quando nada mais fecha.
    if (size === 'light' && chosen && !split) break;
    // Um prato com dois acompanhamentos pesados só se nada antes chegou perto.
    if (size === 'larger' && !split && best < targets.kcal * 0.04) break;
    if (part < 1 && chosen) break;
    const solved = solvePortions(menuFor(prepared, size, second), split ? between(part) : targets, sharesOf(prepared.prompt.mealSlots, prepared.training), split ? 5 : 1);
    const meals: CoreMeals = prepared.prompt.mealSlots.map(({ id }) => ({ id, items: solved.filter(({ meal }) => meal === id).map(({ key, grams }) => ({ key, grams })) }));
    result = validateDietDraft({ status: 'draft', meals }, prepared.check);
    if (!result.ok) continue;
    const { kcal, protein, fat } = result.draft.targets;
    // Com porcentagens pedidas, fica o cardápio que chega mais perto delas. Sem elas, o que chega mais perto das calorias e da proteína.
    const miss = split ? Math.abs(protein - targets.protein) * 4 + Math.abs(fat - targets.fat) * 9 : Math.abs(kcal - targets.kcal) + Math.max(0, targets.protein - protein) * 4;
    if (!split && miss < targets.kcal * 0.025) return result;
    if (miss < best) [best, chosen] = [miss, result];
  }
  result = chosen ?? result;
  return result.ok ? result : { ok: false, error: 'Não consegui fechar uma dieta segura com esses alimentos. Tente outro número de refeições por dia ou libere algum alimento que você tirou.' };
}

/** Escolhe `count` dias, alternando entre os dois cardápios e espaçando dentro de cada um. */
function balancedDays(days: DayId[], second: DayId[], count: number): DayId[] {
  const spread = (list: DayId[], amount: number) => list.filter((_, index) => Math.floor(((index + 1) * amount) / list.length) > Math.floor((index * amount) / list.length));
  const some = Math.min(second.length, Math.floor(count / 2));
  const chosen = [...spread(days.filter((day) => !second.includes(day)), count - some), ...spread(second, some)];
  return days.filter((day) => chosen.includes(day));
}

const listText = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}` : names.join(''));
/** Com menos dias que isto, a dieta é a mesma em todos. */
const MIN_VARIED = 4;

/** Almoço de um dia com carne vermelha, já conferido. */
export type RedLunch = { day: DayId; mealId: string; items: RawMeal['items']; name: string; grams: number };

/** Porção menor que esta não vale um almoço. */
const MIN_RED = 75;
type RedOption = { mealId: string; items: { key: string; grams: number }[]; name: string; grams: number };
/** Troca a carne do almoço por carne vermelha com a mesma proteína e tira azeite para compensar a gordura. */
function redOptions(prepared: Prepared, meals: CoreMeals): RedOption[] {
  const lunch = meals.find(({ id }) => id === 'almoco');
  const lean = lunch?.items.find(({ key }) => PROTEINS.includes(key));
  if (!lunch || !lean) return [];
  const foods = new Map([...prepared.prompt.catalog, ...prepared.red].map((food) => [food.key, food.per100]));
  const check = { ...prepared.check, catalog: [...prepared.prompt.catalog, ...prepared.red] };
  return [...prepared.red].sort((a, b) => Number(prepared.preferred.includes(b.key)) - Number(prepared.preferred.includes(a.key))).flatMap(({ key, name }) => {
    const { p, g } = foods.get(key)!;
    const grams = Math.min(130, Math.max(MIN_RED, Math.round((foods.get(lean.key)!.p * lean.grams) / p / 5) * 5));
    const extra = (g * grams - foods.get(lean.key)!.g * lean.grams) / 100;
    const items = lunch.items.map((item) => (item === lean ? { key, grams } : item.key === 'azeite' ? { key: item.key, grams: Math.max(4, Math.round(item.grams - extra)) } : item));
    const result = validateDietDraft({ status: 'draft', meals: meals.map((meal) => (meal === lunch ? { ...meal, items } : meal)) }, check);
    return result.ok ? [{ mealId: lunch.id, items, name, grams }] : [];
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
  /** Outro cardápio com a mesma conta, em dias alternados; null com poucos dias ou quando não fechou. */
  second: { days: DayId[]; meals: RawMeal[]; settings: MacroSettings } | null;
  /** Almoços com carne vermelha e o total dela na semana, contando os dias que não mudam. */
  red: RedLunch[]; redTotal: number;
  /** Dieta que cada dia tinha quando o rascunho foi feito. */
  before: Partial<Record<DayId, string>>;
};

/** Transforma refeições já validadas, venham de regras ou de um modelo, no rascunho que a tela mostra. */
export function finishDraft(snapshot: OrbeSnapshot, prepared: Prepared, result: RulesResult, other: CoreResult | null = null): NutriDraft {
  if (!result.ok) throw new Error(result.error);
  const { assessment, goal, days, prompt } = prepared;
  const names = new Map([...prompt.catalog, ...prepared.red].map(({ key, name }) => [key, name]));
  const compose = ({ key, grams }: { key: string; grams: number }) => {
    const food = composedFood({ key, name: names.get(key) }, grams);
    if (!food || !exactFood(food)) throw new Error(`Não foi possível conferir a composição de ${names.get(key)}.`);
    return food;
  };
  const composed = (list: CoreMeals) => prompt.mealSlots.map((slot): RawMeal => ({ ...slot, items: list.find(({ id }) => id === slot.id)!.items.map(compose) }));
  const weight = assessment.weight!;
  const restrictions = String(prompt.focus?.foodRestrictions ?? '');
  const settingsOf = (list: RawMeal[]): MacroSettings => {
    const { p, c, g } = totalsOf(list);
    const kcal = p * 4 + c * 4 + g * 9;
    return { kcal, proteinPerKg: p / weight, carbsPercent: (c * 400) / kcal, fatPercent: (g * 900) / kcal, assessmentWeight: weight, assessmentDate: assessment.date, ...(restrictions ? { restrictions } : {}) };
  };
  const meals = composed(result.draft.meals);
  const { p, c, g } = totalsOf(meals);
  const kcal = p * 4 + c * 4 + g * 9;
  const otherMeals = other?.ok && days.length >= MIN_VARIED ? composed(other.draft.meals) : null;
  const second = otherMeals && { days: days.filter((_, index) => index % 2), meals: otherMeals, settings: settingsOf(otherMeals) };
  const warnings = [...prepared.warnings];
  const keys = new Set([...meals, ...(second?.meals ?? [])].flatMap(({ items }) => items.map(({ key }) => key)));
  const fiber = meals.flatMap(({ items }) => items).reduce((sum, item) => sum + (Number(item.f) || 0), 0);
  if (fiber > 60) warnings.push(`Esta dieta tem bastante fibra, cerca de ${Math.round(fiber)} g por dia. Aumente aos poucos e beba bastante água. Se der gases ou desconforto, reduza o feijão e fale com um nutricionista.`);
  if (!keys.has('iogurte')) warnings.push(`Esta dieta não tem leite nem derivados, então o cálcio pode ficar baixo. Coloquei ${listText(['sardinha', 'couve', 'gergelim', 'chia'].filter((key) => keys.has(key)).map((key) => ({ sardinha: 'sardinha em lata, para comer com a espinha', couve: 'couve', gergelim: 'gergelim', chia: 'chia' })[key]!))} para ajudar, mas pode não bastar: pergunte a um nutricionista sobre bebida vegetal com cálcio.`);
  if (!keys.has('iogurte') && keys.has('aveia')) warnings.push('A aveia do café vai bem amassada com a fruta ou cozida em água.');
  const beef = redOptions(prepared, result.draft.meals);
  const otherBeef = second && other?.ok ? redOptions(prepared, other.draft.meals) : [];
  // A menor porção decide quantos dias: assim a semana chega ao mínimo com qualquer dos cardápios.
  const wantedRed = beef.length ? redDays(days, redMeatOf(snapshot, days), Math.min(...[...beef, ...otherBeef].map(({ grams }) => grams))) : [];
  // Metade em cada cardápio: assim nenhum almoço some da semana.
  const redOn = second ? balancedDays(days, second.days, wantedRed.length) : wantedRed;
  const red = beef.length ? redOn.map((day, index): RedLunch => {
    const options = second?.days.includes(day) && otherBeef.length ? otherBeef : beef;
    const chosen = options[index % options.length];
    return { ...chosen, day, items: chosen.items.map(compose) };
  }) : [];
  // Cada dia como ele fica, com o almoço de carne vermelha quando houver.
  const daily = days.map((day) => {
    const base = second?.days.includes(day) ? second.meals : meals;
    const lunch = red.find((entry) => entry.day === day);
    return totalsOf(lunch ? base.map((meal) => (meal.id === lunch.mealId ? { ...meal, items: lunch.items } : meal)) : base).p;
  });
  const inPerKg = (grams: number) => Number((grams / prepared.leanWeight).toFixed(1));
  const [perKg, most] = [inPerKg(Math.min(...daily)), inPerKg(Math.max(...daily))];
  if (!prepared.split && !prepared.keeping && most > MUSCLE_MOST) warnings.push(`A proteína chega a cerca de ${String(most).replace('.', ',')} g por kg, acima da faixa para este objetivo (de 1,5 a 2,3). Um nutricionista pode ajustar.`);
  if (prepared.keeping && most > KEEP_PROTEIN) warnings.push(`A proteína chega a cerca de ${String(most).replace('.', ',')} g por kg em alguns dias, acima da faixa para manter o corpo (de 0,8 a 1,2), por causa das porções mínimas das refeições.`);
  if (!prepared.split && !prepared.gentle && perKg < (prepared.keeping ? KEEP_LEAST : MUSCLE_LEAST)) warnings.push(`A proteína ficou em cerca de ${String(perKg).replace('.', ',')} g por kg, abaixo da faixa para este objetivo (de ${prepared.keeping ? '0,8 a 1,2' : '1,5 a 2,3'}), por causa dos limites de porção e dos alimentos permitidos.${prepared.keeping || keys.has('whey') || keys.has('proteinaVegetal') ? ' Um nutricionista pode ajudar a completar.' : permittedKeys(prepared).has('whey') ? ' Escrever whey nas preferências pode ajudar, mas talvez não baste.' : permittedKeys(prepared).has('proteinaVegetal') ? ' Escrever proteína vegetal nas preferências pode ajudar, mas talvez não baste.' : ' Uma proteína em pó que você possa usar ajuda a completar.'}`);
  if (keys.has('whey') && !prepared.preferred.includes('whey') && !prepared.known.has('whey')) warnings.push('Incluí whey porque só a comida não chegava à faixa de proteína. A quantidade muda com a marca: confira o rótulo. Se você não usa, tire esse alimento e monte de novo.');
  if (keys.has('glutenTrigo')) warnings.push('Para o seitan, misture o glúten de trigo com água e tempero até virar massa e cozinhe em fatias. Ele é pesado seco. Leia o rótulo: seitan pronto costuma levar molho de soja. Não serve para quem não pode com glúten ou trigo.');
  if (prepared.peaPowder && keys.has('proteinaVegetal')) warnings.push('A proteína em pó desta dieta é só a de ervilha, com “sem soja” no rótulo. Confira a cada compra: outras marcas podem ter soja.');
  else if (keys.has('proteinaVegetal') && !prepared.preferred.includes('proteinaVegetal') && !prepared.known.has('proteinaVegetal')) warnings.push('Incluí proteína vegetal em pó porque só a comida não chegava à faixa de proteína. A quantidade muda com a marca: confira o rótulo. Se você não usa, tire esse alimento e monte de novo.');
  if (!red.length && ![...PROTEINS, 'ovo', 'iogurte', 'whey'].some((key) => keys.has(key))) warnings.push('Sem nenhum alimento de origem animal, a vitamina B12 precisa vir de suplemento. Fale com um nutricionista ou médico.');
  const used = new Set([...[...meals, ...(second?.meals ?? [])].flatMap((meal) => meal.items), ...red.flatMap(({ items }) => items)].map((item) => item.key));
  const left = prepared.wishes.filter(({ keys }) => !keys.some((key) => used.has(key)));
  if (left.length) warnings.push(`Preferências que não entraram: ${left.map(({ text }) => text).join(', ')}. O alimento está restrito, não coube nas regras ou só tem valor nutricional aproximado.`);
  for (const day of days) {
    const removed = mealsOf(snapshot, day).filter(({ id }) => !meals.some((meal) => meal.id === id));
    if (removed.length) warnings.push(`${DAYS.find(({ id }) => id === day)!.name}: sai a refeição ${removed.map(({ title }) => title ?? 'sem nome').join(', ')}.`);
  }
  return {
    assessment: { id: assessment.id, date: assessment.date, get: assessment.get!, weight }, goal, goals: prepared.goals, days, meals, warnings, rationale: '',
    second, red, redTotal: redMeatOf(snapshot, days) + red.reduce((sum, { grams }) => sum + grams, 0), startKcal: result.startKcal ?? prepared.targets.kcal, fullKcal: prepared.fullKcal, habits: prepared.habits, split: prepared.split,
    tips: BARRIERS.filter(({ value }) => prepared.habits?.barriers.includes(value)).filter(({ value }) => value !== 'fome' || !prepared.split).map(({ tip }) => tip),
    settings: settingsOf(meals),
    total: { kcal, protein: p, carbs: c, fat: g },
    before: Object.fromEntries(days.map((day) => [day, dietKey(mealsOf(snapshot, day))])),
  };
}

/** Rascunho por regras, com os dois cardápios da semana. */
export const draftByRules = (snapshot: OrbeSnapshot, prepared: Prepared) => {
  const first = mealsByRules(prepared);
  // O segundo cardápio não cede mais proteína do que o primeiro: se não fechar assim, a semana repete o primeiro.
  return finishDraft(snapshot, prepared, first, prepared.days.length >= MIN_VARIED ? mealsByRules(prepared, true, first.protein ?? prepared.targets.protein) : null);
};

export function createDraft(snapshot: OrbeSnapshot, days: DayId[], answers: NutriAnswers) {
  return draftByRules(snapshot, prepareDraft(snapshot, days, answers));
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
  if (latest?.id !== assessment.id || latest.date !== assessment.date || withRealSpend(snapshot, latest).get !== assessment.get || latest.weight !== assessment.weight) {
    throw new Error('A avaliação mais recente mudou. Monte o rascunho de novo.');
  }
  return draft.days.map((day) => {
    const current = mealsOf(snapshot, day);
    if (dietKey(current) !== draft.before[day]) throw new Error('A dieta mudou depois do rascunho. Monte de novo para não apagar a mudança.');
    const varied = draft.second?.days.includes(day) ? draft.second : draft;
    const meals = varied.meals.map((meal) => ({ ...copyOf(current.find(({ id }) => id === meal.id) ?? {}), ...copyOf(meal) }));
    // O título e o horário de cada dia continuam os dele.
    for (const meal of meals) {
      const own = current.find(({ id }) => id === meal.id);
      if (own) Object.assign(meal, { title: own.title, time: own.time });
      const redLunch = draft.red.find((entry) => entry.day === day && entry.mealId === meal.id);
      if (redLunch) meal.items = copyOf(redLunch.items);
      if (free?.mealId === meal.id && free.days.includes(day)) meal.items = [freeItem(free.kcal)];
    }
    return { kind: 'draft', day, before: draft.before[day]!, meals, settings: varied.settings, ...(draft.habits ? { habits: draft.habits } : {}) };
  });
}

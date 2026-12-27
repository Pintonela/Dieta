/** Leitura do backup JSON exportado pelo ORBE web. Sem dependências de interface. */
import type { MacroSettings, MacroTotals, RawMeal } from './engine.ts';
import { parseHabits, type Habits } from './habits.ts';
import { extraItem, extrasOn, parseDiary, type Diary } from './diary.ts';
import { readFreeOriginals } from './free-meal.ts';

export type DayId = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';

export type Macros = { kcal: number; protein: number; carbs: number; fat: number };
/** `grams` e `key` faltam em dados salvos por versões antigas do app: buscar da nuvem os completa. */
export type FoodItem = Macros & { name: string; quantity: string; grams?: number | null; key?: string;
  /** `null` ou ausente é não informado, e não zero. */
  fiber?: number | null;
  /** Presente quando o alimento foi trocado: é o que volta em "Voltar ao original". */
  original?: FoodItem;
};
export type Water = Partial<Record<DayId, { ml: number; date: string }>>;
export type Meal = { id: string; title: string; time: string; items: FoodItem[] };
export type Measurement = {
  id: string;
  date: string;
  weight: number | null;
  bodyFat: number | null;
  waist: number | null;
  /** Ausentes em dados salvos por versões antigas do app. */
  method?: string;
  leanMass?: number | null;
  fatMass?: number | null;
  /** Metabolismo basal e gasto diário, só quando a avaliação tinha tudo para calcular. */
  tmb?: number | null;
  get?: number | null;
  /** Objetivo, refeições, preferências e restrições. Vazio é "não informado", e não "nenhuma". */
  focus?: { primary: string; mealCount: string; foodPreferences: string; foodRestrictions: string } & { [Field in 'secondary' | 'tertiary' | 'trainingDays' | 'trainingFrequency' | 'trainingType' | 'trainingLevel' | 'health']?: string };
  /** O que a pessoa informou na própria avaliação; `null` é não informado. */
  body?: { height: number | null; age: number | null; sex: 'male' | 'female' | null };
};

export type TemplateSummary = MacroTotals & { id: string; name: string; createdAt: string; mealCount: number };
/** O que o planejamento precisa além das refeições: dieta completa, metas e modelos. */
export type DietPlan = {
  meals: Partial<Record<DayId, RawMeal[]>>;
  /** Dieta de antes do primeiro ajuste, de onde os próximos ajustes partem. */
  bases: Partial<Record<DayId, RawMeal[]>>;
  settings: Partial<Record<DayId, Partial<MacroSettings>>>;
  priorities: Partial<Record<DayId, string[]>>;
  /** Dias com uma versão anterior guardada na nuvem. */
  revertible: DayId[];
  /** Chave `dia:refeição` de cada refeição livre e os alimentos que voltam ao desfazer. Ausente em dados antigos. */
  freeOriginals?: Record<string, string[]>;
  templates: TemplateSummary[];
  projection: { getDaily: number | null; targetBf: number | null };
};

/** Só o que o app usa. Fotos e exames do backup não são copiados para o aparelho. */
export type OrbeSnapshot = {
  schema: 1;
  importedAt: string;
  /** Ausente em dados salvos antes do login na nuvem: vieram de um backup. */
  source?: 'backup' | 'cloud';
  /** Código da conta de onde vieram os dados: ao entrar com outra, o que está no aparelho não se mistura. */
  account?: string;
  /** Só a conta do dono tem a chave do Hevy no servidor. */
  hevy?: boolean;
  mealsByDay: Partial<Record<DayId, Meal[]>>;
  /** Chave `dia:refeição:índice` e data local (AAAA-MM-DD) em que o item foi marcado. */
  consumedOn: Record<string, string>;
  /** Data em que o item foi marcado ou desmarcado: diz se o dia foi todo registrado. */
  loggedOn?: Record<string, string>;
  /** Água de cada dia da semana, com a data em que foi anotada. Sem data não entra: pode ser da semana passada. */
  water?: Water;
  /** Por data: o que foi comido, o que veio de fora do plano e o peso. */
  diary?: Diary;
  /** Última anamnese da alimentação, guardada ao aplicar uma dieta. */
  habits?: Habits;
  plan?: DietPlan;
  measurements: Measurement[];
};

/** “todo domingo”, “toda segunda”. Recebe o nome em minúsculas. */
export const everyDay = (name = '') => `${/^(sábado|domingo)/.test(name) ? 'todo' : 'toda'} ${name}`;
export const DAYS: { id: DayId; short: string; name: string }[] = [
  { id: 'seg', short: 'Seg', name: 'Segunda-feira' },
  { id: 'ter', short: 'Ter', name: 'Terça-feira' },
  { id: 'qua', short: 'Qua', name: 'Quarta-feira' },
  { id: 'qui', short: 'Qui', name: 'Quinta-feira' },
  { id: 'sex', short: 'Sex', name: 'Sexta-feira' },
  { id: 'sab', short: 'Sáb', name: 'Sábado' },
  { id: 'dom', short: 'Dom', name: 'Domingo' },
];

/** A avaliação criada automaticamente pelo ORBE web é fictícia e nunca conta. */
const PLACEHOLDER_MEASUREMENT_ID = 'm-init';

type Dict = Record<string, unknown>;

const isDict = (value: unknown): value is Dict =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const amount = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
/** Ausente é diferente de zero: medidas não informadas ficam como null. */
const measured = (value: unknown) => {
  const number = Number(value);
  return value !== '' && value != null && Number.isFinite(number) && number > 0 ? number : null;
};

export function localDateKey(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dayIdOf(date = new Date()): DayId {
  return DAYS[(date.getDay() + 6) % 7].id;
}

export function formatDate(dateKey: string) {
  const [year, month, day] = dateKey.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

export function parseBackup(json: string, now = new Date()): OrbeSnapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  return parseState(raw, now);
}

/** Interpreta a resposta de GET /api/state: `{ state, version }` ou `{ error }`. */
export function parseCloudState(body: string, now = new Date()): OrbeSnapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    throw new Error('A nuvem não respondeu como esperado. Tente de novo.');
  }
  if (isDict(raw) && raw.error === 'Forbidden') throw new Error('Esta conta não tem acesso aos dados do Norbi.');
  if (!isDict(raw) || raw.error || !('state' in raw)) throw new Error('A nuvem está indisponível agora. Tente de novo.');
  // Conta nova: começa vazia, e a primeira mudança cria o registro na nuvem.
  const state = raw.state === null && raw.version === 0 ? { mealsByDay: {} } : raw.state;
  return { ...parseState(state, now), source: 'cloud', ...(typeof raw.account === 'string' ? { account: raw.account } : {}), ...(raw.hevy === true ? { hevy: true } : {}) };
}

/** Só responde quando as duas contas são conhecidas: dados salvos por versões antigas não trazem o código. */
export const isOtherAccount = (before: OrbeSnapshot, next: OrbeSnapshot) => Boolean(before.account && next.account && before.account !== next.account);

/**
 * O que fazer com o que está no aparelho quando chega uma conta. `ask`: é de outra pessoa e ela ainda tem algo só aqui.
 * `before` é a conta guardada; sem saber de quem era, segue como a mesma.
 */
export function onArrival(before: string | undefined, next: string | undefined, unsent: boolean): 'keep' | 'ask' | 'erase' {
  if (!before || !next || before === next) return 'keep';
  return unsent ? 'ask' : 'erase';
}

/**
 * A cópia do aparelho pode ter sido cortada no meio, por falta de espaço ou de bateria.
 * `owner`: de quem era a cópia estragada; a conta é a primeira coisa gravada. `cut`: a fila de envio pode ter se perdido.
 */
export function openCopy(content: string | null): { kept: string | null; owner: string | null; cut: boolean } {
  if (content === null) return { kept: null, owner: null, cut: false };
  try {
    const raw: unknown = JSON.parse(content);
    if (typeof raw === 'object' && raw !== null && 'schema' in raw) return { kept: content, owner: null, cut: false };
  } catch { /* Cortada no meio. */ }
  return { kept: null, owner: content.match(/^\{"account":"([^"]+)"/)?.[1] ?? null, cut: !content.includes('"pending":[]') };
}
/** Fica no lugar da cópia estragada até alguém entrar e responder: sem isso, fechar o app esqueceria de quem era o resto. */
export const ownerMark = (account: string) => JSON.stringify({ account, pending: [] });

/** Conta sem dieta nem avaliação: o app mostra por onde começar. */
export const isBlank = ({ mealsByDay, measurements }: OrbeSnapshot) => !measurements.length && !DAYS.some(({ id }) => mealsByDay[id]?.length);

export function parseFood(entry: unknown): FoodItem {
  const item = isDict(entry) ? entry : {};
  return {
    name: text(item.name, 'Alimento sem nome'),
    quantity: text(item.qty),
    // Zerado é um valor real; ausente continua null.
    grams: item.grams === 0 ? 0 : measured(item.grams),
    key: text(item.key),
    kcal: amount(item.kcal),
    protein: amount(item.p),
    carbs: amount(item.c),
    fat: amount(item.g),
    fiber: item.f === null || item.f === undefined || item.f === '' || !Number.isFinite(Number(item.f)) ? null : Number(item.f),
    ...(isDict(item._original) && item._original.name !== item.name ? { original: parseFood({ ...item._original, _original: null }) } : {}),
  };
}

export const parseMeals = (meals: unknown[]): Meal[] => meals.filter(isDict).map((meal) => ({
  id: text(meal.id),
  title: text(meal.title, 'Refeição'),
  time: text(meal.time),
  // Itens inválidos são mantidos zerados: o índice identifica a marcação de consumo.
  items: (Array.isArray(meal.items) ? meal.items : []).map(parseFood),
}));

export function parseMeasurement(entry: Dict): Measurement {
  const focus = isDict(entry.dietaryFocus) ? entry.dietaryFocus : {};
  const energy = isDict(entry.energy) && entry.energy.status === 'calculated' ? entry.energy : {};
  return {
    id: String(entry.id ?? entry.date),
    date: text(entry.date).slice(0, 10),
    weight: measured(entry.weight),
    bodyFat: measured(entry.bf),
    waist: measured(entry.waist),
    method: text(entry.methodLabel),
    leanMass: measured(entry.leanMass),
    fatMass: measured(entry.fatMass),
    tmb: measured(energy.tmb),
    get: measured(energy.get),
    focus: { primary: text(focus.primary), mealCount: text(focus.mealCount), foodPreferences: text(focus.foodPreferences), foodRestrictions: text(focus.foodRestrictions),
      secondary: text(focus.secondary), tertiary: text(focus.tertiary), trainingDays: text(focus.trainingDays), trainingFrequency: text(focus.trainingFrequency), trainingType: text(focus.trainingType), trainingLevel: text(focus.trainingLevel), health: text(focus.health) },
    body: { height: measured(isDict(entry.metrics) ? entry.metrics.height : null), age: measured(entry.age), sex: entry.sex === 'male' || entry.sex === 'female' ? entry.sex : null },
  };
}

function byDay<T>(value: unknown, read: (entry: unknown) => T | undefined) {
  const result: Partial<Record<DayId, T>> = {};
  for (const { id } of DAYS) {
    const entry = isDict(value) ? read(value[id]) : undefined;
    if (entry !== undefined) result[id] = entry;
  }
  return result;
}

const rawMeals = (value: unknown) => (Array.isArray(value)
  ? value.filter(isDict).map((meal) => ({ ...meal, id: text(meal.id), items: (Array.isArray(meal.items) ? meal.items : []).map((item) => (isDict(item) ? item : {})) }))
  : undefined);

function parsePlan(raw: Dict): DietPlan {
  const projection = isDict(raw.projection) ? raw.projection : {};
  const meals = byDay(raw.mealsByDay, rawMeals);
  return {
    meals,
    freeOriginals: readFreeOriginals(meals, byDay(raw.macroDietUndoByDay, (value) => (isDict(value) ? rawMeals(value.meals) : undefined))),
    bases: byDay(raw.macroDietBaseByDay, rawMeals),
    settings: byDay(raw.macroSettingsByDay, (value) => (isDict(value) ? value : undefined)),
    priorities: byDay(raw.priorityFoodsByDay, (value) => (Array.isArray(value) ? value.filter((key) => typeof key === 'string') : undefined)),
    revertible: Object.keys(byDay(raw.macroDietUndoByDay, (value) => (isDict(value) && value.meals ? true : undefined))) as DayId[],
    templates: (Array.isArray(raw.savedDietTemplates) ? raw.savedDietTemplates : [])
      .filter((entry) => isDict(entry) && typeof entry.id === 'string' && Array.isArray(entry.meals))
      .map((entry) => {
        const meals = parseMeals(entry.meals);
        const total = sumMacros(meals.flatMap((meal) => meal.items));
        return { id: entry.id, name: text(entry.name, 'Dieta sem nome'), createdAt: text(entry.createdAt), mealCount: meals.length, kcal: total.kcal, p: total.protein, c: total.carbs, g: total.fat };
      }),
    projection: { getDaily: measured(projection.getDaily), targetBf: measured(projection.targetBf) },
  };
}

function parseState(raw: unknown, now: Date): OrbeSnapshot {
  if (!isDict(raw) || !isDict(raw.mealsByDay)) {
    throw new Error('Este arquivo não é um backup do Norbi.');
  }

  const mealsByDay: OrbeSnapshot['mealsByDay'] = {};
  for (const { id } of DAYS) {
    const meals = raw.mealsByDay[id];
    if (!Array.isArray(meals)) continue;
    mealsByDay[id] = parseMeals(meals);
  }

  const checks = isDict(raw.checks) ? raw.checks : {};
  const checkDates = isDict(raw.checkDates) ? raw.checkDates : {};
  const consumedOn: Record<string, string> = {};
  const loggedOn: Record<string, string> = {};
  for (const [key, date] of Object.entries(checkDates)) {
    if (typeof date !== 'string') continue;
    loggedOn[key] = date;
    if (checks[key]) consumedOn[key] = date;
  }

  const measurements = (Array.isArray(raw.measurements) ? raw.measurements : [])
    .filter(isDict)
    .filter((entry) => entry.id !== PLACEHOLDER_MEASUREMENT_ID && /^\d{4}-\d{2}-\d{2}/.test(text(entry.date)))
    .map(parseMeasurement)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  return { schema: 1, importedAt: now.toISOString(), mealsByDay, consumedOn, loggedOn, water: parseWater(raw), diary: parseDiary(raw.diary), habits: parseHabits(raw.eatingHabits), plan: parsePlan(raw), measurements };
}

function parseWater(raw: Dict): Water {
  const dates = isDict(raw.waterDates) ? raw.waterDates : {};
  const amounts = isDict(raw.water) ? raw.water : {};
  return Object.fromEntries(DAYS.flatMap(({ id }) => {
    const ml = Number(amounts[id]);
    return typeof dates[id] === 'string' && Number.isFinite(ml) && ml >= 0 ? [[id, { ml, date: dates[id] }]] : [];
  }));
}

/** Soma só o que é conhecido; `complete` diz se faltou o dado de algum alimento. */
export function sumFiber(items: FoodItem[]) {
  const known = items.filter(({ fiber }) => typeof fiber === 'number');
  return { grams: known.reduce((sum, { fiber }) => sum + (fiber ?? 0), 0), known: known.length > 0, complete: known.length === items.length };
}

export function sumMacros(items: Macros[]): Macros {
  return items.reduce<Macros>(
    (total, item) => ({
      kcal: total.kcal + item.kcal,
      protein: total.protein + item.protein,
      carbs: total.carbs + item.carbs,
      fat: total.fat + item.fat,
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

export function plannedForDay(snapshot: OrbeSnapshot, day: DayId): Macros {
  return sumMacros((snapshot.mealsByDay[day] ?? []).flatMap((meal) => meal.items));
}

export function isConsumed(snapshot: OrbeSnapshot, day: DayId, mealId: string, index: number, dateKey: string) {
  return snapshot.consumedOn[`${day}:${mealId}:${index}`] === dateKey;
}

/** Itens marcados na própria data, mais o que veio de fora do plano; marcações antigas não contam. */
export function eatenOn(snapshot: OrbeSnapshot, date = new Date()): FoodItem[] {
  const day = dayIdOf(date);
  const dateKey = localDateKey(date);
  const planned = (snapshot.mealsByDay[day] ?? []).flatMap((meal) => meal.items.filter((_, index) => isConsumed(snapshot, day, meal.id, index, dateKey)));
  return [...planned, ...extrasOn(snapshot, dateKey).map(extraItem)];
}

export const consumedForDate = (snapshot: OrbeSnapshot, date = new Date()): Macros => sumMacros(eatenOn(snapshot, date));

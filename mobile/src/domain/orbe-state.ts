/** Leitura do backup JSON exportado pelo ORBE web. Sem dependências de interface. */

export type DayId = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';

export type Macros = { kcal: number; protein: number; carbs: number; fat: number };
/** `grams` e `key` faltam em dados salvos por versões antigas do app: buscar da nuvem os completa. */
export type FoodItem = Macros & { name: string; quantity: string; grams?: number | null; key?: string;
  /** Presente quando o alimento foi trocado: é o que volta em "Voltar ao original". */
  original?: FoodItem;
};
export type Meal = { id: string; title: string; time: string; items: FoodItem[] };
export type Measurement = {
  id: string;
  date: string;
  weight: number | null;
  bodyFat: number | null;
  waist: number | null;
};

/** Só o que o app usa. Fotos e exames do backup não são copiados para o aparelho. */
export type OrbeSnapshot = {
  schema: 1;
  importedAt: string;
  /** Ausente em dados salvos antes do login na nuvem: vieram de um backup. */
  source?: 'backup' | 'cloud';
  mealsByDay: Partial<Record<DayId, Meal[]>>;
  /** Chave `dia:refeição:índice` e data local (AAAA-MM-DD) em que o item foi marcado. */
  consumedOn: Record<string, string>;
  measurements: Measurement[];
};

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
  if (isDict(raw) && raw.error === 'Forbidden') throw new Error('Esta conta não tem acesso aos dados do ORBE.');
  if (!isDict(raw) || raw.error || !('state' in raw)) throw new Error('A nuvem está indisponível agora. Tente de novo.');
  if (raw.state === null) throw new Error('Ainda não há dados salvos na nuvem.');
  return { ...parseState(raw.state, now), source: 'cloud' };
}

function parseFood(entry: unknown): FoodItem {
  const item = isDict(entry) ? entry : {};
  return {
    name: text(item.name, 'Alimento sem nome'),
    quantity: text(item.qty),
    grams: measured(item.grams),
    key: text(item.key),
    kcal: amount(item.kcal),
    protein: amount(item.p),
    carbs: amount(item.c),
    fat: amount(item.g),
    ...(isDict(item._original) && item._original.name !== item.name ? { original: parseFood({ ...item._original, _original: null }) } : {}),
  };
}

function parseState(raw: unknown, now: Date): OrbeSnapshot {
  if (!isDict(raw) || !isDict(raw.mealsByDay)) {
    throw new Error('Este arquivo não é um backup do ORBE.');
  }

  const mealsByDay: OrbeSnapshot['mealsByDay'] = {};
  for (const { id } of DAYS) {
    const meals = raw.mealsByDay[id];
    if (!Array.isArray(meals)) continue;
    mealsByDay[id] = meals.filter(isDict).map((meal) => ({
      id: text(meal.id),
      title: text(meal.title, 'Refeição'),
      time: text(meal.time),
      // Itens inválidos são mantidos zerados: o índice identifica a marcação de consumo.
      items: (Array.isArray(meal.items) ? meal.items : []).map(parseFood),
    }));
  }

  const checks = isDict(raw.checks) ? raw.checks : {};
  const checkDates = isDict(raw.checkDates) ? raw.checkDates : {};
  const consumedOn: Record<string, string> = {};
  for (const [key, date] of Object.entries(checkDates)) {
    if (checks[key] && typeof date === 'string') consumedOn[key] = date;
  }

  const measurements = (Array.isArray(raw.measurements) ? raw.measurements : [])
    .filter(isDict)
    .filter((entry) => entry.id !== PLACEHOLDER_MEASUREMENT_ID && /^\d{4}-\d{2}-\d{2}/.test(text(entry.date)))
    .map((entry) => ({
      id: String(entry.id ?? entry.date),
      date: text(entry.date).slice(0, 10),
      weight: measured(entry.weight),
      bodyFat: measured(entry.bf),
      waist: measured(entry.waist),
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  return { schema: 1, importedAt: now.toISOString(), mealsByDay, consumedOn, measurements };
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

/** Soma apenas itens marcados na própria data; marcações antigas não contam. */
export function consumedForDate(snapshot: OrbeSnapshot, date = new Date()): Macros {
  const day = dayIdOf(date);
  const dateKey = localDateKey(date);
  return sumMacros(
    (snapshot.mealsByDay[day] ?? []).flatMap((meal) =>
      meal.items.filter((_, index) => isConsumed(snapshot, day, meal.id, index, dateKey)),
    ),
  );
}

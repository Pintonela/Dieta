/** Diário por data: o que foi comido do plano, o que veio de fora dele e o peso do dia. É o que não se perde quando a semana vira. */
import { applyNote, parseNote, type DayNote, type NoteEdit } from './day-note.ts';
import { composedFood, type RawFood } from './engine.ts';
import { FREE_ITEM, isUnknownFood } from './free-meal.ts';
import { FOOD_LABELS, normalize } from './nutri-foods.ts';
import { DAYS, dayIdOf, localDateKey, type FoodItem, type Meal, type OrbeSnapshot } from './orbe-state.ts';
import { formatQuantity, UNIT_PORTIONS, unitOf } from './quantity.ts';
import { SWAPS } from './swap-table.ts';

/** Alimento fora do plano. `null` é não informado, e não zero. */
export type DiaryFood = { id: string; name: string; key: string; qty: string; grams: number | null; kcal: number | null; p: number | null; c: number | null; g: number | null; f: number | null; /** Refeição em que foi comido, quando a pessoa disse. */ meal?: string };
/** Soma do plano naquele dia. `n` de `of` alimentos registrados; `open`: comeu algo de calorias desconhecidas. */
export type DiaryTotal = { kcal: number; p: number; c: number; g: number; n: number; of: number; open?: boolean };
export type Diary = Record<string, { total?: DiaryTotal; extras?: DiaryFood[]; weight?: number; note?: DayNote }>;

export type DiaryEdit =
  | { kind: 'extra'; date: string; food: DiaryFood }
  | { kind: 'extraDelete'; date: string; id: string }
  | NoteEdit
  /** `null` apaga o peso do dia. */
  | { kind: 'weigh'; date: string; kg: number | null };

const isDict = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const known = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

export function parseDiary(raw: unknown): Diary {
  const diary: Diary = {};
  for (const [date, entry] of Object.entries(isDict(raw) ? raw : {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isDict(entry)) continue;
    const total = isDict(entry.total) ? entry.total : null;
    const extras = (Array.isArray(entry.extras) ? entry.extras : []).filter(isDict).filter(({ id, name }) => typeof id === 'string' && typeof name === 'string')
      .map((food): DiaryFood => ({ id: String(food.id), name: String(food.name), key: typeof food.key === 'string' ? food.key : '', qty: typeof food.qty === 'string' ? food.qty : '', grams: known(food.grams), kcal: known(food.kcal), p: known(food.p), c: known(food.c), g: known(food.g), f: known(food.f), ...(typeof food.meal === 'string' && food.meal ? { meal: food.meal.slice(0, 60) } : {}) }));
    const weight = known(entry.weight);
    const note = parseNote(entry.note);
    diary[date] = {
      ...(total && known(total.of) ? { total: { kcal: known(total.kcal) ?? 0, p: known(total.p) ?? 0, c: known(total.c) ?? 0, g: known(total.g) ?? 0, n: known(total.n) ?? 0, of: known(total.of)!, ...(total.open === true ? { open: true } : {}) } } : {}),
      ...(extras.length ? { extras } : {}), ...(weight ? { weight } : {}), ...(note ? { note } : {}),
    };
  }
  return diary;
}

export function applyDiary(diary: Diary | undefined, change: DiaryEdit): Diary {
  const day = { ...diary?.[change.date] };
  if (change.kind === 'extra') day.extras = [...(day.extras ?? []).filter(({ id }) => id !== change.food.id), change.food];
  else if (change.kind === 'extraDelete') day.extras = (day.extras ?? []).filter(({ id }) => id !== change.id);
  else if (change.kind === 'note') {
    const note = applyNote(day.note, change);
    if (note) day.note = note;
    else delete day.note;
  }
  else if (change.kg === null) delete day.weight;
  else day.weight = change.kg;
  return { ...diary, [change.date]: day };
}

export const extrasOn = ({ diary }: Pick<OrbeSnapshot, 'diary'>, date: string) => diary?.[date]?.extras ?? [];
/** Sem os macros, conta como a refeição livre: as calorias valem, e os macros são desconhecidos. */
export const extraItem = (food: DiaryFood): FoodItem => ({
  name: food.name, quantity: food.qty, grams: food.grams, key: food.kcal === null || food.p === null || food.c === null || food.g === null ? FREE_ITEM.key : food.key,
  kcal: food.kcal ?? 0, protein: food.p ?? 0, carbs: food.c ?? 0, fat: food.g ?? 0, fiber: food.f,
});
export const isPartial = ({ p, c, g }: DiaryFood) => p === null || c === null || g === null;

/** O que foi comido num dia, com o que veio de fora. `full`: tudo registrado e com calorias conhecidas. `null`: nada se sabe dele. */
export function intakeOn(snapshot: OrbeSnapshot, date: string, now = new Date()): { kcal: number; full: boolean } | null {
  const today = localDateKey(now);
  const recent = date <= today && (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86_400_000 < 7;
  const saved = snapshot.diary?.[date]?.total;
  // Hoje vale o que está na tela; nos outros dias, o que foi guardado: a dieta pode ter mudado depois.
  const total = date !== today && saved ? saved : recent ? totalFromMarks(snapshot, date) ?? saved : saved;
  const extras = extrasOn(snapshot, date);
  if (!total && !extras.length) return null;
  const kcal = (total?.kcal ?? 0) + extras.reduce((sum, food) => sum + (food.kcal ?? 0), 0);
  return { kcal, full: Boolean(total && total.of > 0 && total.n >= total.of && !total.open && kcal > 0) && extras.every((food) => food.kcal !== null) };
}

function totalFromMarks(snapshot: OrbeSnapshot, date: string): DiaryTotal | null {
  const day = dayIdOf(new Date(`${date}T12:00:00`));
  const items = (snapshot.mealsByDay[day] ?? []).flatMap((meal) => meal.items.map((item, index) => ({ item, id: `${day}:${meal.id}:${index}` })));
  const eaten = items.filter(({ id }) => snapshot.consumedOn[id] === date).map(({ item }) => item);
  const n = items.filter(({ id }) => snapshot.consumedOn[id] === date || snapshot.loggedOn?.[id] === date).length;
  if (!n) return null;
  const sum = (field: 'kcal' | 'protein' | 'carbs' | 'fat') => eaten.reduce((total, item) => total + item[field], 0);
  return { kcal: sum('kcal'), p: sum('protein'), c: sum('carbs'), g: sum('fat'), n, of: items.length, ...(eaten.some(isUnknownFood) ? { open: true } : {}) };
}

/** Alimento que dá para escolher: composição por 100 g. */
export type FoodChoice = { name: string; key: string; usual: number; per100: { kcal: number; p: number | null; c: number | null; g: number | null; f: number | null } };
const MORE_LABELS: Record<string, string> = { chocolateAoLeite: 'Chocolate ao leite', biscoitoChocolate: 'Cookie com gotas de chocolate', crackerQueijo: 'Biscoito cracker de queijo' };

let table: FoodChoice[] | null = null;
function tableFoods() {
  if (table) return table;
  const found = new Map<string, FoodChoice>();
  const add = (choice: FoodChoice) => { if (!found.has(normalize(choice.name))) found.set(normalize(choice.name), choice); };
  for (const [key, name] of Object.entries({ ...FOOD_LABELS, ...MORE_LABELS })) {
    const food: RawFood | null = composedFood({ key, name }, 100);
    if (!food) continue;
    const value = (field: string) => Number(food[field]) || 0;
    add({ key, name, usual: UNIT_PORTIONS[key]?.grams ?? 100, per100: { kcal: value('kcal'), p: value('p'), c: value('c'), g: value('g'), f: value('f') } });
  }
  for (const { options } of SWAPS) for (const { name, grams, kcal, p, c, g, f } of options) {
    // "Frango (45 g) + azeite (5 g)" é uma mistura: sozinha na lista, passaria por frango puro.
    if (name.includes('+')) continue;
    const per = (value: number) => (value / grams) * 100;
    // "Pão integral (2 fatias)": a porção vai no campo de gramas.
    add({ key: '', name: name.replace(/ \((?:\d+ .*)\)$/, ''), usual: grams, per100: { kcal: per(kcal), p: per(p), c: per(c), g: per(g), f: per(f) } });
  }
  table = [...found.values()];
  return table;
}

/** Nomes que a IA pode usar ao olhar uma foto: assim as calorias vêm da tabela, e não dela. */
export function foodNames(snapshot: OrbeSnapshot): string[] {
  const own = DAYS.flatMap(({ id }) => (snapshot.mealsByDay[id] ?? []).flatMap(({ items }) => items.filter(({ grams, key }) => grams && key !== FREE_ITEM.key).map(({ name }) => name)));
  return [...new Map([...own, ...tableFoods().map(({ name }) => name)].map((name) => [normalize(name), name.slice(0, 60)])).values()].slice(0, 400);
}

/** Alimentos da dieta da pessoa, os que ela já somou e os da tabela, sem repetir. */
export function searchFoods(snapshot: OrbeSnapshot, typed: string, limit = 8): FoodChoice[] {
  const words = normalize(typed).split(/\s+/).filter(Boolean);
  const found = new Map<string, FoodChoice>();
  const add = (choice: FoodChoice) => {
    const name = normalize(choice.name);
    if (words.every((word) => name.includes(word)) && !found.has(name)) found.set(name, choice);
  };
  for (const food of recentExtras(snapshot)) {
    if (!food.grams || food.kcal === null || food.p === null || food.c === null || food.g === null) continue;
    const per = (value: number) => (value / food.grams!) * 100;
    add({ key: food.key, name: food.name, usual: food.grams, per100: { kcal: per(food.kcal), p: per(food.p), c: per(food.c), g: per(food.g), f: food.f === null ? null : per(food.f) } });
  }
  // Sem nada escrito, só os que a pessoa já somou.
  if (!words.length) return [...found.values()].slice(0, limit);
  for (const { id } of DAYS) for (const { items } of snapshot.mealsByDay[id] ?? []) for (const item of items) {
    if (!item.grams || item.key === FREE_ITEM.key) continue;
    const per = (value: number) => (value / item.grams!) * 100;
    add({ key: item.original ? '' : item.key ?? '', name: item.name, usual: item.grams, per100: { kcal: per(item.kcal), p: per(item.protein), c: per(item.carbs), g: per(item.fat), f: typeof item.fiber === 'number' ? per(item.fiber) : null } });
  }
  tableFoods().forEach(add);
  const first = (choice: FoodChoice) => (normalize(choice.name).startsWith(words[0]) ? 0 : 1);
  return [...found.values()].sort((a, b) => first(a) - first(b)).slice(0, limit);
}

/** Do mais novo para o mais antigo, sem repetir o nome. */
export function recentExtras({ diary }: Pick<OrbeSnapshot, 'diary'>): DiaryFood[] {
  const list = Object.keys(diary ?? {}).sort().reverse().flatMap((date) => [...extrasOn({ diary }, date)].reverse());
  return [...new Map(list.reverse().map((food) => [normalize(food.name), food])).values()].reverse();
}

const newId = (now: Date) => `x${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** O mesmo alimento e a mesma quantidade, somados de novo. */
export const repeatExtra = (food: DiaryFood, now = new Date()): DiaryFood => ({ ...food, id: newId(now) });

/** Sem refeição, fica solto no dia: a de um registro repetido não vale para o novo. */
export const inMeal = ({ meal: _, ...food }: DiaryFood, title?: string): DiaryFood => (title ? { ...food, meal: title } : food);

/** Tudo o que já foi comido numa refeição de hoje: o marcado no plano, talvez em outro aparelho, e o que foi somado. Sem nome, o que ficou solto. */
export function mealFoods(snapshot: OrbeSnapshot, date: string, title: string | null): DiaryFood[] {
  const day = dayIdOf(new Date(`${date}T12:00:00`));
  const meals = snapshot.mealsByDay[day] ?? [];
  const extras = extrasOn(snapshot, date);
  if (title === null) return extras.filter(({ meal }) => !meal || !meals.some((entry) => entry.title === meal));
  const marked = meals.filter((meal) => meal.title === title).flatMap((meal) => meal.items.flatMap((item, index) => {
    const id = `${day}:${meal.id}:${index}`;
    return snapshot.consumedOn[id] === date ? [{ ...planExtra(item), id }] : [];
  }));
  return [...marked, ...extras.filter(({ meal }) => meal === title)];
}

const dayBefore = (now: Date) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
function eatenYesterday(snapshot: OrbeSnapshot, title: string, now: Date) {
  const before = dayBefore(now);
  const [day, date] = [dayIdOf(before), localDateKey(before)];
  const same = (snapshot.mealsByDay[day] ?? []).find((meal) => normalize(meal.title) === normalize(title));
  const eaten = [
    ...(same?.items.filter((_, index) => snapshot.consumedOn[`${day}:${same.id}:${index}`] === date) ?? []),
    ...extrasOn(snapshot, date).filter((food) => food.meal && normalize(food.meal) === normalize(title)).map(extraItem),
  ];
  return { eaten, planned: same?.items ?? [] };
}
/** Para copiar a refeição: a última vez que ela foi comida, em até sete dias, ou, sem registro, o que a dieta de ontem pedia. */
export function previousMeal(snapshot: OrbeSnapshot, title: string, now = new Date()): { items: FoodItem[]; eaten: boolean; /** Quantos dias atrás. */ ago: number } | null {
  // As marcações do plano guardam só a última data de cada dia da semana: sete dias é o alcance.
  for (let ago = 1; ago <= 7; ago += 1) {
    const { eaten } = eatenYesterday(snapshot, title, new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago + 1, 12));
    if (eaten.length) return { items: eaten, eaten: true, ago };
  }
  const { planned } = eatenYesterday(snapshot, title, now);
  return planned.length ? { items: planned, eaten: false, ago: 1 } : null;
}
/** O que foi comido ontem na refeição de mesmo nome. Vazio quando nada foi marcado ou quando já é o que o plano pede hoje. */
export function yesterdayMeal(snapshot: OrbeSnapshot, meal: Pick<Meal, 'title' | 'items'>, now = new Date()): FoodItem[] {
  const { eaten } = eatenYesterday(snapshot, meal.title, now);
  const list = (items: FoodItem[]) => JSON.stringify(items.map(({ name, quantity }) => [name, quantity]).sort());
  return list(eaten) === list(meal.items) ? [] : eaten;
}
/** Alimento do plano como comida de fora dele. A refeição livre não tem macros: seguem desconhecidos, e não zero. */
export function planExtra(item: FoodItem, now = new Date()): DiaryFood {
  const free = item.key === FREE_ITEM.key;
  const macro = (value: number) => (free && !(value > 0) ? null : value);
  return { id: newId(now), name: item.name, key: item.key ?? '', qty: item.quantity, grams: free ? null : item.grams ?? null, kcal: isUnknownFood(item) ? null : item.kcal,
    p: macro(item.protein), c: macro(item.carbs), g: macro(item.fat), f: typeof item.fiber === 'number' ? item.fiber : null };
}
/** O que veio de fora do plano ontem, para somar de novo de uma vez. */
export const yesterdayExtras = (snapshot: Pick<OrbeSnapshot, 'diary'>, now = new Date()) => extrasOn(snapshot, localDateKey(dayBefore(now)));

const round = (value: number) => Math.round(value * 10) / 10;

export const choiceUnit = ({ key }: FoodChoice) => unitOf({ key } as FoodItem);
export function readGrams(typed: string) {
  const text = typed.trim().replace(',', '.');
  if (!/^\d{1,4}(\.\d)?$/.test(text) || Number(text) <= 0 || Number(text) > 5000) throw new Error('Escreva quantos gramas você comeu, só com números.');
  return Number(text);
}
export function foodFrom(choice: FoodChoice, grams: number, now = new Date()): DiaryFood {
  const of = <T extends number | null>(value: T) => (value === null ? null : round((value * grams) / 100));
  const { kcal, p, c, g, f } = choice.per100;
  return { id: newId(now), name: choice.name, key: choice.key, qty: choiceUnit(choice) && grams % choiceUnit(choice)!.grams === 0 ? formatQuantity({ key: choice.key } as FoodItem, grams) : `${round(grams)} g`.replace('.', ','), grams, kcal: of(kcal), p: of(p), c: of(c), g: of(g), f: of(f) };
}

/** Escrito à mão. Vazio é "não sei": as calorias ficam de fora da conta, com aviso. */
export function typedFood(form: { name: string; kcal: string; p: string; c: string; g: string }, now = new Date()): DiaryFood {
  const name = form.name.trim().slice(0, 60);
  if (!name) throw new Error('Escreva o que você comeu.');
  const read = (typed: string, label: string, max: number) => {
    const text = typed.trim().replace(',', '.');
    if (!text) return null;
    if (!/^\d{1,4}(\.\d)?$/.test(text) || Number(text) > max) throw new Error(`Confira ${label}: escreva só números.`);
    return Number(text);
  };
  return { id: newId(now), name, key: '', qty: '', grams: null, kcal: read(form.kcal, 'as calorias', 5000), p: read(form.p, 'a proteína', 500), c: read(form.c, 'os carboidratos', 900), g: read(form.g, 'as gorduras', 500), f: null };
}

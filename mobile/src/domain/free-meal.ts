/**
 * Refeição livre: os alimentos da refeição dão lugar ao item `refeed`, que o site já conhece.
 * A refeição de antes fica em `macroDietUndoByDay`, o mesmo lugar que o site usa para voltar à dieta anterior.
 */
import type { RawFood, RawMeal } from './engine.ts';
import type { DayId, OrbeSnapshot } from './orbe-state.ts';

/** Mesmos campos do refeed do site. Calorias e macros ficam `null`: são desconhecidos, e não zero. */
export const FREE_ITEM = { name: 'Refeição livre', key: 'refeed', qty: '1 refeição livre', grams: 1, kcal: null, g: null, c: null, f: null, cl: null, p: null };

/** `before` identifica os alimentos que a pessoa viu: a gravação recusa se a nuvem tiver outros. */
export type FreeMeal = { kind: 'freeMeal'; day: DayId; mealId: string; before: string;
  /** Estimativa da pessoa. Ausente: calorias desconhecidas. */
  kcal?: number };
export type FreeMealUndo = { kind: 'freeMealUndo'; day: DayId; mealId: string };

type Food = { name?: string; key?: string };
export const isFreeMeal = (meal: { items: Food[] }) => meal.items.length === 1 && meal.items[0].key === FREE_ITEM.key && meal.items[0].name === FREE_ITEM.name;

/** O refeed com calorias informadas, como o de sábado no site, conta normalmente. */
export const isUnknownFood = (item: { key?: string; kcal?: unknown }) => item.key === FREE_ITEM.key && !(Number(item.kcal) > 0);
export const hasUnknownFood = (meals: { items: { key?: string; kcal?: unknown }[] }[] | undefined) => Boolean(meals?.some(({ items }) => items.some(isUnknownFood)));

/** Só as calorias são conhecidas: proteína, carboidratos e gorduras continuam ausentes, então não dá para fechar macros. */
export const hasUnknownMacros = (meals: { items: { key?: string; [field: string]: unknown }[] }[] | undefined) => Boolean(meals?.some(({ items }) => items.some((item) =>
  item.key === FREE_ITEM.key && !['p', 'c', 'g', 'protein', 'carbs', 'fat'].some((field) => Number(item[field]) > 0))));

export const freeItem = (kcal?: number | null) => ({ ...FREE_ITEM, kcal: kcal ?? null });

/** Vazio é "não sei", e não zero. */
export function readFreeKcal(typed: string): number | null {
  if (!typed.trim()) return null;
  const kcal = /^\d{2,4}$/.test(typed.trim()) ? Number(typed) : NaN;
  if (!(kcal >= 50 && kcal <= 5000)) throw new Error('Informe as calorias da refeição livre só com números, entre 50 e 5000, ou deixe vazio.');
  return kcal;
}

type Sex = 'male' | 'female';
/** Indicação de calorias da refeição livre, definida pelo dono do app. É uma sugestão, e não um limite. */
const FREE_RANGES: { sex: Sex; who: string; range: [number, number] }[] = [
  { sex: 'female', who: 'mulheres', range: [500, 1000] }, { sex: 'male', who: 'homens', range: [1000, 1500] },
];
/** Só a faixa da pessoa; sem o sexo na avaliação, as duas. */
export const freeRanges = (sex: Sex | null | undefined) => (sex ? FREE_RANGES.filter((entry) => entry.sex === sex) : FREE_RANGES);
const thousands = (kcal: number) => String(kcal).replace(/(\d)(\d{3})$/, '$1.$2');
export const freeRangeText = (ranges: ReturnType<typeof freeRanges>) => `Indicação: ${ranges.map(({ who, range: [from, to] }) => `${thousands(from)} a ${thousands(to)} kcal para ${who}`).join(', e ')}.`;

export const mealKey = (items: RawFood[]) => JSON.stringify(items.map((item) => [item.name, item.grams]));
export const freeKey = (day: DayId, mealId: string) => `${day}:${mealId}`;

/** Alimentos que voltam ao desfazer; undefined quando a versão de antes não está mais guardada. */
export const foodsToRestore = ({ plan }: OrbeSnapshot, day: DayId, mealId: string) => plan?.freeOriginals?.[freeKey(day, mealId)];

/** Procura, na versão anterior de cada dia, os alimentos das refeições que hoje estão livres. */
export function readFreeOriginals(meals: Partial<Record<DayId, RawMeal[]>>, previous: Partial<Record<DayId, RawMeal[]>>) {
  const result: Record<string, string[]> = {};
  for (const [day, list] of Object.entries(meals) as [DayId, RawMeal[]][]) {
    for (const meal of list.filter(isFreeMeal)) {
      const old = previous[day]?.find(({ id }) => id === meal.id);
      if (old?.items.length && !isFreeMeal(old)) result[freeKey(day, meal.id)] = old.items.map(({ name }) => name ?? 'Alimento sem nome');
    }
  }
  return result;
}

export function createFreeMeal({ plan }: OrbeSnapshot, day: DayId, mealId: string, kcal: number | null = null): FreeMeal {
  const meal = plan?.meals[day]?.find(({ id }) => id === mealId);
  if (!meal?.items.length) throw new Error('Não há alimentos nesta refeição para trocar pela refeição livre.');
  if (isFreeMeal(meal) && (Number(meal.items[0].kcal) || null) === kcal) throw new Error('Esta refeição já é livre, com essas calorias.');
  return { kind: 'freeMeal', day, mealId, before: mealKey(meal.items), ...(kcal ? { kcal } : {}) };
}

export function createFreeMealUndo(snapshot: OrbeSnapshot, day: DayId, mealId: string): FreeMealUndo {
  if (!foodsToRestore(snapshot, day, mealId)) throw new Error('Os alimentos de antes não estão mais guardados.');
  return { kind: 'freeMealUndo', day, mealId };
}

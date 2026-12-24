import type { DayId, FoodItem, Meal, OrbeSnapshot } from './orbe-state.ts';
import { findFood, type FoodTarget } from './quantity.ts';
import { SWAPS, type SwapOption } from './swap-table.ts';

/** Troca de alimento na mesma posição, como no site: as marcações de consumo não se deslocam. */
export type FoodSwap = {
  kind: 'swap';
  day: DayId;
  mealId: string;
  index: number;
  /** Nome antes da troca; outro nome na nuvem significa que a dieta mudou no site. */
  name: string;
  /** Nome esperado depois: permite repetir o envio sem trocar duas vezes. */
  after: string;
  /** null devolve o alimento original. */
  to: SwapOption | null;
  /** Troca também os iguais em todos os dias da semana. */
  all: boolean;
};

/** Mesma busca do site: pela chave ou pelo nome do alimento original. */
export function swapOptionsOf(item: FoodItem): SwapOption[] {
  const key = (item.original?.key || item.key || '').toLowerCase();
  const name = (item.original?.name || item.name).toLowerCase();
  return SWAPS.find(({ matchKey }) => key.includes(matchKey) || name.includes(matchKey))?.options ?? [];
}

export const canSwap = (item: FoodItem) => item.key !== 'refeed' && Boolean(item.original || swapOptionsOf(item).length);

export function createSwap(snapshot: OrbeSnapshot, target: FoodTarget, option: SwapOption | null, all: boolean): FoodSwap {
  const item = findFood(snapshot, target);
  if (!item || !canSwap(item) || (!option && !item.original)) throw new Error('Este alimento não pode ser trocado aqui.');
  const { day, mealId, index } = target;
  return { kind: 'swap', day, mealId, index, name: item.name, after: option?.name ?? item.original!.name, to: option, all };
}

const groupOf = (item: FoodItem) => item.original?.key || item.key;

function swapped(item: FoodItem, to: SwapOption | null): FoodItem {
  if (!to) return item.original ?? item;
  if (item.name === to.name && item.original) return item;
  const original = item.original ?? item;
  return { name: to.name, quantity: to.qty, grams: to.grams, key: original.key, kcal: to.kcal, protein: to.p, carbs: to.c, fat: to.g, fiber: to.f, original };
}

/** Prévia no aparelho; a gravação na nuvem repete a mesma regra sobre o estado completo. */
export function applySwap(mealsByDay: OrbeSnapshot['mealsByDay'], change: FoodSwap): OrbeSnapshot['mealsByDay'] {
  const target = mealsByDay[change.day]?.find((meal) => meal.id === change.mealId)?.items[change.index];
  if (!target || (target.name !== change.name && target.name !== change.after)) return mealsByDay;
  const group = groupOf(target);
  const next = { ...mealsByDay };
  for (const day of (change.all ? Object.keys(mealsByDay) : [change.day]) as DayId[]) {
    next[day] = mealsByDay[day]?.map((meal): Meal => ({
      ...meal,
      items: meal.items.map((item, index) =>
        (day === change.day && meal.id === change.mealId && index === change.index) || (change.all && group && groupOf(item) === group)
          ? swapped(item, change.to) : item),
    }));
  }
  return next;
}

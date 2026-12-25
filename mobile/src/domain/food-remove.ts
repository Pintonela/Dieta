/** Tirar um alimento da dieta. As marcações dos seguintes mudam de lugar junto, e o dia pode ser desfeito em Dieta. */
import { DAYS, type DayId, type Meal, type OrbeSnapshot } from './orbe-state.ts';

export type FoodRemove = { kind: 'foodRemove'; day: DayId; mealId: string; index: number; /** Nomes da refeição no momento do toque: se ela mudou no site, nada é apagado. */ before: string[] };

export function createFoodRemove(snapshot: OrbeSnapshot, day: DayId, mealId: string, index: number): FoodRemove {
  const meal = snapshot.mealsByDay[day]?.find(({ id }) => id === mealId);
  if (!meal?.items[index]) throw new Error('A refeição mudou. Volte e abra de novo.');
  if (meal.items.length === 1) throw new Error(`É o único alimento de ${meal.title.toLowerCase()}. Troque por outro, ou torne a refeição livre.`);
  return { kind: 'foodRemove', day, mealId, index, before: meal.items.map(({ name }) => name) };
}

/** Chaves "dia:refeição:posição" depois que uma posição sai. */
export function shiftMarks(marks: Record<string, string>, { day, mealId, index }: FoodRemove): Record<string, string> {
  const start = `${day}:${mealId}:`;
  return Object.fromEntries(Object.entries(marks).flatMap(([key, value]) => {
    if (!key.startsWith(start)) return [[key, value]];
    const at = Number(key.slice(start.length));
    return at === index ? [] : [[at > index ? `${start}${at - 1}` : key, value]];
  }));
}

export function removeFrom(meals: Meal[] | undefined, { mealId, index, before }: FoodRemove): Meal[] | null {
  const meal = meals?.find(({ id }) => id === mealId);
  if (!meal || JSON.stringify(meal.items.map(({ name }) => name)) !== JSON.stringify(before)) return null;
  return meals!.map((entry) => (entry === meal ? { ...meal, items: meal.items.filter((_, at) => at !== index) } : entry));
}

export const dayLabel = (day: DayId) => DAYS.find(({ id }) => id === day)?.name.toLowerCase() ?? '';

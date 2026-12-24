/** Pontuação do dia e consistência de treinos, com as regras de scoring.mjs do site. */
import { dayIdOf, localDateKey, type OrbeSnapshot } from './orbe-state.ts';
import { calculateNutritionScore } from './scoring.mjs';

export function nutritionScore(snapshot: OrbeSnapshot, now = new Date()) {
  const day = dayIdOf(now);
  const today = localDateKey(now);
  const items = (snapshot.mealsByDay[day] ?? []).flatMap((meal) => meal.items.map((item, index) => ({ item, key: `${day}:${meal.id}:${index}` })));
  const logged = items.filter(({ key }) => snapshot.loggedOn?.[key] === today);
  const eaten = items.filter(({ key }) => snapshot.consumedOn[key] === today).map(({ item }) => item);
  return {
    logged: logged.length, total: items.length,
    ...calculateNutritionScore({ items: eaten, isComplete: logged.length === items.length }),
  };
}

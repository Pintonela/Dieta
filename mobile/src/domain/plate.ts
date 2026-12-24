/** Foto do prato: a IA só diz o que vê e quantos gramas parece ter. As calorias são conta do código, e a pessoa confere antes de somar. */
import { searchFoods, type FoodChoice } from './diary.ts';
import { normalize } from './nutri-foods.ts';
import type { OrbeSnapshot } from './orbe-state.ts';
import { isDict } from './workouts.ts';

/** `guessed`: não está na tabela, e as calorias também são palpite da IA. */
export type PlateItem = { food: FoodChoice; grams: number; guessed: boolean };
const MAX_ITEMS = 12;
const number = (value: unknown, min: number, max: number) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null);

export function parsePlate(answer: string, snapshot: OrbeSnapshot): PlateItem[] {
  let raw: unknown = null;
  try {
    raw = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1));
  } catch {
    // Resposta fora do formato conta como foto não entendida.
  }
  const list = isDict(raw) && Array.isArray(raw.alimentos) ? raw.alimentos.filter(isDict) : [];
  const items = list.slice(0, MAX_ITEMS).flatMap((entry): PlateItem[] => {
    const name = typeof entry.nome === 'string' ? entry.nome.trim().slice(0, 60) : '';
    const grams = number(entry.gramas, 1, 2000);
    if (!name || grams === null) return [];
    const same = searchFoods(snapshot, name).find((food) => normalize(food.name) === normalize(name));
    const kcal = number(entry.kcal100, 0, 900);
    if (same) return [{ food: same, grams: Math.round(grams), guessed: false }];
    return kcal === null ? [] : [{ food: { key: '', name, usual: grams, per100: { kcal, p: null, c: null, g: null, f: null } }, grams: Math.round(grams), guessed: true }];
  });
  if (!items.length) throw new Error('Não reconheci comida nesta foto. Tente outra, de cima e com boa luz, ou escreva o que comeu.');
  return items;
}

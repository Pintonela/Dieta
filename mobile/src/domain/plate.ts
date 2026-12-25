/** Foto do prato: a IA só diz o que vê e quantos gramas parece ter. As calorias são conta do código, e a pessoa confere antes de somar. */
import { searchFoods, type FoodChoice } from './diary.ts';
import { normalize } from './nutri-foods.ts';
import type { OrbeSnapshot } from './orbe-state.ts';
import { isDict } from './workouts.ts';

/** Resposta da IA; fora do formato conta como imagem não entendida. */
function foodsIn(answer: string) {
  let raw: unknown = null;
  try {
    raw = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1));
  } catch {
    // Segue vazia.
  }
  return isDict(raw) && Array.isArray(raw.alimentos) ? raw.alimentos.filter(isDict) : [];
}

/** `guessed`: não está na tabela, e as calorias também são palpite da IA. */
export type PlateItem = { food: FoodChoice; grams: number; guessed: boolean };
const MAX_ITEMS = 12;
const number = (value: unknown, min: number, max: number) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null);

export function parsePlate(answer: string, snapshot: OrbeSnapshot): PlateItem[] {
  const items = foodsIn(answer).slice(0, MAX_ITEMS).flatMap((entry): PlateItem[] => {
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

/** `measured`: a quantidade estava escrita na dieta. Sem isso, as gramas são estimadas. */
export type PrintItem = PlateItem & { meal: string; measured: boolean };
const MAX_PRINT_ITEMS = 40;

/** Print ou foto da dieta escrita. A tabela do app manda nas calorias; a IA só completa o que não está nela. */
export function parseDietPrint(answer: string, snapshot: OrbeSnapshot): PrintItem[] {
  const items = foodsIn(answer).slice(0, MAX_PRINT_ITEMS).flatMap((entry): PrintItem[] => {
    const name = typeof entry.nome === 'string' ? entry.nome.trim().slice(0, 60) : '';
    if (!name) return [];
    const close = searchFoods(snapshot, name);
    // “Feijão cozido” é o único feijão da tabela. Com mais de um parecido, o app não escolhe.
    const same = close.find((food) => normalize(food.name) === normalize(name)) ?? (close.length === 1 ? close[0] : undefined);
    const read = number(entry.gramas, 1, 2000);
    const grams = read ?? same?.usual ?? null;
    const kcal = number(entry.kcal100, 0, 900);
    if (grams === null || (!same && kcal === null)) return [];
    const typed = typeof entry.refeicao === 'string' ? entry.refeicao.trim().replace(/\s+/g, ' ').slice(0, 30) : '';
    return [{
      food: same ?? { key: '', name, usual: grams, per100: { kcal: kcal!, p: null, c: null, g: null, f: null } },
      grams: Math.round(grams), guessed: !same, meal: typed && typed.charAt(0).toUpperCase() + typed.slice(1).toLowerCase(), measured: read !== null && entry.escrito === true,
    }];
  });
  if (!items.length) throw new Error('Não consegui ler uma dieta aqui. Use uma imagem com os alimentos e as quantidades bem visíveis.');
  return items;
}

/** Prints seguidos costumam repetir um pedaço da tela: o mesmo alimento, na mesma refeição e quantidade, conta uma vez. */
export function joinPrints(prints: PrintItem[][]): PrintItem[] {
  const keyOf = ({ meal, food, grams }: PrintItem) => `${normalize(meal)}|${normalize(food.name)}|${grams}`;
  const seen = new Set<string>();
  return prints.flatMap((items) => {
    const fresh = items.filter((item) => !seen.has(keyOf(item)));
    items.forEach((item) => seen.add(keyOf(item)));
    return fresh;
  }).slice(0, MAX_PRINT_ITEMS);
}

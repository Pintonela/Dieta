import type { DayId, FoodItem, Meal, OrbeSnapshot } from './orbe-state.ts';
import { findFood, type FoodTarget } from './quantity.ts';
import { readFoodRules } from './nutri-foods.ts';
import { isRedMeat, RED_MAX, redMeatOf } from './red-meat.ts';
import { SWAP_FOODS, swapGroup, type SwapOption } from './swap-table.ts';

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
  /** Na semana toda, a porção de cada lugar: `dia:refeição:posição`. Falta nas mudanças guardadas por versões antigas do app. */
  places?: Record<string, SwapOption>;
};
export const placeKey = (day: string, mealId: string, index: number) => `${day}:${mealId}:${index}`;

/** Porção com a mesma energia do que sai. Opção contada por unidade, como "1 unid.", fica como na tabela. Carne e peixe param em 130 g, e em 100 g no jantar. */
const ANIMAL = ['frango', 'patinhoMoido', 'tilapia', 'lomboPorco', 'atumAgua'];
function sized(option: SwapOption, kcal: number | null | undefined, mealId?: string): SwapOption {
  if (!kcal || /\(\d|\+/.test(option.name)) return option;
  const most = SWAP_FOODS[option.name]?.some((food) => ANIMAL.includes(food)) ? (mealId === 'jantar' ? 100 : 130) : 500;
  const wanted = Math.min(most, (option.grams * kcal) / option.kcal);
  const step = wanted < 20 ? 1 : 5;
  const grams = Math.max(step, Math.round(wanted / step) * step);
  const scale = (value: number) => Math.round(((value * grams) / option.grams) * 100) / 100;
  return { ...option, grams, qty: `${grams} ${option.qty.endsWith('ml') ? 'ml' : 'g'}`, kcal: Math.round((option.kcal * grams) / option.grams), g: scale(option.g), c: scale(option.c), f: scale(option.f), cl: scale(option.cl), p: scale(option.p) };
}

/** Todas as opções, sem olhar restrição: para saber se o alimento tem troca e para desfazer. */
export function swapOptionsOf(item: FoodItem, mealId?: string): SwapOption[] {
  const source = item.original ?? item;
  return swapGroup(source.key ?? '', source.name).map((option) => sized(option, source.kcal, mealId));
}

/** O que a pessoa disse que não pode comer: na avaliação e em cada dieta montada. Na dúvida, somam. */
export function restrictionsOf({ measurements, plan }: Pick<OrbeSnapshot, 'measurements' | 'plan'>): { excluded: Set<string>; unknown: string[] } {
  const texts = [measurements.find(({ id }) => id !== 'm-init')?.focus?.foodRestrictions, ...Object.values(plan?.settings ?? {}).map((settings) => settings?.restrictions)];
  const rules = [...new Set(texts.map((text) => text?.trim()).filter((text) => text !== undefined && text !== ''))].map((text) => readFoodRules(text!, ''));
  return { excluded: new Set(rules.flatMap(({ excluded }) => [...excluded])), unknown: [...new Set(rules.flatMap(({ unknown }) => unknown))] };
}
const allows = (option: SwapOption, { excluded, unknown }: ReturnType<typeof restrictionsOf>) =>
  (!excluded.size && !unknown.length) || (!unknown.length && Boolean(SWAP_FOODS[option.name]) && !SWAP_FOODS[option.name].some((food) => excluded.has(food)));

/** Só as opções que respeitam as restrições. Restrição que o app não entende desliga as trocas prontas. */
export function safeSwaps(snapshot: Pick<OrbeSnapshot, 'measurements' | 'plan'>, item: FoodItem, mealId?: string): SwapOption[] {
  const rules = restrictionsOf(snapshot);
  return swapOptionsOf(item, mealId).filter((option) => allows(option, rules));
}
/** Por que a lista ficou menor; `null` quando nada foi escondido. */
export function swapNotice(snapshot: Pick<OrbeSnapshot, 'measurements' | 'plan'>, item: FoodItem): string | null {
  const { unknown } = restrictionsOf(snapshot);
  if (unknown.length) return `Não entendi com segurança esta restrição: ${unknown.map((text) => `“${text}”`).join(', ')}. Por isso, não mostro trocas prontas. Escreva só o nome do alimento na próxima avaliação.`;
  return safeSwaps(snapshot, item).length < swapOptionsOf(item).length ? 'Escondi as opções que não combinam com as suas restrições. Confira sempre o rótulo.' : null;
}

export const canSwap = (item: FoodItem) => item.key !== 'refeed' && Boolean(item.original || swapOptionsOf(item).length);

export function createSwap(snapshot: OrbeSnapshot, target: FoodTarget, option: SwapOption | null, all: boolean): FoodSwap {
  const item = findFood(snapshot, target);
  if (!item || !canSwap(item) || (!option && !item.original)) throw new Error('Este alimento não pode ser trocado aqui.');
  if (option && !allows(option, restrictionsOf(snapshot))) throw new Error(`${option.name} não combina com as suas restrições.`);
  const { day, mealId, index } = target;
  const change: FoodSwap = { kind: 'swap', day, mealId, index, name: item.name, after: option?.name ?? item.original!.name, to: option, all };
  return all && option ? { ...change, places: placesOf(snapshot, item, option) } : change;
}

const groupOf = (item: FoodItem) => item.original?.key || item.key;
/** Cada refeição tem a sua porção: a do almoço não serve para o jantar. */
function placesOf(snapshot: Pick<OrbeSnapshot, 'mealsByDay'>, item: FoodItem, option: SwapOption): Record<string, SwapOption> {
  const group = groupOf(item);
  return Object.fromEntries(Object.entries(snapshot.mealsByDay).flatMap(([day, meals]) => meals.flatMap((meal) => meal.items.flatMap((entry, index) => {
    const own = group && groupOf(entry) === group ? swapOptionsOf(entry, meal.id).find(({ name }) => name === option.name) : undefined;
    return own ? [[placeKey(day, meal.id, index), own]] : [];
  }))));
}
/** Carne vermelha da semana depois da troca; `null` quando a troca não passa do limite. */
export function redMeatAfter(snapshot: OrbeSnapshot, target: FoodTarget, option: SwapOption, all: boolean): number | null {
  if (!isRedMeat(option)) return null;
  const total = redMeatOf({ ...snapshot, mealsByDay: applySwap(snapshot.mealsByDay, createSwap(snapshot, target, option, all)) });
  return total > RED_MAX ? Math.round(total) : null;
}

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
          ? swapped(item, change.to && (change.places?.[placeKey(day, meal.id, index)] ?? change.to)) : item),
    }));
  }
  return next;
}

import { composedFood, formatUnits, UNIT_PORTIONS, type RawFood } from './engine.ts';
import { parseFood, type DayId, type FoodItem, type OrbeSnapshot } from './orbe-state.ts';

export { UNIT_PORTIONS };

/** Mudança de quantidade feita no celular, ainda não confirmada pela nuvem. */
export type QuantityEdit = {
  kind: 'quantity';
  day: DayId;
  mealId: string;
  index: number;
  /** Nome no momento da edição: se a dieta mudou no site, o índice pode apontar para outro alimento. */
  name: string;
  /** Quantidades em gramas que este celular já viu ou enviou; outra na nuvem significa edição feita no site. */
  from: number[];
  grams: number;
  /** Texto exibido, no mesmo formato do site. */
  quantity: string;
  /** Alimento que estava zerado: composição pela tabela, porque não há proporção de onde partir. */
  seed?: RawFood;
};

export type FoodTarget = Pick<QuantityEdit, 'day' | 'mealId' | 'index'>;

const MAX_GRAMS = 5000;

export const unitOf = (item: FoodItem) => (item.key && !item.original ? UNIT_PORTIONS[item.key] : undefined);

/** Alimento no formato do site, o bastante para achar a referência nas tabelas. */
const toRaw = (item: FoodItem): RawFood => ({
  name: item.name, key: item.key,
  ...(item.original ? { originalKey: item.original.key, originalName: item.original.name } : {}),
});
/** Com referência, o alimento pode ser zerado e voltar depois sem perder a composição. */
export const hasReference = (item: FoodItem) => composedFood(toRaw(item), 100) !== null;

/** Sem gramas nem referência não há de onde partir; a refeição livre não tem peso real. */
export const canEditQuantity = (item: FoodItem) => item.key !== 'refeed' && ((item.grams ?? 0) > 0 || (item.grams === 0 && hasReference(item)));

/** Mesmo texto de formatFoodQuantity do site. */
export function formatQuantity(item: FoodItem, grams: number) {
  const unit = unitOf(item);
  return unit ? formatUnits(unit, grams) : `${Math.round(grams)} g`;
}

/** Valor inicial do campo: unidades ou gramas. */
export function amountOf(item: FoodItem) {
  const unit = unitOf(item);
  const amount = unit ? Math.round((item.grams ?? 0) / unit.grams) : Math.round((item.grams ?? 0) * 10) / 10;
  return String(amount).replace('.', ',');
}

/** Converte o texto digitado em gramas. */
export function parseAmount(item: FoodItem, input: string) {
  const unit = unitOf(item);
  const typed = input.trim();
  if (unit && !/^\d{1,3}$/.test(typed)) throw new Error('Informe um número inteiro de unidades.');
  // Uma casa decimal: "1.500" não pode virar 1,5 g em silêncio.
  if (!unit && !/^\d{1,4}([.,]\d)?$/.test(typed)) throw new Error('Informe os gramas só com números, como 120 ou 62,5.');
  const grams = Number(typed.replace(',', '.')) * (unit?.grams ?? 1);
  if (grams === 0 && !hasReference(item)) throw new Error('Este alimento não está nas tabelas do app: zerado, ele perderia as calorias. Informe uma quantidade maior que zero.');
  if (grams > MAX_GRAMS) throw new Error('Quantidade alta demais. Confira o número.');
  return grams;
}

/** Calorias e macros acompanham a quantidade na mesma proporção, como no site. */
export function withGrams(item: FoodItem, grams: number): FoodItem {
  if (item.grams === 0 && grams > 0) {
    const food = composedFood(toRaw(item), grams);
    return food ? { ...parseFood(food), ...(item.original ? { original: item.original } : {}) } : item;
  }
  const factor = grams / (item.grams ?? 0);
  if (!Number.isFinite(factor)) return item;
  return {
    ...item,
    grams,
    quantity: formatQuantity(item, grams),
    kcal: item.kcal * factor,
    protein: item.protein * factor,
    carbs: item.carbs * factor,
    fat: item.fat * factor,
    fiber: typeof item.fiber === 'number' ? item.fiber * factor : null,
  };
}

export const findFood = (snapshot: OrbeSnapshot, { day, mealId, index }: FoodTarget) =>
  snapshot.mealsByDay[day]?.find((meal) => meal.id === mealId)?.items[index];

export const gramsOf = (item: FoodItem) => item.grams ?? 0;

/** Um toque em mais ou menos: uma unidade, 5 g até 50 g e 10 g daí em diante, sempre em números redondos. */
export function stepGrams(item: FoodItem, direction: 1 | -1) {
  const grams = gramsOf(item);
  const unit = unitOf(item);
  const size = unit ? unit.grams : grams < 50 || (grams === 50 && direction < 0) ? 5 : 10;
  const steps = grams / size;
  const next = Math.round((direction > 0 ? Math.floor(steps + 1e-6) + 1 : Math.ceil(steps - 1e-6) - 1) * size * 10) / 10;
  // Sem referência nas tabelas, zerar perderia a composição.
  if (next > MAX_GRAMS || next < 0 || (next === 0 && !hasReference(item))) return grams;
  return next;
}

/** Texto que o campo de quantidade aceitaria para estes gramas. */
export function inputFor(item: FoodItem, grams: number) {
  const unit = unitOf(item);
  return String(unit ? Math.round(grams / unit.grams) : grams).replace('.', ',');
}

/** Devolve null quando a quantidade não mudou. */
export function createQuantityEdit(snapshot: OrbeSnapshot, target: FoodTarget, input: string): QuantityEdit | null {
  const item = findFood(snapshot, target);
  if (!item || !canEditQuantity(item)) throw new Error('Este alimento não pode ser editado aqui.');
  if (input.trim().replace('.', ',') === amountOf(item)) return null;
  const grams = parseAmount(item, input);
  const { day, mealId, index } = target;
  const seed = item.grams === 0 ? composedFood(toRaw(item), grams) : null;
  return { kind: 'quantity', day, mealId, index, name: item.name, from: [item.grams ?? 0], grams, quantity: formatQuantity(item, grams), ...(seed ? { seed } : {}) };
}

import type { DayId, FoodItem, OrbeSnapshot } from './orbe-state.ts';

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
};

export type FoodTarget = Pick<QuantityEdit, 'day' | 'mealId' | 'index'>;

/** Alimentos contados por unidade. Igual a UNIT_PORTIONS do site (conferido em teste). */
export const UNIT_PORTIONS: Record<string, { label: string; grams: number }> = {
  ovo: { label: 'ovo', grams: 60 },
  maca: { label: 'maçã', grams: 130 },
  banana: { label: 'banana', grams: 80 },
  laranja: { label: 'laranja', grams: 130 },
  pera: { label: 'pera', grams: 130 },
  pao_frances: { label: 'pão francês', grams: 50 },
};

const MAX_GRAMS = 5000;

export const unitOf = (item: FoodItem) => (item.key && !item.original ? UNIT_PORTIONS[item.key] : undefined);

/** Sem gramas não há de onde partir a proporção; a refeição livre não tem peso real. */
export const canEditQuantity = (item: FoodItem) => (item.grams ?? 0) > 0 && item.key !== 'refeed';

/** Mesmo texto de formatFoodQuantity do site. */
export function formatQuantity(item: FoodItem, grams: number) {
  const unit = unitOf(item);
  if (!unit) return `${Math.round(grams)} g`;
  const units = Math.round(grams / unit.grams);
  return `${units} ${unit.label}${units === 1 ? '' : 's'}`;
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
  if (grams <= 0) throw new Error('A quantidade precisa ser maior que zero. Para zerar um alimento, use o site.');
  if (grams > MAX_GRAMS) throw new Error('Quantidade alta demais. Confira o número.');
  return grams;
}

/** Calorias e macros acompanham a quantidade na mesma proporção, como no site. */
export function withGrams(item: FoodItem, grams: number): FoodItem {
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
  };
}

export const findFood = (snapshot: OrbeSnapshot, { day, mealId, index }: FoodTarget) =>
  snapshot.mealsByDay[day]?.find((meal) => meal.id === mealId)?.items[index];

/** Devolve null quando a quantidade não mudou. */
export function createQuantityEdit(snapshot: OrbeSnapshot, target: FoodTarget, input: string): QuantityEdit | null {
  const item = findFood(snapshot, target);
  if (!item || !canEditQuantity(item)) throw new Error('Este alimento não pode ser editado aqui.');
  if (input.trim().replace('.', ',') === amountOf(item)) return null;
  const grams = parseAmount(item, input);
  const { day, mealId, index } = target;
  return { kind: 'quantity', day, mealId, index, name: item.name, from: [item.grams ?? 0], grams, quantity: formatQuantity(item, grams) };
}

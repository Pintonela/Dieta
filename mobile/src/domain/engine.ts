/** Liga o motor nutricional do site às tabelas e porções copiadas para o app. */
import * as nutritionReferences from './food-tables.mjs';
import { installNutritionEngine } from './nutrition-engine.mjs';
import { SWAPS, swapGroup } from './swap-table.ts';

/** Alimento e refeição como o site grava: o ajuste devolve tudo o que recebeu, sem perder campos. */
export type RawFood = { name?: string; key?: string; qty?: string; grams?: number; nutritionProfile?: Record<string, unknown> } & Record<string, unknown>;
export type RawMeal = { id: string; title?: string; items: RawFood[] } & Record<string, unknown>;
export type MacroTotals = { kcal: number; p: number; c: number; g: number };
export type MacroSettings = {
  kcal: number; proteinPerKg: number; carbsPercent: number; fatPercent: number;
  assessmentWeight: number; assessmentDate: string | null; proteinPercent?: number; valid?: boolean;
  /** O que a pessoa disse que não come quando montou esta dieta. As trocas respeitam. */
  restrictions?: string;
};

/** Alimentos contados por unidade. Igual a UNIT_PORTIONS do site (conferido em teste). */
export const UNIT_PORTIONS: Record<string, { label: string; plural?: string; grams: number }> = {
  ovo: { label: 'ovo', grams: 60 },
  maca: { label: 'maçã', grams: 130 },
  banana: { label: 'banana', grams: 80 },
  laranja: { label: 'laranja', grams: 130 },
  pera: { label: 'pera', grams: 130 },
  pao_frances: { label: 'pão francês', plural: 'pães franceses', grams: 50 },
};

function swapOf(item: RawFood) {
  const { originalKey, originalName, name } = item;
  if (typeof originalKey !== 'string' || !originalKey || typeof originalName !== 'string' || !originalName || name === originalName) return null;
  // Trocas antigas podem vir de outro grupo: o nome da opção basta, porque a composição por 100 g é a mesma.
  return swapGroup(originalKey, originalName).find((option) => option.name === name) ?? SWAPS.flatMap(({ options }) => options).find((option) => option.name === name) ?? null;
}

function swapReference(item: RawFood) {
  const option = swapOf(item);
  if (!option) return null;
  const per100 = (field: 'kcal' | 'p' | 'g' | 'c' | 'f' | 'cl') => (option[field] * 100) / option.grams;
  return { kcal: per100('kcal'), p: per100('p'), g: per100('g'), c: per100('c'), f: per100('f'), availableCarbs: per100('cl'),
    source: 'Tabela de substituições do app (proxy: valor aproximado)' };
}

export const unitConfig = (item: RawFood) => (swapOf(item) ? null : UNIT_PORTIONS[item.key ?? ''] ?? null);

export function formatUnits(unit: { label: string; plural?: string; grams: number }, grams: number) {
  const units = Math.round(grams / unit.grams);
  return `${units} ${units === 1 ? unit.label : unit.plural ?? `${unit.label}s`}`;
}

export function formatRawQuantity(item: RawFood, grams = item.grams) {
  const amount = Math.max(0, Number(grams) || 0);
  const unit = unitConfig(item);
  return unit ? formatUnits(unit, amount) : `${Math.round(amount)} g`;
}

const MACROS = ['kcal', 'p', 'c', 'f', 'cl', 'g'] as const;
const plainSum = (items: RawFood[]) =>
  Object.fromEntries(MACROS.map((field) => [field, items.reduce((total, item) => total + (Number(item[field]) || 0), 0)]));

export function macroTargets({ kcal, assessmentWeight, proteinPerKg, carbsPercent, fatPercent }: MacroSettings) {
  const p = kcal > 0 ? assessmentWeight * proteinPerKg : 0;
  const c = (kcal * carbsPercent) / 100 / 4;
  const g = (kcal * fatPercent) / 100 / 9;
  return { kcal, p, c, g, valid: Math.abs(kcal - p * 4 - c * 4 - g * 9) <= 1 };
}

// O motor só lê do estado os alimentos prioritários; as refeições são passadas a cada chamada.
let priorities: Record<string, string[]> = {};
const engine = installNutritionEngine({
  getState: () => ({ priorityFoodsByDay: priorities }),
  getDayMeals: () => [],
  calcDayMacros: (meals: RawMeal[]) => engine.sumMacros(meals.flatMap((meal) => meal.items)),
  calculateMacroGramTargets: macroTargets,
  getFoodUnitConfig: unitConfig,
  formatFoodQuantity: formatRawQuantity,
  originalSumMacros: plainSum,
  nutritionReferences,
  getSwapReference: swapReference,
});

export const copyOf = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

/** Cópia das refeições com a composição conferida nas tabelas, como o site faz ao abrir. */
export function verifiedMeals(meals: RawMeal[]) {
  const next = copyOf(meals);
  next.forEach((meal) => meal.items.forEach(engine.applyVerifiedFoodComposition));
  return next;
}

export function previewAdjustment(day: string, settings: MacroSettings, base: RawMeal[], priority: string[], avoidBread = false) {
  priorities = { [day]: priority };
  const asked: MacroSettings & { avoidBread: boolean } = { ...settings, avoidBread };
  return engine.buildMacroAdjustmentPreview(day, asked, base);
}

/** O mesmo alimento com outra quantidade, calculado pela tabela; null quando não há referência. */
export function composedFood(item: RawFood, grams: number): RawFood | null {
  const food = engine.applyVerifiedFoodComposition({ ...copyOf(item), grams });
  return food.nutritionMissing ? null : { ...food, qty: formatRawQuantity(food, grams) };
}

export const composeInPlace = engine.applyVerifiedFoodComposition;
export const totalsOf = (meals: RawMeal[]) => engine.sumMacros(meals.flatMap((meal) => meal.items));

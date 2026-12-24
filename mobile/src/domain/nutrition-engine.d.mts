import type { MacroSettings, MacroTotals, RawFood, RawMeal } from './engine.ts';

export type EngineChange = {
  mealId: string; itemIdx: number; name: string; from: number; to: number; fromDisplay: string; toDisplay: string;
  solverBaseGrams: number; isRefeed: boolean; isNewFood: boolean; newFood?: RawFood; nutritionSeeded: boolean;
};
export type EnginePreview = { before: MacroTotals; after: MacroTotals; targets: MacroTotals; changes: EngineChange[]; error?: undefined } | { error: string };
export function installNutritionEngine(deps: Record<string, unknown>): {
  applyVerifiedFoodComposition(item: RawFood): RawFood;
  sumMacros(items: RawFood[]): MacroTotals & { nutritionDetails: Record<string, number | null>; nutritionCoverage: Record<string, { known: number; total: number }>; nutritionSources: string[] };
  buildMacroAdjustmentPreview(dayId: string, settings: MacroSettings, sourceMeals: RawMeal[]): EnginePreview;
};

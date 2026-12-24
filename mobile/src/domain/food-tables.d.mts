export type FoodReference = { kcal: number; p: number; g: number; c: number; f: number; source: string } & Record<string, number | string>;
export const TACO_FOODS: Record<string, FoodReference>;
export const BRAND_FOODS: Record<string, FoodReference>;
export const TBCA_FOODS: Record<string, FoodReference>;
export const USDA_FOODS: Record<string, FoodReference>;

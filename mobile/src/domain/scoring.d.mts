type ScoredFood = { name?: string; key?: string; grams?: number | null };
export function calculateNutritionScore(input: { items: ScoredFood[]; isComplete: boolean }): {
  status: 'no_data' | 'incomplete' | 'unavailable' | 'scored'; score: number | null; fruitVegetableGrams: number | null;
  fruitVegetablePoints?: number; beansObserved: boolean | null; beansPoints?: number; fruitVarieties: number;
  unknownCount?: number; missingProduceGrams?: boolean;
};

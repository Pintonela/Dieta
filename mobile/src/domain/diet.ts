/** Meta do dia e ajuste das quantidades. Mesmas contas do site; a gravação na nuvem está em cloud-write.ts. */
import { composeInPlace, copyOf, formatRawQuantity, macroTargets, previewAdjustment, totalsOf, verifiedMeals, type MacroSettings, type MacroTotals, type RawMeal } from './engine.ts';
import { hasUnknownMacros } from './free-meal.ts';
import type { DayId, FoodItem, OrbeSnapshot } from './orbe-state.ts';
import { withRealSpend } from './projection.ts';
import { unitOf } from './quantity.ts';
import { goalProblem, underweight } from './safety.ts';
import { restrictionsOf } from './swaps.ts';

/** Troca as refeições do dia pelo resultado do ajuste. `before` identifica a dieta que a pessoa viu. */
export type DietAdjust = {
  kind: 'diet'; day: DayId; before: string; meals: RawMeal[]; base: RawMeal[];
  /** null: a avaliação não tem peso, e a meta salva fica como está. */
  settings: MacroSettings | null; priorities: string[];
};
/** `before`: a dieta que o dia tinha. Falta só em mudanças guardadas por versões antigas do app. */
export type DietCopy = { kind: 'copy'; from: DayId; day: DayId; before?: string };
export type DietRevert = { kind: 'revert'; day: DayId; before: string };
export type TemplateSave = { kind: 'template'; id: string; name: string; createdAt: string; day: DayId };
export type TemplateApply = { kind: 'templateApply'; id: string; day: DayId; before?: string };
export type TemplateDelete = { kind: 'templateDelete'; id: string };
export type DietChange = DietAdjust | DietCopy | DietRevert | TemplateSave | TemplateApply | TemplateDelete;

/** Alimentos e quantidades do dia. A gravação recusa a mudança se a nuvem tiver outra dieta. */
export const dietKey = (meals: RawMeal[]) => JSON.stringify(meals.map((meal) => [meal.id, meal.items.map((item) => [item.name, item.grams])]));

export const LIMITS = { protein: [0.8, 2.3], fat: [15, 30], kcal: [1, 10000] } as const;
export const MAX_TEMPLATES = 50;

/** Só a avaliação mais recente vale: sem peso ou gasto nela, os campos ficam ausentes. */
export function goalSource({ measurements, plan }: Pick<OrbeSnapshot, 'measurements' | 'plan'>) {
  const latest = measurements[0] && withRealSpend({ plan }, measurements[0]);
  return latest ? { date: latest.date, weight: latest.weight, get: latest.get ?? null, tmb: latest.tmb ?? null, thin: underweight(latest.weight, latest.body) } : null;
}

/** Metas salvas para o dia ou, sem elas, as que a dieta atual já segue. */
export function initialSettings(saved: Partial<MacroSettings> | undefined, total: MacroTotals, weight: number, date: string | null): MacroSettings {
  const number = (value: unknown) => (value === null || value === undefined ? NaN : Number(value));
  const kcal = Number.isFinite(number(saved?.kcal)) ? Math.max(0, Number(saved!.kcal)) : Math.round(total.p * 4 + total.c * 4 + total.g * 9 || total.kcal || 2000);
  const between = (value: number, [low, high]: readonly [number, number]) => value >= low && value <= high;
  let proteinPerKg = number(saved?.proteinPerKg);
  if (!between(proteinPerKg, LIMITS.protein)) proteinPerKg = weight > 0 ? Math.max(0.8, Math.min(2.3, total.p / weight)) : 1.6;
  let carbsPercent = number(saved?.carbsPercent);
  if (!between(carbsPercent, [0, 100])) carbsPercent = 40;
  let fatPercent = number(saved?.fatPercent);
  if (!between(fatPercent, LIMITS.fat)) {
    const proteinPercent = kcal > 0 ? ((weight * proteinPerKg * 4) / kcal) * 100 : 0;
    fatPercent = 100 - proteinPercent - carbsPercent;
    if (!between(fatPercent, LIMITS.fat)) {
      fatPercent = 25;
      carbsPercent = Math.max(0, 75 - proteinPercent);
    }
  }
  return { kcal, proteinPerKg, carbsPercent, fatPercent, assessmentWeight: weight, assessmentDate: date };
}

/** Proteína vem do peso, gordura da escolha; o carboidrato fecha as calorias. */
export function balance(settings: MacroSettings): MacroSettings & { proteinPercent: number; valid: boolean } {
  const { kcal, assessmentWeight, proteinPerKg } = settings;
  const proteinPercent = kcal > 0 ? ((assessmentWeight * proteinPerKg * 4) / kcal) * 100 : 0;
  const fatPercent = Math.max(15, Math.min(30, settings.fatPercent));
  const carbsPercent = 100 - proteinPercent - fatPercent;
  return { ...settings, carbsPercent, fatPercent, proteinPercent, valid: carbsPercent >= -0.01 && proteinPercent >= 0 && proteinPercent <= 85 };
}

/** Lê os campos digitados. Lança a explicação quando algo não serve. */
export function readGoal(form: { kcal: string; protein: string; fat: string }, weight: number | null, date: string | null, person: Parameters<typeof goalProblem>[1] = {}) {
  const read = (label: string, typed: string, [low, high]: readonly [number, number], unit: string) => {
    const value = /^\d{1,5}([.,]\d{1,2})?$/.test(typed.trim()) ? Number(typed.trim().replace(',', '.')) : NaN;
    if (!(value >= low && value <= high)) throw new Error(`${label}: informe um valor entre ${String(low).replace('.', ',')} e ${String(high).replace('.', ',')} ${unit}, sem ponto de milhar.`);
    return value;
  };
  if (!weight) throw new Error('A avaliação mais recente não tem peso. Registre uma avaliação com peso para calcular a proteína.');
  const goal = balance({
    kcal: read('Calorias', form.kcal, LIMITS.kcal, 'kcal'), proteinPerKg: read('Proteína', form.protein, LIMITS.protein, 'g por kg'),
    fatPercent: read('Gorduras', form.fat, LIMITS.fat, '%'), carbsPercent: 0, assessmentWeight: weight, assessmentDate: date,
  });
  if (!goal.valid) throw new Error('A proteína e a gordura já passam das calorias. Aumente as calorias ou reduza uma delas.');
  const problem = goalProblem(goal.kcal, person);
  if (problem) throw new Error(problem);
  return goal;
}

export type Adjustment = { change: DietAdjust; before: MacroTotals; after: MacroTotals; targets: MacroTotals; foods: { name: string; meal: string; from: string; to: string }[] };

/** Nova quantidade, com tudo o que o alimento tem na mesma proporção. */
function resize(item: RawMeal['items'][number], grams: number) {
  const factor = grams / Number(item.grams);
  for (const field of ['kcal', 'p', 'c', 'f', 'cl', 'g']) item[field] = (Number(item[field]) || 0) * factor;
  if (item.nutritionProfile) {
    for (const [field, value] of Object.entries(item.nutritionProfile)) if (typeof value === 'number' && Number.isFinite(value)) item.nutritionProfile[field] = value * factor;
  }
  item.grams = grams;
  item.qty = formatRawQuantity(item, grams);
}

/**
 * Passo pequeno nas calorias, sem trocar o jeito da dieta. Mexe só em porções de carboidrato e gordura:
 * proteína, frutas, verduras e o que se conta por unidade ficam iguais. Lança um erro quando o passo pede mais de 30% de mudança.
 */
export function stepCalories(snapshot: OrbeSnapshot, day: DayId, settings: MacroSettings, step: number): { change: DietAdjust; before: MacroTotals; after: MacroTotals } {
  const before = snapshot.plan?.meals[day];
  if (!before?.length || hasUnknownMacros(before)) throw new Error('Este dia não pode ser ajustado.');
  const current = verifiedMeals(before);
  const meals = copyOf(current);
  const items = meals.flatMap((meal) => meal.items).filter((item) => {
    const [grams, kcal] = [Number(item.grams), Number(item.kcal)];
    return grams > 0 && kcal / grams >= 0.8 && Number(item.p) * 4 < kcal * 0.35 && !unitOf({ key: item.key } as FoodItem);
  });
  const share = step / items.reduce((sum, item) => sum + Number(item.kcal), 0);
  if (!(Math.abs(share) <= 0.3)) throw new Error('As porções deste dia não têm espaço para a mudança.');
  for (const item of items) {
    const grams = Number(item.grams) * (1 + share);
    resize(item, grams >= 50 ? Math.round(grams / 5) * 5 : Math.max(1, Math.round(grams)));
  }
  const { restrictions } = snapshot.plan?.settings[day] ?? {};
  if (restrictions) settings = { ...settings, restrictions };
  return { change: { kind: 'diet', day, before: dietKey(before), meals, base: snapshot.plan?.bases[day] ? copyOf(snapshot.plan.bases[day]!) : current, settings, priorities: snapshot.plan?.priorities[day] ?? [] }, before: totalsOf(current), after: totalsOf(meals) };
}

/** Calcula a dieta ajustada sem gravar nada. Parte sempre da mesma base, para ajustes seguidos não se acumularem. */
export function planAdjustment(snapshot: OrbeSnapshot, day: DayId, settings: MacroSettings, priorities: string[]): Adjustment {
  const before = snapshot.plan?.meals[day];
  if (!before?.length) throw new Error('Não há dieta neste dia para ajustar.');
  if (hasUnknownMacros(before)) throw new Error('Este dia tem uma refeição livre: sem saber proteína, carboidratos e gorduras dela, não dá para fechar a meta. Volte a refeição ao que era e tente de novo.');
  const current = verifiedMeals(before);
  const base = snapshot.plan?.bases[day] ? copyOf(snapshot.plan.bases[day]!) : current;
  const { restrictions } = snapshot.plan?.settings[day] ?? {};
  if (restrictions) settings = { ...settings, restrictions };
  // O motor acrescenta pão ao café sem carboidrato: nunca para quem não pode, nem quando a restrição não foi entendida.
  const { excluded, unknown } = restrictionsOf(snapshot);
  const preview = previewAdjustment(day, settings, base, priorities, excluded.has('pao_frances') || unknown.length > 0);
  if (preview.error !== undefined) throw new Error(preview.error);
  const meals = copyOf(base);
  for (const change of preview.changes) {
    if (change.isNewFood && !(change.to > 0)) continue;
    const meal = meals.find((entry) => entry.id === change.mealId);
    let item = meal?.items[change.itemIdx];
    if (change.isNewFood && !item && meal) {
      item = { ...copyOf(change.newFood!), grams: change.solverBaseGrams || change.from || 50 };
      meal.items.push(item);
    }
    if (!item || (!(Number(item.grams) > 0) && !change.nutritionSeeded)) throw new Error('Não foi possível calcular uma das quantidades. Nada foi alterado.');
    if (change.nutritionSeeded && !(Number(item.grams) > 0)) {
      item.grams = change.to;
      composeInPlace(item);
      item.qty = formatRawQuantity(item, change.to);
      continue;
    }
    resize(item, change.to);
  }
  const foods = meals.flatMap((meal) => meal.items.flatMap((item, index) => {
    const old = current.find((entry) => entry.id === meal.id)?.items[index];
    if (old && Math.abs(Number(old.grams) - Number(item.grams)) < 0.5) return [];
    return [{ name: item.name ?? 'Alimento sem nome', meal: meal.title ?? 'Refeição', from: old ? formatRawQuantity(old) : 'não havia', to: formatRawQuantity(item) }];
  }));
  return { change: { kind: 'diet', day, before: dietKey(before), meals, base, settings, priorities }, before: totalsOf(current), after: totalsOf(meals), targets: macroTargets(settings), foods };
}

export const NUTRIENTS: { field: string; label: string; unit: string }[] = [
  ['fiber', 'Fibras', 'g'], ['proteinAnimal', 'Proteína animal', 'g'], ['proteinPlant', 'Proteína vegetal', 'g'], ['carbsAvailable', 'Carboidratos disponíveis', 'g'],
  ['sugarsTotal', 'Açúcares totais', 'g'], ['sugarsAdded', 'Açúcares adicionados', 'g'], ['fatSaturated', 'Gordura saturada', 'g'],
  ['fatMonounsaturated', 'Gordura monoinsaturada', 'g'], ['fatPolyunsaturated', 'Gordura poli-insaturada', 'g'], ['fatTrans', 'Gordura trans', 'g'],
  ['cholesterol', 'Colesterol', 'mg'], ['sodium', 'Sódio', 'mg'], ['potassium', 'Potássio', 'mg'], ['calcium', 'Cálcio', 'mg'], ['iron', 'Ferro', 'mg'],
  ['magnesium', 'Magnésio', 'mg'], ['manganese', 'Manganês', 'mg'], ['phosphorus', 'Fósforo', 'mg'], ['copper', 'Cobre', 'mg'], ['zinc', 'Zinco', 'mg'],
  ['retinol', 'Retinol', 'µg'], ['thiamin', 'Vitamina B1', 'mg'], ['riboflavin', 'Vitamina B2', 'mg'], ['niacin', 'Vitamina B3', 'mg'], ['vitaminB6', 'Vitamina B6', 'mg'],
  ['vitaminB12', 'Vitamina B12', 'µg'], ['folate', 'Folato', 'µg'], ['vitaminC', 'Vitamina C', 'mg'], ['vitaminD', 'Vitamina D', 'µg'], ['vitaminE', 'Vitamina E', 'mg'],
].map(([field, label, unit]) => ({ field, label, unit }));

/** Total por nutriente e quantos alimentos têm esse dado: sem nenhum, o valor é ausente, e não zero. */
export function nutrientsOf(meals: RawMeal[]) {
  const { nutritionDetails, nutritionCoverage, nutritionSources } = totalsOf(verifiedMeals(meals));
  return {
    rows: NUTRIENTS.map((entry) => ({ ...entry, value: nutritionDetails[entry.field], ...nutritionCoverage[entry.field] })),
    sources: nutritionSources,
  };
}

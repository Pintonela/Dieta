import { toMeasurement, type AssessmentAdd, type AssessmentDelete } from './assessment.ts';
import { applyDiary, type DiaryEdit } from './diary.ts';
import type { DietChange } from './diet.ts';
import { composedFood, type RawFood } from './engine.ts';
import { removeFrom, shiftMarks, type FoodRemove } from './food-remove.ts';
import { freeItem, isFreeMeal, type FreeMeal, type FreeMealUndo } from './free-meal.ts';
import { dayIdOf, localDateKey, parseFood, parseMeals, type DayId, type Measurement, type OrbeSnapshot } from './orbe-state.ts';
import type { DietDraft } from './nutri-draft.ts';
import type { ProjectionEdit } from './projection.ts';
import { withGrams, type QuantityEdit } from './quantity.ts';
import { waterAfter, type Drink, type WaterEdit } from './water.ts';
import { applySwap, type FoodSwap } from './swaps.ts';

/** Marcação de consumo feita no celular, ainda não confirmada pela nuvem. */
export type Mark = {
  day: DayId;
  mealId: string;
  index: number;
  /** Nome no momento do toque: se a dieta mudou no site, o índice pode apontar para outro alimento. */
  name: string;
  date: string;
  done: boolean;
  /** Desfeita: volta a ficar sem resposta, em vez de “não comi”. */
  clear?: true;
};

/** Tudo o que espera na fila. Marcações salvas por versões antigas não têm `kind`. */
export type Change = Mark | QuantityEdit | FoodSwap | AssessmentAdd | AssessmentDelete | DietChange | DietDraft | ProjectionEdit | FreeMeal | FreeMealUndo | WaterEdit | Drink | DiaryEdit | FoodRemove;

const isEdit = (change: Change): change is QuantityEdit => 'kind' in change && change.kind === 'quantity';
/** Com o nome, uma troca no meio da fila não apaga o que veio antes dela para o outro alimento. */
const queueKey = (change: Change) => {
  if ('kind' in change && change.kind === 'water') return `w:${change.day}`;
  if ('kind' in change && change.kind === 'weigh') return `p:${change.date}`;
  if ('kind' in change && change.kind === 'note') return `n:${change.date}:${change.field}`;
  if ('kind' in change && change.kind !== 'quantity') return JSON.stringify(change);
  return `${isEdit(change) ? 'q' : 'm'}:${markKey(change)}:${change.name}`;
};

export const markKey = (mark: Pick<Mark, 'day' | 'mealId' | 'index'>) => `${mark.day}:${mark.mealId}:${mark.index}`;

export function createMarks(snapshot: OrbeSnapshot, mealId: string, indexes: number[], done: boolean | 'clear', now = new Date()): Mark[] {
  const day = dayIdOf(now);
  const items = snapshot.mealsByDay[day]?.find((meal) => meal.id === mealId)?.items ?? [];
  return indexes
    .filter((index) => items[index])
    .map((index) => ({ day, mealId, index, name: items[index].name, date: localDateKey(now), ...(done === 'clear' ? { done: false, clear: true } : { done }) }));
}

/** O que cada alimento da refeição tinha hoje: comido, não comido ou sem resposta. Serve para desfazer sem perder nada. */
export function answersOf(snapshot: OrbeSnapshot, mealId: string, now = new Date()): (boolean | 'clear')[] {
  const [day, date] = [dayIdOf(now), localDateKey(now)];
  const items = snapshot.mealsByDay[day]?.find((meal) => meal.id === mealId)?.items ?? [];
  return items.map((_, index) => {
    const key = markKey({ day, mealId, index });
    return snapshot.consumedOn[key] === date ? true : snapshot.loggedOn?.[key] === date ? false : 'clear';
  });
}

/** A nuvem pode ainda ter o alimento zerado: a segunda edição leva a composição da primeira na nova proporção. */
function scaleSeed({ seed, grams }: QuantityEdit, next: QuantityEdit): RawFood | undefined {
  return seed ? composedFood(seed, next.grams) ?? undefined : undefined;
}

/** Mantém só a última intenção de cada item. */
export function queueChanges(pending: Change[], added: Change[]): Change[] {
  const replaced = new Set(added.map(queueKey));
  // A edição substituída pode já estar a caminho da nuvem: a nova aceita partir dela também.
  const next = added.map((change) => {
    const before = isEdit(change) ? pending.find((entry) => queueKey(entry) === queueKey(change)) : undefined;
    if (!isEdit(change) || !before || !isEdit(before)) return change;
    const seed = change.seed ?? scaleSeed(before, change);
    return { ...change, from: [...new Set([...before.from, before.grams, ...change.from])], ...(seed ? { seed } : {}) };
  });
  return [...pending.filter((change) => !replaced.has(queueKey(change))), ...next];
}

/** Retira da fila o que foi enviado, preservando mudanças feitas durante o envio. */
export function removeSent(pending: Change[], sent: Change[]): Change[] {
  // Pelo objeto, e não pelo conteúdo: desfazer e refazer durante o envio cria uma mudança igual que ainda precisa subir.
  const done = new Set(sent);
  return pending.filter((change) => !done.has(change));
}

/** Apagar os dados só descarta mudanças não enviadas se quem usa o app aceitou perdê-las. */
export function assertCanClear(pending: Change[], discardPending: boolean) {
  if (pending.length && !discardPending) throw new Error('Há alterações que ainda não chegaram à nuvem. Nada foi removido.');
}

/** O que a tela mostra: dados da nuvem mais as mudanças que ainda vão subir. */
export function withChanges(snapshot: OrbeSnapshot, pending: Change[]): OrbeSnapshot {
  if (!pending.length) return snapshot;
  let consumedOn = { ...snapshot.consumedOn };
  let mealsByDay = { ...snapshot.mealsByDay };
  let loggedOn = { ...snapshot.loggedOn };
  const removed = new Set<string>();
  let plan = snapshot.plan;
  let water = snapshot.water;
  let diary = snapshot.diary;
  const added: Measurement[] = [];
  for (const change of pending) {
    if ('kind' in change && change.kind === 'swap') mealsByDay = applySwap(mealsByDay, change);
    else if ('kind' in change && change.kind === 'assessment') added.push(toMeasurement(change.record));
    else if ('kind' in change && change.kind === 'assessmentDelete') removed.add(change.id);
    else if ('kind' in change && change.kind === 'diet') mealsByDay[change.day] = parseMeals(change.meals);
    else if ('kind' in change && change.kind === 'draft') {
      mealsByDay[change.day] = parseMeals(change.meals);
      // São outros alimentos: a marcação do anterior não vale para eles.
      for (const dates of [consumedOn, loggedOn]) for (const key of Object.keys(dates)) if (key.startsWith(`${change.day}:`)) delete dates[key];
    }
    else if ('kind' in change && change.kind === 'freeMeal') {
      const already = mealsByDay[change.day]?.some((meal) => meal.id === change.mealId && isFreeMeal(meal));
      mealsByDay[change.day] = mealsByDay[change.day]?.map((meal) => (meal.id === change.mealId ? { ...meal, items: [parseFood(freeItem(change.kcal))] } : meal));
      if (!already) for (const dates of [consumedOn, loggedOn]) for (const key of Object.keys(dates)) if (key.startsWith(`${change.day}:${change.mealId}:`)) delete dates[key];
    }
    else if ('kind' in change && change.kind === 'projection') plan = plan && { ...plan, projection: { ...plan.projection, ...change.values } };
    else if ('kind' in change && change.kind === 'water') water = { ...water, [change.day]: { ml: change.ml, date: change.date } };
    else if ('kind' in change && change.kind === 'drink') water = { ...water, [change.day]: { ml: waterAfter(water?.[change.day]?.date === change.date ? water[change.day]!.ml : 0, change.ml), date: change.date } };
    else if ('kind' in change && (change.kind === 'extra' || change.kind === 'extraDelete' || change.kind === 'weigh' || change.kind === 'note')) diary = applyDiary(diary, change);
    // Cópia, modelos, reversão e volta da refeição livre são feitos pela nuvem: aparecem quando ela responder.
    else if ('kind' in change && change.kind === 'foodRemove') {
      const meals = removeFrom(mealsByDay[change.day], change);
      if (!meals) continue;
      mealsByDay[change.day] = meals;
      consumedOn = shiftMarks(consumedOn, change);
      loggedOn = shiftMarks(loggedOn, change);
    } else if ('kind' in change && change.kind !== 'quantity') continue;
    else if (isEdit(change)) {
      mealsByDay[change.day] = mealsByDay[change.day]?.map((meal) => meal.id !== change.mealId ? meal : {
        ...meal,
        items: meal.items.map((item, index) => index === change.index && item.name === change.name ? withGrams(item, change.grams) : item),
      });
    } else if (change.clear) {
      for (const dates of [consumedOn, loggedOn]) if (dates[markKey(change)] === change.date) delete dates[markKey(change)];
    } else {
      loggedOn[markKey(change)] = change.date;
      if (change.done) consumedOn[markKey(change)] = change.date;
      else delete consumedOn[markKey(change)];
    }
  }
  const measurements = [...added, ...snapshot.measurements.filter(({ id }) => !added.some((entry) => entry.id === id))]
    .filter(({ id }) => !removed.has(id))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return { ...snapshot, mealsByDay, consumedOn, loggedOn, water, diary, plan, measurements };
}

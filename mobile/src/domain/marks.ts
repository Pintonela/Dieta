import { dayIdOf, localDateKey, type DayId, type OrbeSnapshot } from './orbe-state.ts';
import { withGrams, type QuantityEdit } from './quantity.ts';

/** Marcação de consumo feita no celular, ainda não confirmada pela nuvem. */
export type Mark = {
  day: DayId;
  mealId: string;
  index: number;
  /** Nome no momento do toque: se a dieta mudou no site, o índice pode apontar para outro alimento. */
  name: string;
  date: string;
  done: boolean;
};

/** Tudo o que espera na fila. Marcações salvas por versões antigas não têm `kind`. */
export type Change = Mark | QuantityEdit;

const isEdit = (change: Change): change is QuantityEdit => 'kind' in change;
const queueKey = (change: Change) => `${isEdit(change) ? 'q' : 'm'}:${markKey(change)}`;

export const markKey = (mark: Pick<Mark, 'day' | 'mealId' | 'index'>) => `${mark.day}:${mark.mealId}:${mark.index}`;

export function createMarks(snapshot: OrbeSnapshot, mealId: string, indexes: number[], done: boolean, now = new Date()): Mark[] {
  const day = dayIdOf(now);
  const items = snapshot.mealsByDay[day]?.find((meal) => meal.id === mealId)?.items ?? [];
  return indexes
    .filter((index) => items[index])
    .map((index) => ({ day, mealId, index, name: items[index].name, date: localDateKey(now), done }));
}

/** Mantém só a última intenção de cada item. */
export function queueChanges(pending: Change[], added: Change[]): Change[] {
  const replaced = new Set(added.map(queueKey));
  // A edição substituída pode já estar a caminho da nuvem: a nova aceita partir dela também.
  const next = added.map((change) => {
    const before = isEdit(change) ? pending.find((entry) => queueKey(entry) === queueKey(change)) : undefined;
    if (!isEdit(change) || !before || !isEdit(before) || before.name !== change.name) return change;
    return { ...change, from: [...new Set([...before.from, before.grams, ...change.from])] };
  });
  return [...pending.filter((change) => !replaced.has(queueKey(change))), ...next];
}

/** Retira da fila o que foi enviado, preservando mudanças feitas durante o envio. */
export function removeSent(pending: Change[], sent: Change[]): Change[] {
  const done = new Set(sent.map((change) => JSON.stringify(change)));
  return pending.filter((change) => !done.has(JSON.stringify(change)));
}

/** Apagar os dados só descarta mudanças não enviadas se quem usa o app aceitou perdê-las. */
export function assertCanClear(pending: Change[], discardPending: boolean) {
  if (pending.length && !discardPending) throw new Error('Há alterações que ainda não chegaram à nuvem. Nada foi removido.');
}

/** O que a tela mostra: dados da nuvem mais as mudanças que ainda vão subir. */
export function withChanges(snapshot: OrbeSnapshot, pending: Change[]): OrbeSnapshot {
  if (!pending.length) return snapshot;
  const consumedOn = { ...snapshot.consumedOn };
  const mealsByDay = { ...snapshot.mealsByDay };
  for (const change of pending) {
    if (isEdit(change)) {
      mealsByDay[change.day] = mealsByDay[change.day]?.map((meal) => meal.id !== change.mealId ? meal : {
        ...meal,
        items: meal.items.map((item, index) => index === change.index && item.name === change.name ? withGrams(item, change.grams) : item),
      });
    } else if (change.done) consumedOn[markKey(change)] = change.date;
    else delete consumedOn[markKey(change)];
  }
  return { ...snapshot, mealsByDay, consumedOn };
}

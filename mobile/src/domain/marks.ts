import { dayIdOf, localDateKey, type DayId, type OrbeSnapshot } from './orbe-state.ts';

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

export const markKey = (mark: Pick<Mark, 'day' | 'mealId' | 'index'>) => `${mark.day}:${mark.mealId}:${mark.index}`;

export function createMarks(snapshot: OrbeSnapshot, mealId: string, indexes: number[], done: boolean, now = new Date()): Mark[] {
  const day = dayIdOf(now);
  const items = snapshot.mealsByDay[day]?.find((meal) => meal.id === mealId)?.items ?? [];
  return indexes
    .filter((index) => items[index])
    .map((index) => ({ day, mealId, index, name: items[index].name, date: localDateKey(now), done }));
}

/** Mantém só a última intenção de cada item. */
export function queueMarks(pending: Mark[], added: Mark[]): Mark[] {
  const replaced = new Set(added.map(markKey));
  return [...pending.filter((mark) => !replaced.has(markKey(mark))), ...added];
}

/** Retira da fila o que foi enviado, preservando toques feitos durante o envio. */
export function removeSent(pending: Mark[], sent: Mark[]): Mark[] {
  const done = new Set(sent.map((mark) => JSON.stringify(mark)));
  return pending.filter((mark) => !done.has(JSON.stringify(mark)));
}

/** Apagar os dados só descarta marcações não enviadas se quem usa o app aceitou perdê-las. */
export function assertCanClear(pending: Mark[], discardPending: boolean) {
  if (pending.length && !discardPending) throw new Error('Há marcações que ainda não chegaram à nuvem. Nada foi removido.');
}

/** O que a tela mostra: dados da nuvem mais as marcações que ainda vão subir. */
export function withMarks(snapshot: OrbeSnapshot, pending: Mark[]): OrbeSnapshot {
  if (!pending.length) return snapshot;
  const consumedOn = { ...snapshot.consumedOn };
  for (const mark of pending) {
    if (mark.done) consumedOn[markKey(mark)] = mark.date;
    else delete consumedOn[markKey(mark)];
  }
  return { ...snapshot, consumedOn };
}

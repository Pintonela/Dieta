import { latestAssessment } from './latest-assessment.ts';
import { dayIdOf, localDateKey, type DayId, type OrbeSnapshot } from './orbe-state.ts';

/** Meta e limite são os mesmos do site. */
export const WATER_TARGET = 3750;
const ML_PER_KG = 35;
export const WATER_MAX = 6000;

/** Total do dia. Só existe na fila de versões antigas do app. */
export type WaterEdit = { kind: 'water'; day: DayId; date: string; ml: number };
/** Cada toque é um acréscimo: dois aparelhos somam. A nuvem guarda o `id`, e reenviar não soma duas vezes. */
export type Drink = { kind: 'drink'; id: string; day: DayId; date: string; ml: number };

/** Água de hoje. A anotada em outra data não conta. */
export function waterOf(snapshot: OrbeSnapshot, now = new Date()) {
  const entry = snapshot.water?.[dayIdOf(now)];
  return entry?.date === localDateKey(now) ? entry.ml : 0;
}

/** A meta do site é de quem já o usava. Nas outras contas ela sai do peso, com a referência comum de 35 ml por kg; sem peso, não há meta. */
export function waterGoal(snapshot: OrbeSnapshot): number | null {
  if (snapshot.hevy || !snapshot.account) return WATER_TARGET;
  const weight = latestAssessment(snapshot)?.weight;
  return weight ? Math.round((weight * ML_PER_KG) / 250) * 250 : null;
}

export const waterAfter = (before: number, ml: number) => Math.min(WATER_MAX, Math.max(0, before + ml));
/** `null` quando o dia já está no limite. */
export function addWater(snapshot: OrbeSnapshot, ml: number, now = new Date()): Drink | null {
  const before = waterOf(snapshot, now);
  const change = waterAfter(before, ml) - before;
  return change ? { kind: 'drink', id: `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, day: dayIdOf(now), date: localDateKey(now), ml: change } : null;
}

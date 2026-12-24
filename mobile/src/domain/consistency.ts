/** Consistência de treinos por semana, de segunda a domingo. Semana sem histórico lido fica ausente, e não zerada. */
import { localDateKey, type Measurement } from './orbe-state.ts';
import { parseDays } from './training-week.ts';
import { readUntil, type Training } from './workouts.ts';

/** Referência do site quando a pessoa não disse quantos dias treina. */
const REFERENCE_DAYS = 2;

export type WeekCount = { start: string; days: number | null; current: boolean; met: boolean };
export type Consistency = { weeks: WeekCount[]; goal: number; chosen: boolean; metWeeks: number; knownWeeks: number; /** null: há semanas recentes que não foram lidas do Hevy. */ streak: number | null };

export function consistencyOf(training: Training, latest: Measurement | undefined, now = new Date(), count = 8): Consistency | null {
  const { workouts, more } = training;
  if (!workouts.length) return null;
  const until = readUntil(training);
  const chosen = parseDays(latest?.focus?.trainingDays).length;
  const goal = chosen || REFERENCE_DAYS;
  const trained = new Set(workouts.map(({ startTime }) => localDateKey(new Date(startTime))));
  const oldest = localDateKey(new Date(workouts[workouts.length - 1].startTime));
  const monday = now.getDate() - ((now.getDay() + 6) % 7);
  const weeks = Array.from({ length: count }, (_, index): WeekCount => {
    const back = count - 1 - index;
    const keys = Array.from({ length: 7 }, (_day, offset) => localDateKey(new Date(now.getFullYear(), now.getMonth(), monday - back * 7 + offset)));
    // Antes do primeiro treino lido não se sabe; com mais páginas por ler, o próprio começo pode estar incompleto.
    const known = more ? oldest < keys[0] : oldest <= keys[6];
    const found = keys.filter((key) => trained.has(key)).length;
    // Semana passada lida pela metade: só vale se a meta já estava cumprida.
    const read = back === 0 ? until >= keys[0] : until >= keys[6] || found >= goal;
    const days = known && read ? found : null;
    return { start: keys[0], days, current: back === 0, met: days !== null && days >= goal };
  });
  // A semana de agora ainda não acabou: só entra na conta se a meta já foi cumprida.
  const counted = weeks.filter(({ days, current, met }) => days !== null && (!current || met));
  let streak = 0;
  for (const { met } of [...counted].reverse()) {
    if (!met) break;
    streak += 1;
  }
  return { weeks, goal, chosen: chosen > 0, metWeeks: counted.filter(({ met }) => met).length, knownWeeks: counted.length, streak: count > 1 && weeks[count - 2].days === null && until < weeks[count - 1].start ? null : streak };
}

/** Semanas com treino entre as últimas lidas: é o que faz o Norbi mudar de fase. */
export function trainedWeeks(training: Training | null, latest: Measurement | undefined, now = new Date()) {
  const weeks = training ? consistencyOf(training, latest, now)?.weeks ?? [] : [];
  return { trained: weeks.filter(({ days }) => days).length, total: weeks.length };
}

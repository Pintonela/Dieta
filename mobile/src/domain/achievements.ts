/** Conquistas por constância, contadas do que já está guardado. Nunca por peso, medida ou calorias. */
import type { OrbeSnapshot } from './orbe-state.ts';
import type { Training } from './workouts.ts';

export type Family = { id: string; title: string; unit: [string, string]; steps: number[]; path: '/treinos' | '/' | '/diario' | '/avaliar'; icon: { ios: 'dumbbell' | 'flame' | 'fork.knife' | 'square.and.pencil' | 'ruler'; android: string; web: string } };
export const FAMILIES: Family[] = [
  { id: 'treinos', title: 'Treinos feitos', unit: ['treino', 'treinos'], steps: [1, 10, 25, 50, 100, 250], path: '/treinos', icon: { ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' } },
  { id: 'seguidos', title: 'Dias seguidos', unit: ['dia', 'dias'], steps: [3, 7, 14, 30, 60, 100], path: '/', icon: { ios: 'flame', android: 'local_fire_department', web: 'local_fire_department' } },
  { id: 'comida', title: 'Dias com comida anotada', unit: ['dia', 'dias'], steps: [1, 7, 30, 60, 100, 200], path: '/', icon: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' } },
  { id: 'diario', title: 'Diário do dia', unit: ['dia', 'dias'], steps: [1, 7, 14, 30, 60, 100], path: '/diario', icon: { ios: 'square.and.pencil', android: 'edit_note', web: 'edit_note' } },
  { id: 'avaliacoes', title: 'Avaliações', unit: ['avaliação', 'avaliações'], steps: [1, 3, 6, 12], path: '/avaliar', icon: { ios: 'ruler', android: 'straighten', web: 'straighten' } },
];

export type Standing = Family & { count: number; earned: number[]; next: number | null };

/** Maior sequência que já houve: parar um dia não tira o que foi conquistado. */
export function longestRun(dates: Iterable<string>): number {
  let best = 0;
  let run = 0;
  let before = NaN;
  for (const date of [...new Set(dates)].sort()) {
    const day = Date.parse(`${date}T12:00:00Z`) / 86_400_000;
    run = day - before === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    before = day;
  }
  return best;
}

export function standingsOf(snapshot: OrbeSnapshot, training: Training | null, dayOf: (time: string) => string): Standing[] {
  const diary = Object.entries(snapshot.diary ?? {});
  const eaten = new Set([...diary.filter(([, { total, extras }]) => total?.n || extras?.length).map(([date]) => date), ...Object.values(snapshot.consumedOn)]);
  const noted = diary.filter(([, { note }]) => note).map(([date]) => date);
  const weighed = diary.filter(([, { weight }]) => weight).map(([date]) => date);
  const workouts = training?.workouts ?? [];
  const counts: Record<string, number> = {
    // O servidor sabe o total; a lista do app traz só os mais recentes.
    treinos: Math.max(workouts.length, (training?.sync?.stored ?? 0) + (training?.sync?.own ?? 0)),
    seguidos: longestRun([...eaten, ...noted, ...weighed, ...workouts.map(({ startTime }) => dayOf(startTime))]),
    comida: eaten.size, diario: noted.length, avaliacoes: snapshot.measurements.length,
  };
  return FAMILIES.map((family) => {
    const count = counts[family.id];
    return { ...family, count, earned: family.steps.filter((step) => count >= step), next: family.steps.find((step) => count < step) ?? null };
  });
}

export const badgeId = (family: string, step: number) => `${family}:${step}`;
export const earnedIds = (standings: Standing[]) => standings.flatMap(({ id, earned }) => earned.map((step) => badgeId(id, step)));
export const stepName = ({ unit }: Pick<Family, 'unit'>, step: number) => `${step} ${unit[step === 1 ? 0 : 1]}`;
export const TOTAL = FAMILIES.reduce((sum, { steps }) => sum + steps.length, 0);

/** Já vistas neste aparelho. */
export function parseSeen(content: string | null): string[] {
  try {
    const raw: unknown = JSON.parse(content ?? '[]');
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
/** A novidade a comemorar: uma pelo nome, várias pelo total. */
export function newsOf(standings: Standing[], seen: string[]): string | null {
  const fresh = standings.flatMap((family) => family.earned.filter((step) => !seen.includes(badgeId(family.id, step))).map((step) => `${family.title}: ${stepName(family, step)}`));
  return fresh.length > 1 ? `Você ganhou ${fresh.length} conquistas. Toque para ver.` : fresh[0] ?? null;
}

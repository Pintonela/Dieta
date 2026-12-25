import { latestAssessment } from './nutri-draft.ts';
import { dayIdOf, type OrbeSnapshot } from './orbe-state.ts';
import { planWeek } from './training-week.ts';

/** O treino sugerido para hoje pela avaliação mais recente: o nome, "descanso", ou null quando não dá para saber. */
export function todaySession(snapshot: OrbeSnapshot, now = new Date()): { name: string } | 'descanso' | null {
  const assessment = latestAssessment(snapshot);
  if (!assessment) return null;
  const result = planWeek(assessment, []);
  if ('missing' in result) return null;
  const session = result.plan.days.find(({ day }) => day === dayIdOf(now))?.session;
  return session ? { name: session.name } : 'descanso';
}

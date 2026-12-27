import { latestAssessment } from './latest-assessment.ts';
import { dayIdOf, type OrbeSnapshot } from './orbe-state.ts';
import { planWeek } from './training-week.ts';
import { groupPlans, type WorkoutPlan } from './workout-plan.ts';

/** O treino de hoje: pela semana montada mais nova que tenha dias marcados ou, sem ela, pela avaliação mais recente. O nome, "descanso", ou null quando não dá para saber. */
export function todaySession(snapshot: OrbeSnapshot, now = new Date(), plans: WorkoutPlan[] = []): { name: string } | 'descanso' | null {
  const built = groupPlans(plans).weeks.filter((days) => days.some(({ week }) => week!.day)).sort((a, b) => b[0].createdAt.localeCompare(a[0].createdAt))[0];
  if (built) {
    const names = built.filter(({ week }) => week!.day === dayIdOf(now)).map(({ title }) => title.replace(/^Treino \d+: /, ''));
    return names.length ? { name: names.join(' e ') } : 'descanso';
  }
  const assessment = latestAssessment(snapshot);
  if (!assessment) return null;
  const result = planWeek(assessment, []);
  if ('missing' in result) return null;
  const session = result.plan.days.find(({ day }) => day === dayIdOf(now))?.session;
  return session ? { name: session.name } : 'descanso';
}

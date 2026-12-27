/** Lembretes do aparelho: nada passa por servidor. */
import { latestAssessment } from './latest-assessment.ts';
import { DAYS, type OrbeSnapshot } from './orbe-state.ts';
import { builtWeek } from './today-session.ts';
import { planWeek } from './training-week.ts';
import type { WorkoutPlan } from './workout-plan.ts';

/** Vazio é desligado. Treino e diário guardam a hora escolhida. */
export type ReminderSettings = { meals: boolean; water: boolean; training: string; diary: string; sunday: boolean };
export const NO_REMINDERS: ReminderSettings = { meals: false, water: false, training: '', diary: '', sunday: false };
/** `weekday` como o Android conta: 1 é domingo. Sem ele, todos os dias. */
export type Reminder = { hour: number; minute: number; weekday?: number; title: string; body: string; url: string };
/** Só estas telas abrem pelo toque num aviso. */
export const REMINDER_URLS = ['/', '/semana', '/rotinas', '/diario', '/domingo'];
const WATER_TIMES = ['10:00', '13:00', '16:00', '19:00'];

const timeOf = (text: string) => {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text.trim());
  return match && { hour: Number(match[1]), minute: Number(match[2]) };
};
export function parseReminders(text: string | null): ReminderSettings {
  try {
    const raw = JSON.parse(text ?? 'null') as Partial<ReminderSettings> | null;
    const hour = (value: unknown) => (typeof value === 'string' && timeOf(value) ? value : '');
    return { meals: raw?.meals === true, water: raw?.water === true, training: hour(raw?.training), diary: hour(raw?.diary), sunday: raw?.sunday === true };
  } catch {
    return NO_REMINDERS;
  }
}

/** O texto aparece com a tela bloqueada: nada de dado de saúde nele. */
export function remindersFor(settings: ReminderSettings, snapshot: OrbeSnapshot | null, plans: WorkoutPlan[] = []): Reminder[] {
  if (!snapshot) return [];
  const list: Reminder[] = [];
  const weekdays = DAYS.map(({ id }, index) => ({ id, weekday: ((index + 1) % 7) + 1 }));
  if (settings.meals) {
    const found = new Map<string, { title: string; at: { hour: number; minute: number }; days: Set<number> }>();
    for (const { id, weekday } of weekdays) for (const meal of snapshot.mealsByDay[id] ?? []) {
      const at = timeOf(meal.time);
      if (!at || !meal.items.length) continue;
      const key = `${at.hour}:${at.minute}:${meal.title}`;
      const entry = found.get(key) ?? { title: meal.title, at, days: new Set<number>() };
      entry.days.add(weekday);
      found.set(key, entry);
    }
    for (const { title, at, days } of found.values()) {
      const base = { ...at, title: title || 'Hora de comer', body: 'Está na hora. Toque para ver e marcar.', url: '/' };
      if (days.size === 7) list.push(base);
      else for (const weekday of days) list.push({ ...base, weekday });
    }
  }
  if (settings.water) for (const time of WATER_TIMES) list.push({ ...timeOf(time)!, title: 'Hora da água', body: 'Um copo agora já ajuda.', url: '/' });
  const training = timeOf(settings.training);
  if (training) for (const weekday of trainingDays(snapshot, plans)) list.push({ ...training, weekday, title: 'Hoje tem treino', body: 'Toque para ver o treino do dia.', url: builtWeek(plans) ? '/rotinas' : '/semana' });
  const diary = timeOf(settings.diary);
  if (diary) list.push({ ...diary, title: 'Como foi o dia?', body: 'São três toques no diário.', url: '/diario' });
  if (settings.sunday) list.push({ hour: 18, minute: 0, weekday: 1, title: 'Vamos olhar a sua semana?', body: 'O resumo leva um minuto.', url: '/domingo' });
  return list;
}
const weekdayOf = (day: string) => ((DAYS.findIndex(({ id }) => id === day) + 1) % 7) + 1;
/** Dias de treino: os da semana montada, como em Hoje, ou os sugeridos pela avaliação mais recente. Vazio quando não dá para saber. */
export function trainingDays(snapshot: OrbeSnapshot, plans: WorkoutPlan[] = []): number[] {
  const built = builtWeek(plans);
  if (built) return [...new Set(built.map(({ week }) => weekdayOf(week!.day!)))].sort((a, b) => a - b);
  const assessment = latestAssessment(snapshot);
  const result = assessment && planWeek(assessment, []);
  if (!result || 'missing' in result) return [];
  return result.plan.days.flatMap(({ day, session }) => (session ? [weekdayOf(day)] : []));
}

/** Aviso com o minuto da semana, no horário do aparelho: domingo 0:00 é zero. É o que o navegador guarda. */
export type Slot = { at: number; title: string; body: string; url: string };
export const slotsOf = (list: Reminder[]): Slot[] => list.flatMap(({ hour, minute, weekday, title, body, url }) =>
  (weekday ? [weekday] : [1, 2, 3, 4, 5, 6, 7]).map((day) => ({ at: (day - 1) * 1440 + hour * 60 + minute, title, body, url }))).sort((a, b) => a.at - b.at);

/** Diário rápido: três toques por dia, para comparar com o sono da noite seguinte. */
import type { Diary } from './diary.ts';
import { sleepScore, type HealthDay } from './health.ts';
import { localDateKey } from './orbe-state.ts';

export const NOTE_FIELDS = [
  { id: 'coffee', label: 'Café ou energético', options: [{ value: 'no', label: 'Não tomei' }, { value: 'early', label: 'Só até as 14 h' }, { value: 'late', label: 'Depois das 14 h' }] },
  { id: 'alcohol', label: 'Álcool', options: [{ value: 'no', label: 'Não bebi' }, { value: 'yes', label: 'Bebi' }] },
  { id: 'stress', label: 'Estresse', options: [{ value: 'low', label: 'Baixo' }, { value: 'mid', label: 'Médio' }, { value: 'high', label: 'Alto' }] },
] as const;
export type NoteField = (typeof NOTE_FIELDS)[number]['id'];
/** `mode: 'blank'`: dia em branco, em que a pessoa soma cada refeição em vez de marcar a dieta. */
export type DayNote = Partial<Record<NoteField, string>> & { mode?: 'blank' };
/** Um campo por vez: dois aparelhos não apagam a resposta um do outro. `null` apaga. */
export type NoteEdit = { kind: 'note'; date: string; field: NoteField | 'mode'; value: string | null };

/** Só o que o Norbi conhece: um valor estranho vira "não respondido". */
export function parseNote(raw: unknown): DayNote | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const note: DayNote = {};
  for (const { id, options } of NOTE_FIELDS) {
    const value = (raw as Record<string, unknown>)[id];
    if (options.some((option) => option.value === value)) note[id] = value as string;
  }
  if ((raw as Record<string, unknown>).mode === 'blank') note.mode = 'blank';
  return Object.keys(note).length ? note : undefined;
}
export function applyNote(note: DayNote | undefined, { field, value }: NoteEdit): DayNote | undefined {
  const next: DayNote = { ...note };
  if (value === null) delete next[field];
  else if (field === 'mode') next.mode = 'blank';
  else next[field] = value;
  return Object.keys(next).length ? next : undefined;
}

export const isBlankDay = (diary: Diary | undefined, date: string) => diary?.[date]?.note?.mode === 'blank';

const EFFECTS: { field: NoteField; when: string; label: string; other: string }[] = [
  { field: 'coffee', when: 'late', label: 'Café depois das 14 h', other: 'sem café à tarde' },
  { field: 'alcohol', when: 'yes', label: 'Álcool', other: 'sem álcool' },
  { field: 'stress', when: 'high', label: 'Estresse alto', other: 'com menos estresse' },
];
/** Menos noites do que isso de cada lado seria acaso. */
export const NIGHTS_NEEDED = 4;
export type HabitEffect = { field: NoteField; label: string; other: string; nights: [number, number]; scores: [number, number] | null };

const dayBefore = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return localDateKey(new Date(year, month - 1, day - 1));
};
/** O que foi anotado num dia conta para a noite que termina no dia seguinte. */
export function habitEffects(diary: Diary | undefined, days: HealthDay[], age: number | null): HabitEffect[] {
  return EFFECTS.map(({ field, when, label, other }) => {
    const groups: [number[], number[]] = [[], []];
    days.forEach(({ date }, index) => {
      const answer = diary?.[dayBefore(date)]?.note?.[field];
      const score = answer ? sleepScore(days, index, age) : null;
      if (score) groups[answer === when ? 0 : 1].push(score.value);
    });
    const mean = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
    return { field, label, other, nights: [groups[0].length, groups[1].length], scores: groups.every(({ length }) => length >= NIGHTS_NEEDED) ? [mean(groups[0]), mean(groups[1])] : null };
  });
}
export function effectText({ scores, nights, other }: HabitEffect): string {
  if (!scores) return `Noites anotadas: ${nights[0]} com e ${nights[1]} sem. Preciso de ${NIGHTS_NEEDED} de cada.`;
  const change = scores[0] - scores[1];
  // Diferença pequena é o vaivém normal da nota.
  return Math.abs(change) < 3 ? `Quase igual às noites ${other}` : `${Math.abs(change)} pontos a ${change > 0 ? 'mais' : 'menos'} que nas noites ${other}`;
}

/**
 * Semana de treinos sugerida pela avaliação. Regras fixas, apoiadas na base do Norbi:
 * cada músculo 2 vezes por semana quando os dias permitem, e volume conforme a experiência.
 */
import { goalsOf } from './goals.ts';
import { DAYS, type DayId, type Measurement } from './orbe-state.ts';
import type { ExerciseItem } from './training-catalog.ts';

const UPPER = ['chest', 'lats', 'upper_back', 'shoulders', 'biceps', 'triceps'];
const LOWER = ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abdominals'];
const FULL = ['quadriceps', 'hamstrings', 'chest', 'lats', 'upper_back', 'shoulders', 'abdominals'];
const PUSH = ['chest', 'shoulders', 'triceps'];
const PULL = ['lats', 'upper_back', 'biceps'];
type Session = { name: string; muscles: string[] };
const full = (letter: string): Session => ({ name: `Corpo inteiro ${letter}`, muscles: FULL });
const [upper, lower, push, pull, legs]: Session[] = [{ name: 'Parte de cima', muscles: UPPER }, { name: 'Pernas e abdômen', muscles: LOWER }, { name: 'Empurrar', muscles: PUSH }, { name: 'Puxar', muscles: PULL }, { name: 'Pernas', muscles: LOWER }];
const SPLITS: Record<number, Session[]> = {
  1: [full('A')], 2: [full('A'), full('B')], 3: [full('A'), full('B'), full('C')], 4: [upper, lower, upper, lower],
  5: [upper, lower, push, pull, legs], 6: [push, pull, legs, push, pull, legs],
};
/** Séries por músculo na semana: ponto de partida, para subir aos poucos. */
const WEEKLY_SETS: Record<string, number> = { iniciante: 6, intermediário: 10, avançado: 14 };
/** Já trabalham junto nos exercícios grandes: recebem cerca de metade das séries diretas, para o treino não ficar longo demais. */
const HELPED = new Set(['upper_back', 'biceps', 'triceps', 'glutes', 'calves', 'abdominals']);
/** Dias espaçados quando a pessoa disse só quantos. */
const SPREAD: Record<number, DayId[]> = { 1: ['qua'], 2: ['seg', 'qui'], 3: ['seg', 'qua', 'sex'], 4: ['seg', 'ter', 'qui', 'sex'], 5: ['seg', 'ter', 'qua', 'sex', 'sab'], 6: ['seg', 'ter', 'qua', 'qui', 'sex', 'sab'] };
const COUNTS: Record<string, number> = { '1 a 2 dias por semana': 2, '3 a 4 dias por semana': 3, '5 a 6 dias por semana': 5, 'todos os dias': 6 };

export type WeekPlan = {
  days: { day: DayId; name: string; session: { name: string; muscles: { id: string; sets: number; exercise: string | null }[] } | null }[];
  weeklySets: number; level: string | null; guessedDays: boolean; notes: string[];
};
export const parseDays = (value: string | undefined): DayId[] => DAYS.map(({ id }) => id).filter((id) => (value ?? '').split(',').includes(id));

/** `null` explica o que falta em vez de supor. */
export function planWeek({ focus }: Measurement, exercises: ExerciseItem[] = []): { plan: WeekPlan } | { missing: string } {
  const chosen = parseDays(focus?.trainingDays);
  if (!chosen.length && focus?.trainingFrequency === 'não treino atualmente') return { missing: 'A avaliação diz que você não treina hoje. Quando for começar, marque os dias em uma nova avaliação.' };
  const count = chosen.length || COUNTS[focus?.trainingFrequency ?? ''];
  if (count === 1) return { missing: 'Você marcou um dia de treino. A semana do Norbi começa com dois dias, para cada músculo ser treinado duas vezes. Marque mais um dia em uma nova avaliação.' };
  if (!count) return { missing: 'A avaliação mais recente não diz em quais dias você treina. Informe em uma nova avaliação para montar a semana.' };
  if (focus?.trainingType === 'cardio' || focus?.trainingType === 'esporte') return { missing: `A avaliação diz que seu treino é ${focus.trainingType}. Por enquanto o app só monta semanas de musculação.` };
  const days = (chosen.length ? chosen : SPREAD[count]).slice(0, 6);
  const sessions = SPLITS[days.length];
  const level = WEEKLY_SETS[focus?.trainingLevel ?? ''] ? focus!.trainingLevel! : null;
  const weeklySets = WEEKLY_SETS[level ?? 'iniciante'];
  const times = new Map<string, number>();
  for (const { muscles } of sessions) for (const muscle of muscles) times.set(muscle, (times.get(muscle) ?? 0) + 1);
  // O exercício é o que a pessoa mais faz para aquele músculo; sem histórico, fica em branco.
  const usual = new Map<string, ExerciseItem>();
  for (const item of exercises) if (item.muscle && item.done && item.done.sessions > (usual.get(item.muscle)?.done?.sessions ?? 0)) usual.set(item.muscle, item);

  const goals = goalsOf(focus);
  const notes = [
    ...(chosen.length > 6 ? ['Deixei um dia de descanso: sete treinos por semana não trazem vantagem comprovada.'] : []),
    ...(level ? [] : ['Você não informou a experiência. Usei o volume de iniciante, o mais cauteloso.']),
    ...(goals[0] === 'emagrecimento' ? ['Em déficit de calorias, o treino serve para manter músculo: preserve as cargas e não aumente o volume agora.'] : []),
    ...(focus?.trainingType === 'treino misto' ? ['O cardio fica por sua conta: deixe para depois da musculação ou para os dias livres.'] : []),
  ];
  return { plan: {
    level, weeklySets, notes, guessedDays: !chosen.length,
    days: DAYS.map(({ id, name }) => {
      const session = sessions[days.indexOf(id)];
      return { day: id, name, session: session ? { name: session.name, muscles: session.muscles.map((muscle) => ({ id: muscle, sets: Math.max(2, Math.round((weeklySets * (HELPED.has(muscle) ? 0.5 : 1)) / times.get(muscle)!)), exercise: usual.get(muscle)?.title ?? null })) } : null };
    }),
  } };
}

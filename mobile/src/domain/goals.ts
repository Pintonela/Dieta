/** Objetivos da avaliação, em ordem de importância. O primeiro define a faixa de calorias; os outros só a ajustam. */
type GoalOption = { value: string; label: string; factor: number; range: [number, number]; topic: Topic };
export type Topic = 'proteina' | 'emagrecimento' | 'recomposicao' | 'manutencao' | 'treino' | 'forca' | 'endurance' | 'mobilidade' | 'potencia' | 'alimentacao';

/** Fração do gasto diário e a faixa que o validador do site aceita para cada objetivo. */
export const GOALS: GoalOption[] = [
  { value: 'emagrecimento', label: 'Emagrecimento', factor: 0.85, range: [0.8, 0.9], topic: 'emagrecimento' },
  { value: 'hipertrofia', label: 'Hipertrofia', factor: 1.04, range: [1, 1.08], topic: 'proteina' },
  { value: 'ganho de massa muscular', label: 'Ganho de massa muscular', factor: 1.06, range: [1, 1.08], topic: 'proteina' },
  { value: 'recomposição corporal', label: 'Recomposição corporal', factor: 0.95, range: [0.9, 1], topic: 'recomposicao' },
  { value: 'manutenção', label: 'Manutenção', factor: 1, range: [0.95, 1.05], topic: 'manutencao' },
];
export const MAX_GOALS = 3;
const WEIGHTS = [0.6, 0.3, 0.1];

export type RankedFocus = { primary?: string; secondary?: string; tertiary?: string };

/** Sem repetir e sem os que o app não conhece. */
export function goalsOf(focus: RankedFocus | undefined): string[] {
  return [...new Set([focus?.primary, focus?.secondary, focus?.tertiary])].filter((value): value is string => GOALS.some((goal) => goal.value === value));
}

/** Média com peso maior para o primeiro, sem sair da faixa dele. */
export function energyFactor(goals: string[]) {
  const chosen = goals.slice(0, MAX_GOALS).flatMap((value) => GOALS.find((goal) => goal.value === value) ?? []);
  if (!chosen.length) return null;
  const total = chosen.reduce((sum, _, index) => sum + WEIGHTS[index], 0);
  const mean = chosen.reduce((sum, { factor }, index) => sum + factor * WEIGHTS[index], 0) / total;
  const [min, max] = chosen[0].range;
  // Folga de 1%: porções arredondadas não podem cair fora da faixa.
  return Math.min(max - 0.01, Math.max(min + 0.01, mean));
}

/** Faixa do objetivo principal, com a mesma folga de 1%. */
export function goalRange(goals: string[]): [number, number] | null {
  const range = GOALS.find((goal) => goal.value === goals[0])?.range;
  return range ? [range[0] + 0.01, range[1] - 0.01] : null;
}

export const goalLabels = (goals: string[]) => goals.map((value, index) => `${index + 1}. ${GOALS.find((goal) => goal.value === value)?.label ?? value}`).join('  ');

/** Temas de estudo da dieta: qualidade da comida e objetivos, do mais importante ao menos. Proteína vale para todos. */
export const topicsOf = (goals: string[]): Topic[] => [...new Set(['alimentacao' as const, ...goals.flatMap((value) => GOALS.find((goal) => goal.value === value)?.topic ?? []), 'proteina' as const])];

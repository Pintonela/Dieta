/** Peso, cintura, comida e massa magra juntos: a balança sozinha engana, porque a água sobe e desce. */
import { intakeOn } from './diary.ts';
import { localDateKey, type OrbeSnapshot } from './orbe-state.ts';
import { weeklyChange, weightsOf } from './weight.ts';

export type Recomposition = {
  /** Peso médio dos últimos 7 dias, com pelo menos 3 pesagens. */ weight: number | null;
  /** Quilos por semana nas últimas quatro, e o mesmo em % do peso. */ weekly: number | null; percent: number | null;
  /** Média por dia concluído nos últimos 7 dias, com pelo menos 3. */ intake: number | null;
  /** Diferença entre as duas avaliações mais recentes com a medida. */ waist: { value: number; change: number | null; since: string | null } | null;
  /** Cintura dividida pela altura. */ ratio: number | null;
  /** Massa magra dividida pela altura ao quadrado. */ lean: { value: number; change: number | null; since: string | null } | null;
  text: string;
};
/** Quantos dias para trás a avaliação anterior ainda conta para a frase. */
const FRESH = 60;
const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
const dateBack = (now: Date, days: number) => localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));

export function recompositionOf(snapshot: OrbeSnapshot, now = new Date()): Recomposition | null {
  const start = dateBack(now, 6);
  const weights = weightsOf(snapshot, now).filter(({ date }) => date >= start).map(({ value }) => value);
  const weight = weights.length >= 3 ? mean(weights) : null;
  const weekly = weeklyChange(snapshot, now);
  const base = weight ?? weightsOf(snapshot, now).at(-1)?.value ?? null;
  const percent = weekly !== null && base ? (weekly / base) * 100 : null;
  const eaten = Array.from({ length: 7 }, (_, back) => intakeOn(snapshot, dateBack(now, back), now)).flatMap((day) => (day?.full ? day.kcal : []));
  const real = snapshot.measurements.filter(({ id }) => id !== 'm-init');
  const height = real.find(({ body }) => body?.height)?.body?.height ?? null;
  const pair = (valueOf: (entry: (typeof real)[number]) => number | null | undefined) => {
    const known = real.flatMap((entry) => { const value = valueOf(entry); return value ? [{ value, date: entry.date }] : []; });
    return known.length ? { value: known[0].value, change: known[1] ? known[0].value - known[1].value : null, since: known[1]?.date ?? null } : null;
  };
  const waist = pair((entry) => entry.waist);
  const lean = height ? pair((entry) => (entry.leanMass ? entry.leanMass / (height / 100) ** 2 : null)) : null;
  const ratio = waist && height ? waist.value / height : null;
  if (weight === null && weekly === null && !waist && !lean) return null;
  // Avaliação antiga não explica o ritmo de agora.
  const recent = (entry: typeof waist) => (entry?.since && entry.since >= dateBack(now, FRESH) ? entry.change : null);
  const [belly, muscle] = [recent(waist), recent(lean)];
  const smaller = belly !== null && belly <= -0.5;
  const bigger = belly !== null && belly >= 1;
  const kept = muscle !== null && muscle >= -0.1;
  const lost = muscle !== null && muscle <= -0.3;
  const text = percent === null ? 'Com 4 pesagens ao longo de 10 dias ou mais, eu mostro o ritmo da mudança.'
    : percent < -1 ? `O peso está caindo rápido${lost ? ', e a massa magra também diminuiu' : ''}. Acima de 1% por semana, fica mais difícil manter o músculo.`
    : lost && percent < 0.1 ? 'A massa magra diminuiu desde a última avaliação. Cuide da proteína e do treino de força, e meça de novo: a medida também erra.'
    : bigger ? `O peso está ${percent <= -0.1 ? 'caindo' : percent < 0.1 ? 'parado' : 'subindo'}, mas a cintura aumentou. Meça de novo no mesmo ponto antes de tirar conclusões.`
    : Math.abs(percent) < 0.1 ? smaller ? 'O peso está parado, mas a cintura diminuiu. É um bom sinal de troca de gordura por músculo.' : 'O peso está estável.'
    : percent < 0 ? kept ? 'O peso está caindo e a massa magra se manteve. É o que se espera de uma boa perda de gordura.' : 'O peso está caindo devagar.'
    : percent > 0.5 ? 'O peso está subindo rápido. Parte disso costuma ser gordura ou água.' : smaller ? 'O peso está subindo e a cintura diminuiu.' : 'O peso está subindo devagar.';
  return { weight, weekly, percent, intake: eaten.length >= 3 ? Math.round(mean(eaten)) : null, waist, ratio, lean, text };
}

/** Estimativa de chegada à meta de gordura. Mesmas contas do site, sem os valores fictícios dele. */
import { hasUnknownFood } from './free-meal.ts';
import { formatDate, DAYS, localDateKey, plannedForDay, type Measurement, type OrbeSnapshot } from './orbe-state.ts';
import type { Point } from './progress.ts';
import { underweight } from './safety.ts';

export type ProjectionEdit = { kind: 'projection'; values: { getDaily?: number; targetBf?: number } };

/** Opções do site. */
export const TARGETS = [10, 10.5, 11, 11.5, 12];
const DEFAULT_TARGET = 11;
/** O site grava este gasto quando ninguém informou nenhum: não conta como escolha da pessoa. */
export const SITE_DEFAULT_GET = 2700;
/**
 * O gasto que a pessoa salvou na meta, medido pelo peso e pela comida, vale mais que a fórmula. Longe demais dela, é erro de digitação.
 * Abaixo do peso, vale o maior dos dois: um gasto baixo ali costuma ser o corpo economizando por falta de comida.
 */
export function withRealSpend<T extends Pick<Measurement, 'weight' | 'body'> & { get?: number | null }>({ plan }: Pick<OrbeSnapshot, 'plan'>, assessment: T): T {
  const saved = plan?.projection?.getDaily;
  const { get } = assessment;
  if (!saved || saved === SITE_DEFAULT_GET || !get || saved / get < 0.6 || saved / get > 1.5) return assessment;
  return { ...assessment, get: underweight(assessment.weight, assessment.body) ? Math.max(saved, get) : saved };
}
const KCAL_PER_KG = 7700;
/** Ritmo máximo usual para preservar massa magra: 1% do peso por semana. */
const MAX_WEEKLY_LOSS = 0.01;

export type SpendSource = 'assessment' | 'typed' | 'missing';
export type Projection = {
  basis: Measurement & { weight: number; bodyFat: number };
  targetBf: number;
  /** null: ninguém informou e a avaliação mais recente não calculou. */
  spend: number | null; spendSource: SpendSource;
  /** Média diária da dieta planejada; null se a semana não está completa ou tem refeição livre. */
  planned: number | null;
  /** Positivo é déficit. */
  dailyDeficit: number | null;
  weeklyLoss: number;
  fatMass: number; leanMass: number; targetWeight: number; fatToLose: number;
  /** null: sem déficit, não há previsão. */
  weeks: number | null;
  date: Date | null;
  /** Da primeira avaliação com gordura até a meta; null com uma só. */
  progress: number | null;
  curve: Point[];
};

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);

/** Gasto digitado vale mais que o da avaliação. Sem os dois, fica ausente. */
export function spendOf({ plan, measurements }: OrbeSnapshot): { value: number | null; source: SpendSource } {
  const typed = plan?.projection.getDaily;
  if (typed && typed !== SITE_DEFAULT_GET) return { value: typed, source: 'typed' };
  const measured = measurements[0]?.get;
  return measured ? { value: measured, source: 'assessment' } : { value: null, source: 'missing' };
}

/** Média diária da dieta planejada; null se a semana não está completa ou tem refeição livre. */
export function plannedMean(snapshot: OrbeSnapshot) {
  const days = DAYS.filter(({ id }) => snapshot.mealsByDay[id]?.length && !hasUnknownFood(snapshot.mealsByDay[id]));
  return days.length === DAYS.length ? days.reduce((total, { id }) => total + plannedForDay(snapshot, id).kcal, 0) / DAYS.length : null;
}

const whole = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, '.');

/** Dieta baixa demais ou perda rápida demais, só com dados da avaliação mais recente. null: nada a avisar ou falta dado. */
export function lowDietWarning(snapshot: OrbeSnapshot): string | null {
  const planned = plannedMean(snapshot);
  if (planned === null) return null;
  const { tmb, weight } = snapshot.measurements[0] ?? {};
  const ending = 'Reveja as calorias e converse com um nutricionista ou médico antes de seguir.';
  if (tmb && planned < tmb) return `Sua dieta tem em média ${whole(planned)} kcal por dia, abaixo do seu metabolismo basal estimado de ${whole(tmb)} kcal. ${ending}`;
  const { value: spend } = spendOf(snapshot);
  if (spend === null || !weight) return null;
  const share = ((spend - planned) * 7) / KCAL_PER_KG / weight;
  return share > MAX_WEEKLY_LOSS ? `A perda prevista passa de 1% do seu peso por semana, um ritmo que aumenta o risco de perder músculo. ${ending}` : null;
}

/** As metas do site vão de 10 a 12% de gordura, uma faixa baixa demais para mulheres. Sem uma meta segura, não há previsão. */
export const unsafeTarget = ({ measurements: [latest] }: OrbeSnapshot) => latest?.body?.sex === 'female';

export function project(snapshot: OrbeSnapshot, now = new Date()): Projection | null {
  const complete = snapshot.measurements.filter((entry): entry is Projection['basis'] => entry.weight !== null && entry.bodyFat !== null);
  // Só a avaliação mais recente vale: sem peso ou gordura nela, não se completa com uma antiga.
  const [basis] = complete;
  if (!basis || basis !== snapshot.measurements[0] || unsafeTarget(snapshot)) return null;
  const targetBf = Math.min(12, Math.max(10, snapshot.plan?.projection.targetBf ?? DEFAULT_TARGET));
  const { value: spend, source: spendSource } = spendOf(snapshot);
  const planned = plannedMean(snapshot);
  const dailyDeficit = planned === null || spend === null ? null : spend - planned;
  const weeklyLoss = dailyDeficit !== null && dailyDeficit > 0 ? (dailyDeficit * 7) / KCAL_PER_KG : 0;
  const fatMass = basis.weight * (basis.bodyFat / 100);
  const leanMass = basis.weight - fatMass;
  const targetWeight = leanMass / (1 - targetBf / 100);
  const fatToLose = Math.max(0, basis.weight - targetWeight);
  const weeks = fatToLose <= 0 ? 0 : weeklyLoss > 0 ? Math.ceil(fatToLose / weeklyLoss) : null;
  const first = complete[complete.length - 1];
  const progress = complete.length < 2 || first.bodyFat <= targetBf ? null
    : Math.min(1, Math.max(0, (first.bodyFat - basis.bodyFat) / (first.bodyFat - targetBf)));
  const steps = Math.min(weeks ?? 0, 10);
  const curve = weeks ? Array.from({ length: steps + 1 }, (_, index) => {
    const week = Math.round((index / steps) * weeks);
    return { date: localDateKey(addDays(now, week * 7)), value: week === weeks ? targetWeight : Math.max(targetWeight, basis.weight - week * weeklyLoss) };
  }) : [];
  return { basis, targetBf, spend, spendSource, planned, dailyDeficit, weeklyLoss, fatMass, leanMass, targetWeight, fatToLose, weeks, date: weeks === null ? null : addDays(now, weeks * 7), progress, curve };
}

export function readSpend(typed: string) {
  const value = /^\d{4}$/.test(typed.trim()) ? Number(typed) : NaN;
  if (!(value >= 1200 && value <= 6000)) throw new Error('Informe o gasto diário entre 1200 e 6000 kcal, só com números.');
  if (value === SITE_DEFAULT_GET) throw new Error('2700 é o valor que o site usa quando ninguém informou nada. Se for mesmo o seu, digite 2701.');
  return value;
}

/** O que falta na avaliação mais recente para calcular a meta. */
export function missingBasis(snapshot: OrbeSnapshot) {
  const { measurements: [latest] } = snapshot;
  if (unsafeTarget(snapshot)) return 'As metas do app, de 10 a 12% de gordura, são baixas demais para mulheres e podem fazer mal à saúde. Por isso não há previsão aqui. Combine sua meta com um nutricionista ou médico.';
  if (!latest) return 'A previsão precisa de uma avaliação com peso e gordura.';
  const missing = [latest.weight === null ? 'peso' : '', latest.bodyFat === null ? 'gordura' : ''].filter(Boolean).join(' nem ');
  return `Sua avaliação mais recente, de ${formatDate(latest.date)}, não tem ${missing}. A meta não usa dados de avaliações antigas.`;
}

/** Por que não há previsão; null quando há. */
export function missingReason(goal: Projection) {
  if (goal.weeks !== null) return null;
  if (goal.spend === null) return 'Falta seu gasto diário: faça uma avaliação completa ou informe o valor.';
  if (goal.planned === null) return 'Algum dia da semana está sem dieta ou tem refeição livre, com calorias desconhecidas.';
  return 'A dieta planejada não fica abaixo do seu gasto diário.';
}

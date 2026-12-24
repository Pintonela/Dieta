/** Peso do dia, tendência sem o sobe e desce da água, e o gasto real que o peso e a comida mostram juntos. */
import { intakeOn } from './diary.ts';
import { localDateKey, type OrbeSnapshot } from './orbe-state.ts';
import type { Point } from './progress.ts';
import { readSpend } from './projection.ts';

const DAY_MS = 86_400_000;
const KCAL_PER_KG = 7700;
/** Quanto do peso de cada dia entra na tendência. */
const SMOOTHING = 0.1;
const at = (date: string) => Date.parse(`${date}T12:00:00Z`) / DAY_MS;
const keyOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** Pesos do dia a dia e das avaliações, do mais antigo para o mais novo. No mesmo dia, vale o anotado no peso do dia. */
export function weightsOf({ measurements, diary }: OrbeSnapshot, now = new Date()): Point[] {
  const byDate = new Map<string, number>();
  for (const { date, weight } of [...measurements].reverse()) if (weight !== null) byDate.set(date.slice(0, 10), weight);
  for (const [date, { weight }] of Object.entries(diary ?? {})) if (weight) byDate.set(date, weight);
  const today = localDateKey(now);
  return [...byDate].filter(([date]) => date <= today).sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }));
}

/** Média que dá mais valor aos dias recentes; dias sem peso são completados em linha reta entre os vizinhos. */
export function trendOf(points: Point[]): Point[] {
  let trend = points[0]?.value ?? 0;
  return points.map((point, index) => {
    const before = points[index - 1];
    if (before) {
      const gap = at(point.date) - at(before.date);
      for (let day = 1; day <= gap; day++) trend += SMOOTHING * (before.value + ((point.value - before.value) * day) / gap - trend);
    }
    return { date: point.date, value: trend };
  });
}

/** Reta que melhor passa pelos pesos: quilos por dia e o erro dela. */
function lineOf(points: Point[]) {
  const days = points.map(({ date }) => at(date));
  const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const [middle, average] = [mean(days), mean(points.map(({ value }) => value))];
  const spread = days.reduce((sum, day) => sum + (day - middle) ** 2, 0);
  const slope = points.reduce((sum, { value }, index) => sum + (days[index] - middle) * (value - average), 0) / spread;
  const left = points.reduce((sum, { value }, index) => sum + (value - average - slope * (days[index] - middle)) ** 2, 0);
  return { slope, error: Math.sqrt(left / Math.max(1, points.length - 2) / spread) };
}

/** Janela e mínimos da conta. Com menos que isso, a água pesa mais do que a gordura e o número engana. */
export const SPEND_RULES = { window: 28, span: 14, weights: 8, fullShare: 4 / 7, margin: 500 };
const recentOf = (snapshot: OrbeSnapshot, now: Date) => {
  const start = keyOf(at(localDateKey(now)) - SPEND_RULES.window + 1);
  return weightsOf(snapshot, now).filter(({ date }) => date >= start);
};

/** Quilos por semana nas últimas quatro; null com poucos pesos para dizer. */
export function weeklyChange(snapshot: OrbeSnapshot, now = new Date()): number | null {
  const points = recentOf(snapshot, now);
  return points.length >= 4 && at(points[points.length - 1].date) - at(points[0].date) >= 10 ? lineOf(points).slope * 7 : null;
}

export type RealSpend =
  | { status: 'ready'; kcal: number; low: number; high: number; intake: number; weekly: number; from: string; to: string; fullDays: number; days: number }
  /** Falta registro: o que já há e o que a conta pede. */
  | { status: 'collecting'; weights: number; span: number; fullDays: number; neededDays: number }
  /** Os pesos ainda oscilam demais, ou o resultado não é possível para uma pessoa. */
  | { status: 'noisy' | 'odd' };

/** Gasto = o que você comeu menos a energia que o peso ganhou (ou mais a que ele perdeu). */
export function realSpend(snapshot: OrbeSnapshot, now = new Date()): RealSpend {
  const points = recentOf(snapshot, now);
  const span = points.length ? at(points[points.length - 1].date) - at(points[0].date) : 0;
  const from = points[0]?.date ?? localDateKey(now);
  const days = Math.max(1, span);
  // O que se come no dia da última pesagem ainda não apareceu nela.
  const eaten = Array.from({ length: span ? days : SPEND_RULES.span }, (_, index) => intakeOn(snapshot, keyOf(span ? at(from) + index : at(localDateKey(now)) - index), now))
    .filter((day) => day?.full).map((day) => day!.kcal);
  const neededDays = Math.floor(Math.max(SPEND_RULES.span, days) * SPEND_RULES.fullShare);
  if (points.length < SPEND_RULES.weights || span < SPEND_RULES.span || eaten.length < neededDays) return { status: 'collecting', weights: points.length, span, fullDays: eaten.length, neededDays };
  const { slope, error } = lineOf(points);
  const intake = eaten.reduce((sum, kcal) => sum + kcal, 0) / eaten.length;
  const margin = Math.max(100, 2 * error * KCAL_PER_KG);
  if (margin > SPEND_RULES.margin) return { status: 'noisy' };
  const round = (value: number) => Math.round(value / 10) * 10;
  const kcal = round(intake - slope * KCAL_PER_KG);
  if (kcal < 1200 || kcal > 6000) return { status: 'odd' };
  return { status: 'ready', kcal, low: round(kcal - margin), high: round(kcal + margin), intake: Math.round(intake), weekly: slope * 7, from, to: points[points.length - 1].date, fullDays: eaten.length, days };
}

/** O valor que o site usa por padrão não pode ser gravado como escolha: vai 1 kcal acima. */
export const spendToSave = (kcal: number) => readSpend(String(kcal === 2700 ? 2701 : kcal));

export function readWeight(typed: string) {
  const text = typed.trim().replace(',', '.');
  if (!/^\d{2,3}(\.\d{1,2})?$/.test(text) || Number(text) < 25 || Number(text) > 350) throw new Error('Escreva seu peso em kg, como 79,4.');
  return Number(text);
}
/** Mais de 5% de diferença do último peso, em até duas semanas, costuma ser erro de digitação. */
export function looksWrong(snapshot: OrbeSnapshot, kg: number, now = new Date()): Point | null {
  const today = localDateKey(now);
  const last = weightsOf(snapshot, now).filter(({ date }) => date < today).at(-1);
  return last && at(today) - at(last.date) <= 14 && Math.abs(kg - last.value) / last.value > 0.05 ? last : null;
}

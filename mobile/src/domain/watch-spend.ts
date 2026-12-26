/**
 * Gasto diário pelo relógio, corrigido. Relógio de pulso costuma errar mais de 30% nas calorias (revisão de 2022, JMIR, PubMed 35060915),
 * mas erra quase sempre para o mesmo lado na mesma pessoa. Por isso o peso e a comida dela corrigem o número.
 * Fica só no aparelho e nunca muda a meta: a meta vem do peso e da comida.
 */
import type { HealthDay } from './health.ts';

export type WatchSpend = { kcal: number; low: number; high: number; raw: number; days: number; basis: 'weight' | 'formula' };
type Known = { /** Metabolismo basal da avaliação. */ tmb: number | null; /** Gasto pela fórmula. */ formula: number | null; /** Gasto real, pelo peso e pela comida. */ real: { kcal: number; low: number; high: number } | null };

const WINDOW = 28;
const LEAST = 7;
/** Quanto o relógio puxa a fórmula enquanto não há peso e comida suficientes. */
const TRUST = 0.3;
/** Diferença maior que isso entre o relógio e o resto é falta de uso ou falha, e não gasto. */
const RANGE = [0.6, 1.6] as const;
const MARGIN = 0.2;
const round = (value: number) => Math.round(value / 10) * 10;

/** Menos movimento que isto no dia inteiro é relógio na gaveta. Mais que o triplo do corpo parado, falha. */
const STILL = 50;
const MOST = 3;

/** O dia inteiro: o corpo parado da avaliação mais o movimento. Só sem um deles vale o total do aparelho, porque o Android completa as horas sem relógio com um corpo médio. */
function totalOf({ totalKcal, activeKcal }: HealthDay, tmb: number | null) {
  const total = tmb !== null && activeKcal !== null ? tmb + activeKcal : totalKcal ?? null;
  if (tmb !== null && activeKcal !== null && activeKcal < STILL) return null;
  // Dia quase sem registro é relógio na gaveta, e não gasto baixo.
  return total !== null && total >= Math.max(800, (tmb ?? 0) * 0.9) && total <= (tmb === null ? 8000 : tmb * MOST) ? total : null;
}

/** `null` sem uma base para corrigir: o número puro do relógio erra demais para ser mostrado como gasto. */
export function watchSpend(days: HealthDay[], { tmb, formula, real }: Known): WatchSpend | null {
  // Hoje ainda não acabou.
  const totals = days.slice(-WINDOW - 1, -1).flatMap((day) => totalOf(day, tmb) ?? []);
  if (totals.length < LEAST) return null;
  const raw = totals.reduce((sum, kcal) => sum + kcal, 0) / totals.length;
  if (real) return { ...real, raw: round(raw), days: totals.length, basis: 'weight' };
  if (formula === null || raw / formula < RANGE[0] || raw / formula > RANGE[1]) return null;
  const kcal = formula + TRUST * (raw - formula);
  return { kcal: round(kcal), low: round(kcal * (1 - MARGIN)), high: round(kcal * (1 + MARGIN)), raw: round(raw), days: totals.length, basis: 'formula' };
}

/** Um dia já terminado, com a mesma correção da média. */
export function daySpend(day: HealthDay, tmb: number | null, spend: WatchSpend | null): number | null {
  const total = totalOf(day, tmb);
  return total === null || !spend ? null : round(total * (spend.kcal / spend.raw));
}

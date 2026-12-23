import type { Measurement } from './orbe-state.ts';

export type Metric = 'weight' | 'bodyFat' | 'waist';
export type Point = { date: string; value: number };

/** Só avaliações em que a medida existe, da mais antiga para a mais nova. */
export function seriesOf(measurements: Measurement[], metric: Metric): Point[] {
  return measurements
    .flatMap(({ date, [metric]: value }) => (value === null ? [] : [{ date, value }]))
    .reverse();
}

/** Diferença entre a última avaliação e a anterior que tem a mesma medida. */
export function changeOf(measurements: Measurement[], metric: Metric) {
  const current = measurements[0]?.[metric] ?? null;
  const previous = measurements.slice(1).find((entry) => entry[metric] !== null);
  if (current === null || !previous) return null;
  return { difference: current - (previous[metric] as number), since: previous.date };
}

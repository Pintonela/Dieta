import type { Measurement, OrbeSnapshot } from './orbe-state.ts';

/** O que a avaliação guarda sobre a dieta. Texto vazio quer dizer "não informado", e não "nenhuma". */
export type Focus = { primary: string; mealCount: string; foodPreferences: string; foodRestrictions: string };
/** `focus` falta em dados lidos antes de o app guardar esse campo. */
export type AssessmentWithFocus = Measurement & { focus?: Focus };

/** Fica à parte das regras da dieta: a tela de abertura só precisa disto, e não da tabela de alimentos. */
export function latestAssessment(snapshot: OrbeSnapshot): AssessmentWithFocus | null {
  return snapshot.measurements.find(({ id }) => id !== 'm-init') ?? null;
}

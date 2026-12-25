/**
 * Onde o modelo de IA entra. Ele roda na nuvem, pelo Worker (`/api/nutri/ai`); nenhuma chave fica no app.
 * O modelo só propõe: o validador confere tudo e, se algo falhar, valem as regras.
 */
import { buildDietDraftPrompt, parseDietDraftResponse, type CoreSource } from './nutri-core.mjs';
import { shortOf } from './food-groups.ts';
import { finishDraft, mealsByRules, type NutriDraft, type Prepared } from './nutri-draft.ts';
import type { OrbeSnapshot } from './orbe-state.ts';

export type NutriModel = {
  complete: (prompt: string) => Promise<string>;
};

const MAX_BRAZIL_NUT = 10;
const nutGrams = (meals: { items: { key: string; grams: number }[] }[]) =>
  meals.flatMap(({ items }) => items).reduce((sum, { key, grams }) => sum + (key === 'castanhaPara' ? grams : 0), 0);

export async function draftWithModel(model: NutriModel, snapshot: OrbeSnapshot, prepared: Prepared, sources: { documents: CoreSource[]; studies: CoreSource[] } = { documents: [], studies: [] }): Promise<{ draft: NutriDraft; from: 'model' | 'rules'; problem: string | null }> {
  let proposed;
  let problem: string | null = null;
  try {
    proposed = parseDietDraftResponse(await model.complete(buildDietDraftPrompt(prepared.prompt, sources.documents, sources.studies)), prepared.check);
    // Mesmo limite do cardápio por regras: acima disso, o selênio da castanha-do-pará passa do seguro.
    if (proposed.ok && nutGrams(proposed.draft.meals) > MAX_BRAZIL_NUT) proposed = { ok: false as const, error: 'Castanha-do-pará acima do limite diário.' };
    let poor: string[] = [];
    if (proposed.ok) {
      const byRules = mealsByRules(prepared);
      if (byRules.ok) poor = shortOf(proposed.draft.meals.flatMap(({ items }) => items), byRules.draft.meals.flatMap(({ items }) => items));
      if (poor.length) proposed = { ok: false as const, error: 'Proposta incompleta.' };
    }
    if (poor.length) problem = `A proposta da IA veio com pouco de: ${poor.join(', ')}.`;
    else if (!proposed.ok) problem = 'A proposta da IA não passou na conferência de segurança.';
  } catch (cause) {
    proposed = null;
    problem = cause instanceof Error ? cause.message : 'A IA não respondeu.';
  }
  return proposed?.ok
    ? { draft: { ...finishDraft(snapshot, prepared, proposed), rationale: proposed.draft.rationale ?? '' }, from: 'model', problem }
    : { draft: finishDraft(snapshot, prepared, mealsByRules(prepared)), from: 'rules', problem };
}

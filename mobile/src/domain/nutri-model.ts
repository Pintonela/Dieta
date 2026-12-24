/**
 * Onde o modelo de IA entra. Ele roda na nuvem, pelo Worker (`/api/nutri/ai`); nenhuma chave fica no app.
 * O modelo só propõe: o validador confere tudo e, se algo falhar, valem as regras.
 */
import { buildDietDraftPrompt, parseDietDraftResponse, type CoreSource } from './nutri-core.mjs';
import { finishDraft, mealsByRules, type NutriDraft, type Prepared } from './nutri-draft.ts';
import type { OrbeSnapshot } from './orbe-state.ts';

export type NutriModel = {
  complete: (prompt: string) => Promise<string>;
};

export async function draftWithModel(model: NutriModel, snapshot: OrbeSnapshot, prepared: Prepared, sources: { documents: CoreSource[]; studies: CoreSource[] } = { documents: [], studies: [] }): Promise<{ draft: NutriDraft; from: 'model' | 'rules'; problem: string | null }> {
  let proposed;
  let problem: string | null = null;
  try {
    proposed = parseDietDraftResponse(await model.complete(buildDietDraftPrompt(prepared.prompt, sources.documents, sources.studies)), prepared.check);
    if (!proposed.ok) problem = 'A proposta da IA não passou na conferência de segurança.';
  } catch (cause) {
    proposed = null;
    problem = cause instanceof Error ? cause.message : 'A IA não respondeu.';
  }
  return proposed?.ok
    ? { draft: { ...finishDraft(snapshot, prepared, proposed), rationale: proposed.draft.rationale ?? '' }, from: 'model', problem }
    : { draft: finishDraft(snapshot, prepared, mealsByRules(prepared)), from: 'rules', problem };
}

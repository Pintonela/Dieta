export type CoreFood = { key: string; name: string; source: string; per100: { kcal: number; p: number; c: number; g: number } };
export type CoreMeals = { id: string; items: { key: string; grams: number }[] }[];
export type CoreContext = {
  assessment: Record<string, unknown>;
  focus: Record<string, string>;
  mealSlots: { id: string; title: string; time: string }[];
  catalog: CoreFood[];
};
export type CoreDraft = {
  status: 'draft'; title: string; rationale: string; meals: CoreMeals;
  targets: { kcal: number; protein: number; carbs: number; fat: number };
};
export type CoreResult = { ok: true; draft: CoreDraft } | { ok: false; error: string; needsInformation?: boolean };
export type CoreSource = { name: string; content: string };
export function rankRetrievedChunks<T extends CoreSource>(results: T[], query: string, limit?: number): (T & { score: number })[];
export function buildGroundedPrompt(question: string, sources: CoreSource[]): string;
export function buildDietDraftPrompt(context: CoreContext, documentSources?: CoreSource[], literatureSources?: CoreSource[]): string;
export function validateDietDraft(draft: unknown, context: CoreContext): CoreResult;
export function parseDietDraftResponse(raw: string, context: CoreContext): CoreResult;

import type { Change } from '../domain/marks.ts';

export type WriteResult =
  | { type: 'saved'; body: string; skipped: number }
  | { type: 'login' }
  | { type: 'failed'; status: number; error: string };

/**
 * Roda dentro da página do Worker, onde está a sessão do Access.
 * Lê o estado completo, muda só as marcações e quantidades pedidas e grava com a versão lida. Se outro aparelho gravou
 * no meio (409), refaz sobre a versão nova: nada do que veio de lá é substituído.
 * É texto porque o Hermes não devolve o código-fonte de funções.
 */
const WRITE_FUNCTION = `async function (changes, send) {
  const isDict = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const request = (options) => fetch('/api/state', { credentials: 'same-origin', redirect: 'manual', cache: 'no-store', ...options });
  const needsLogin = (response) => response.type === 'opaqueredirect' || response.status === 401;
  const fail = async (response) => {
    let error = '';
    try { error = String((await response.json()).error || ''); } catch (_) {}
    send({ type: 'failed', status: response.status, error });
  };
  try {
    const first = await request({});
    if (needsLogin(first)) return send({ type: 'login' });
    if (!first.ok) return fail(first);
    let current = await first.json();
    for (let attempt = 0; attempt < 4; attempt++) {
      const state = current.state;
      if (!isDict(state) || !isDict(state.mealsByDay)) return send({ type: 'failed', status: 0, error: 'empty' });
      if (!isDict(state.checks)) state.checks = {};
      if (!isDict(state.checkDates)) state.checkDates = {};
      let skipped = 0;
      let changed = false;
      for (const mark of changes) {
        const key = mark.day + ':' + mark.mealId + ':' + mark.index;
        const meals = Array.isArray(state.mealsByDay[mark.day]) ? state.mealsByDay[mark.day] : [];
        const meal = meals.find((entry) => isDict(entry) && entry.id === mark.mealId);
        const item = meal && Array.isArray(meal.items) ? meal.items[mark.index] : null;
        if (mark.kind === 'quantity') {
          // Mesma conta de updateFoodGrams em nutrition-engine.js.
          const before = isDict(item) ? Number(item.grams) : NaN;
          const same = (grams) => Math.abs(grams - before) < 1e-6;
          if (!isDict(item) || item.name !== mark.name || !(before > 0)) { skipped++; continue; }
          if (same(mark.grams)) continue;
          if (!mark.from.some(same)) { skipped++; continue; }
          const factor = mark.grams / before;
          for (const field of ['kcal', 'p', 'c', 'f', 'cl', 'g']) item[field] = (Number(item[field]) || 0) * factor;
          if (isDict(item.nutritionProfile)) {
            for (const field of Object.keys(item.nutritionProfile)) {
              if (Number.isFinite(item.nutritionProfile[field])) item.nutritionProfile[field] *= factor;
            }
          }
          item.grams = mark.grams;
          item.qty = mark.quantity;
          if (isDict(state.macroDietBaseByDay)) delete state.macroDietBaseByDay[mark.day];
          changed = true;
          continue;
        }
        const newer = typeof state.checkDates[key] === 'string' && state.checkDates[key] > mark.date;
        if (!isDict(item) || item.name !== mark.name || newer) { skipped++; continue; }
        if (Boolean(state.checks[key]) === mark.done && state.checkDates[key] === mark.date) continue;
        state.checks[key] = mark.done;
        state.checkDates[key] = mark.date;
        changed = true;
      }
      if (changed) {
        const response = await request({
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state, version: current.version }),
        });
        if (needsLogin(response)) return send({ type: 'login' });
        if (response.status === 409) { current = await response.json(); continue; }
        if (!response.ok) return fail(response);
      }
      const measurements = (Array.isArray(state.measurements) ? state.measurements : []).filter(isDict)
        .map(({ id, date, weight, bf, waist }) => ({ id, date, weight, bf, waist }));
      const { mealsByDay, checks, checkDates } = state;
      return send({ type: 'saved', skipped, body: JSON.stringify({ state: { mealsByDay, checks, checkDates, measurements } }) });
    }
    send({ type: 'failed', status: 409, error: 'busy' });
  } catch (_) {
    send({ type: 'failed', status: 0, error: 'network' });
  }
}`;

export function buildWriteScript(changes: Change[]) {
  return `(${WRITE_FUNCTION})(${JSON.stringify(changes)}, (result) => window.ReactNativeWebView.postMessage(JSON.stringify(result))); true;`;
}

export function describeFailure({ status }: { status: number }) {
  if (status === 403) return 'O servidor ainda não aceita gravações do celular. Suas alterações estão guardadas aqui.';
  if (status === 413) return 'Os dados passaram do limite da nuvem. Suas alterações estão guardadas aqui.';
  return 'Não foi possível enviar agora. Suas alterações estão guardadas aqui.';
}

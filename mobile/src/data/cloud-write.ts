import { FREE_ITEM } from '../domain/free-meal.ts';
import type { Change } from '../domain/marks.ts';
import { WATER_MAX } from '../domain/water.ts';

/** O servidor recusou: quase sempre falta o aceite do termo. */
export const REFUSED = 'O Norbi precisa conferir o seu aceite dos termos. Suas alterações estão guardadas aqui.';

export type WriteResult =
  | { type: 'saved'; body: string; skipped: number }
  | { type: 'login' }
  | { type: 'failed'; status: number; error: string };

/**
 * Roda dentro da página do Worker, onde está a sessão do Access.
 * Lê o estado completo, muda só o que foi pedido e grava com a versão lida. Se outro aparelho gravou
 * no meio (409), refaz sobre a versão nova: nada do que veio de lá é substituído.
 * É texto porque o Hermes não devolve o código-fonte de funções.
 */
const WRITE_FUNCTION = `async function (changes, send, account) {
  const isDict = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const request = (options) => fetch('/api/state', { credentials: 'same-origin', redirect: 'manual', cache: 'no-store', ...options });
  const needsLogin = (response) => response.type === 'opaqueredirect' || response.status === 401;
  const copy = (value) => (value === undefined || value === null ? null : JSON.parse(JSON.stringify(value)));
  const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  const dietKey = (meals) => JSON.stringify((Array.isArray(meals) ? meals : []).map((meal) => [meal.id, (meal.items || []).map((item) => [item.name, item.grams])]));
  const PER_DAY = { macroSettings: 'macroSettingsByDay', macroTargets: 'macroTargetsByDay', priorityFoods: 'priorityFoodsByDay', macroDietBase: 'macroDietBaseByDay' };
  const put = (state, field, day, value) => {
    if (value === null || value === undefined) delete state[field][day];
    else state[field][day] = copy(value);
  };
  const ofDay = (dict, day) => Object.fromEntries(Object.entries(dict).filter(([key]) => key.startsWith(day + ':')));
  const clearDay = (dict, day) => { for (const key of Object.keys(dict)) if (key.startsWith(day + ':')) delete dict[key]; };
  const FREE_ITEM = ${JSON.stringify(FREE_ITEM)};
  const isFree = (meal) => isDict(meal) && Array.isArray(meal.items) && meal.items.length === 1 && isDict(meal.items[0]) && meal.items[0].key === FREE_ITEM.key && meal.items[0].name === FREE_ITEM.name;
  const mealIn = (meals, id) => (Array.isArray(meals) ? meals : []).find((meal) => isDict(meal) && meal.id === id);
  /** Alimentos de antes de uma refeição que hoje está livre, se ainda estão guardados. */
  const originalOf = (undo, id) => {
    const old = mealIn(isDict(undo) ? undo.meals : null, id);
    return old && Array.isArray(old.items) && old.items.length && !isFree(old) ? old : null;
  };
  const listOf = (value) => (Array.isArray(value) ? value : []);
  // Troca o que é de uma refeição (marcações ou prioridades) pelo que estava guardado.
  const restore = (dict, saved, id, day) => {
    clearDay(dict, day + ':' + id);
    Object.assign(dict, copy(ofDay(isDict(saved) ? saved : {}, day + ':' + id)));
  };
  const restoreList = (list, saved, id) => [...list.filter((key) => !String(key).startsWith(id + ':')), ...listOf(saved).filter((key) => String(key).startsWith(id + ':'))];
  /** O dia como está, para poder voltar. Refeição livre entra com os alimentos de antes: sem isso, eles sumiriam da nuvem. */
  const backupOf = (state, day) => {
    const undo = state.macroDietUndoByDay[day];
    const previous = { meals: copy(listOf(state.mealsByDay[day])) };
    for (const [name, field] of Object.entries(PER_DAY)) previous[name] = copy(state[field][day]);
    previous.checks = copy(ofDay(state.checks, day));
    previous.checkDates = copy(ofDay(state.checkDates, day));
    let recovered = false;
    previous.meals = previous.meals.map((entry) => {
      const old = isFree(entry) ? originalOf(undo, entry.id) : null;
      if (!old) return entry;
      recovered = true;
      restore(previous.checks, undo.checks, entry.id, day);
      restore(previous.checkDates, undo.checkDates, entry.id, day);
      previous.priorityFoods = restoreList(listOf(previous.priorityFoods), undo.priorityFoods, entry.id);
      return copy(old);
    });
    if (recovered && dietKey(previous.meals) === dietKey(undo.meals)) previous.macroDietBase = copy(undo.macroDietBase);
    return { previous, recovered };
  };
  /** Refeição livre. A versão guardada no dia é sempre a de agora, com todas as refeições livres de volta ao que eram. */
  const changeFree = (state, change) => {
    const { day, mealId } = change;
    for (const field of [...Object.values(PER_DAY), 'macroDietUndoByDay']) if (!isDict(state[field])) state[field] = {};
    const meals = state.mealsByDay[day];
    const meal = mealIn(meals, mealId);
    const undo = state.macroDietUndoByDay[day];
    if (change.kind === 'freeMeal') {
      const kcal = change.kcal || null;
      if (isFree(meal)) {
        if ((meal.items[0].kcal || null) === kcal) return 'same';
        meal.items[0].kcal = kcal;
        return 'changed';
      }
      if (!meal || !Array.isArray(meal.items) || !meal.items.length || JSON.stringify(meal.items.map((item) => [item.name, item.grams])) !== change.before) return 'skipped';
      state.macroDietUndoByDay[day] = backupOf(state, day).previous;
      meal.items = [{ ...copy(FREE_ITEM), kcal }];
      clearDay(state.checks, day + ':' + mealId);
      clearDay(state.checkDates, day + ':' + mealId);
      if (state.priorityFoodsByDay[day]) state.priorityFoodsByDay[day] = restoreList(listOf(state.priorityFoodsByDay[day]), [], mealId);
      // A base do ajuste de macros traria os alimentos de volta.
      delete state.macroDietBaseByDay[day];
      return 'changed';
    }
    if (!isFree(meal)) return 'same';
    const old = originalOf(undo, mealId);
    if (!old) return 'skipped';
    meals[meals.indexOf(meal)] = copy(old);
    restore(state.checks, undo.checks, mealId, day);
    restore(state.checkDates, undo.checkDates, mealId, day);
    if (listOf(undo.priorityFoods).length) state.priorityFoodsByDay[day] = restoreList(listOf(state.priorityFoodsByDay[day]), undo.priorityFoods, mealId);
    // O dia voltou a ser o que era: não resta versão anterior. Senão, ela ainda serve às outras refeições.
    if (dietKey(meals) === dietKey(undo.meals)) {
      if (undo.macroDietBase) state.macroDietBaseByDay[day] = copy(undo.macroDietBase);
      delete state.macroDietUndoByDay[day];
    }
    return 'changed';
  };
  /** Tira um alimento. As marcações e prioridades dos seguintes descem uma posição. */
  const removeFood = (state, change) => {
    const { day, mealId, index } = change;
    const meal = mealIn(state.mealsByDay[day], mealId);
    const names = (list) => JSON.stringify(listOf(list).map((item) => (isDict(item) ? item.name : item)));
    if (!meal || !Array.isArray(meal.items)) return 'skipped';
    // Reenvio: já saiu.
    if (names(meal.items) === names(change.before.filter((_, at) => at !== index))) return 'same';
    if (names(meal.items) !== names(change.before) || meal.items.length < 2) return 'skipped';
    for (const field of [...Object.values(PER_DAY), 'macroDietUndoByDay']) if (!isDict(state[field])) state[field] = {};
    state.macroDietUndoByDay[day] = backupOf(state, day).previous;
    meal.items.splice(index, 1);
    const start = day + ':' + mealId + ':';
    for (const dict of [state.checks, state.checkDates]) {
      const old = ofDay(dict, day + ':' + mealId);
      clearDay(dict, day + ':' + mealId);
      for (const [key, value] of Object.entries(old)) {
        const at = Number(key.slice(start.length));
        if (at !== index) dict[start + (at > index ? at - 1 : at)] = value;
      }
    }
    if (state.priorityFoodsByDay[day]) state.priorityFoodsByDay[day] = listOf(state.priorityFoodsByDay[day]).flatMap((key) => {
      const text = String(key);
      if (!text.startsWith(mealId + ':')) return [key];
      const at = Number(text.slice(mealId.length + 1));
      return at === index ? [] : [mealId + ':' + (at > index ? at - 1 : at)];
    });
    // A base do ajuste de macros traria o alimento de volta.
    delete state.macroDietBaseByDay[day];
    return 'changed';
  };
  /** Dieta, metas, cópia e modelos, com os mesmos campos que o site grava. Devolve 'skipped', 'same' ou 'changed'. */
  const changeDiet = (state, change) => {
    const { day } = change;
    if (change.kind === 'template' || change.kind === 'templateDelete') {
      const templates = Array.isArray(state.savedDietTemplates) ? state.savedDietTemplates : [];
      const exists = templates.some((entry) => isDict(entry) && entry.id === change.id);
      if (exists === (change.kind === 'template')) return 'same';
      if (change.kind === 'templateDelete') {
        state.savedDietTemplates = templates.filter((entry) => !isDict(entry) || entry.id !== change.id);
        return 'changed';
      }
      const meals = state.mealsByDay[day];
      if (!Array.isArray(meals) || !meals.length || templates.length >= 50) return 'skipped';
      const settings = (field) => copy(isDict(state[field]) ? state[field][day] : null);
      state.savedDietTemplates = [...templates, { id: change.id, name: change.name, createdAt: change.createdAt, sourceDay: day, meals: copy(meals),
        macroSettings: settings('macroSettingsByDay'), macroTargets: settings('macroTargetsByDay'), priorityFoods: settings('priorityFoodsByDay') || [] }];
      if (new TextEncoder().encode(JSON.stringify(state)).length <= 1750000) return 'changed';
      state.savedDietTemplates = templates;
      return 'skipped';
    }
    for (const field of [...Object.values(PER_DAY), 'macroDietUndoByDay']) if (!isDict(state[field])) state[field] = {};
    const current = Array.isArray(state.mealsByDay[day]) ? state.mealsByDay[day] : [];
    const undo = state.macroDietUndoByDay[day];
    if (change.kind === 'revert') {
      if (!isDict(undo) || !undo.meals) return 'same';
      if (dietKey(current) !== change.before) return 'skipped';
      state.mealsByDay[day] = copy(undo.meals);
      put(state, 'macroSettingsByDay', day, undo.macroSettings);
      for (const name of ['macroTargets', 'priorityFoods', 'macroDietBase']) if (name in undo) put(state, PER_DAY[name], day, undo[name]);
      for (const name of ['checks', 'checkDates']) {
        if (!(name in undo)) continue;
        clearDay(state[name], day);
        Object.assign(state[name], copy(undo[name] || {}));
      }
      for (const name of ['planningDay', 'selectedDay']) if (name in undo) state[name] = undo[name];
      delete state.macroDietUndoByDay[day];
      return 'changed';
    }
    const { previous: full, recovered } = backupOf(state, day);
    const { checks, checkDates, ...previous } = full;
    if (change.kind === 'diet') {
      const done = dietKey(current) === dietKey(change.meals) && (!change.settings || same(state.macroSettingsByDay[day], change.settings)) && same(state.priorityFoodsByDay[day] || [], change.priorities);
      if (done) return 'same';
      if (dietKey(current) !== change.before) return 'skipped';
      state.mealsByDay[day] = change.meals;
      state.macroDietBaseByDay[day] = change.base;
      // Sem peso na avaliação não há meta por quilo: fica a que já existia.
      if (change.settings) state.macroSettingsByDay[day] = change.settings;
      if (change.priorities.length || state.priorityFoodsByDay[day]) state.priorityFoodsByDay[day] = change.priorities;
      state.macroDietUndoByDay[day] = recovered ? full : { meals: previous.meals, macroSettings: previous.macroSettings, macroDietBase: previous.macroDietBase };
      return 'changed';
    }
    if (change.kind === 'draft') {
      const freeKcal = (meals) => meals.filter(isFree).map((meal) => meal.items[0].kcal || null);
      if (dietKey(current) === dietKey(change.meals) && same(freeKcal(current), freeKcal(change.meals)) && same(state.macroSettingsByDay[day], change.settings)) return 'same';
      if (dietKey(current) !== change.before) return 'skipped';
      state.macroDietUndoByDay[day] = { ...full, planningDay: state.planningDay || null, selectedDay: state.selectedDay || null };
      state.mealsByDay[day] = copy(change.meals);
      state.macroSettingsByDay[day] = copy(change.settings);
      if (change.habits) state.eatingHabits = copy(change.habits);
      for (const field of ['macroTargetsByDay', 'priorityFoodsByDay', 'macroDietBaseByDay']) delete state[field][day];
      clearDay(state.checks, day);
      clearDay(state.checkDates, day);
      return 'changed';
    }
    const template = change.kind === 'templateApply' ? (Array.isArray(state.savedDietTemplates) ? state.savedDietTemplates : []).find((entry) => isDict(entry) && entry.id === change.id) : null;
    const source = template || (change.kind === 'copy' ? { meals: state.mealsByDay[change.from], macroSettings: state.macroSettingsByDay[change.from], macroTargets: state.macroTargetsByDay[change.from], priorityFoods: state.priorityFoodsByDay[change.from] } : null);
    if (!source || !Array.isArray(source.meals) || !source.meals.length) return 'skipped';
    // Já está igual: repetir trocaria a versão de antes por esta mesma.
    if (dietKey(current) === dietKey(source.meals) && same(state.macroSettingsByDay[day], source.macroSettings)) return 'same';
    // O dia mudou depois do pedido, ou este é um reenvio: aplicar de novo apagaria a versão de antes.
    if (typeof change.before === 'string' && dietKey(current) !== change.before) return 'skipped';
    state.macroDietUndoByDay[day] = template
      ? { ...full, planningDay: state.planningDay || null, selectedDay: state.selectedDay || null }
      : recovered ? full : previous;
    state.mealsByDay[day] = copy(source.meals);
    put(state, 'macroSettingsByDay', day, source.macroSettings);
    put(state, 'macroTargetsByDay', day, source.macroTargets);
    put(state, 'priorityFoodsByDay', day, template ? source.priorityFoods || [] : source.priorityFoods);
    delete state.macroDietBaseByDay[day];
    clearDay(state.checks, day);
    clearDay(state.checkDates, day);
    return 'changed';
  };
  const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  const dayOf = (date) => (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) ? WEEK[new Date(date + 'T12:00:00').getDay()] : null);
  const pad = (value) => String(value).padStart(2, '0');
  const today = () => { const now = new Date(); return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()); };
  const entryOf = (state, date) => {
    if (!isDict(state.diary)) state.diary = {};
    if (!isDict(state.diary[date])) state.diary[date] = {};
    return state.diary[date];
  };
  /** Guarda por data o que foi comido do plano: a marca da semana que vem ocupa o lugar da de hoje. A função recebida diz quais datas refazer. */
  const keepTotals = (state, fresh) => {
    for (const day of WEEK) {
      const dates = new Set(Object.values(ofDay(state.checkDates, day)).filter((date) => typeof date === 'string' && dayOf(date) === day));
      for (const date of dates) {
        const total = { kcal: 0, p: 0, c: 0, g: 0, n: 0, of: 0 };
        for (const meal of listOf(state.mealsByDay[day])) {
          if (!isDict(meal)) continue;
          listOf(meal.items).forEach((item, index) => {
            const key = day + ':' + meal.id + ':' + index;
            total.of++;
            if (state.checkDates[key] !== date) return;
            total.n++;
            if (!state.checks[key] || !isDict(item)) return;
            if (item.key === FREE_ITEM.key && !(Number(item.kcal) > 0)) total.open = true;
            for (const field of ['kcal', 'p', 'c', 'g']) total[field] += Number(item[field]) || 0;
          });
        }
        if (!total.n) continue;
        for (const field of ['kcal', 'p', 'c', 'g']) total[field] = Math.round(total[field] * 10) / 10;
        const saved = isDict(state.diary) && isDict(state.diary[date]) && isDict(state.diary[date].total) ? state.diary[date].total : null;
        // Um dia que já passou só é refeito se ganhou registros: a dieta de agora pode não ser a daquele dia.
        if (!saved || fresh(date) || total.n > saved.n) entryOf(state, date).total = total;
      }
    }
  };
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
      // Outra conta entrou neste aparelho: estas mudanças não são dela.
      if (account && current.account && current.account !== account) return send({ type: 'login' });
      if (current.state === null && current.version === 0) current.state = { mealsByDay: {}, checks: {}, checkDates: {}, measurements: [], photos: [], exams: [] };
      const state = current.state;
      if (!isDict(state) || !isDict(state.mealsByDay)) return send({ type: 'failed', status: 0, error: 'empty' });
      if (!isDict(state.checks)) state.checks = {};
      if (!isDict(state.checkDates)) state.checkDates = {};
      keepTotals(state, () => false);
      let skipped = 0;
      const cleared = [];
      let changed = false;
      for (const mark of changes) {
        if (mark.kind === 'assessment') {
          if (!Array.isArray(state.measurements)) state.measurements = [];
          if (state.measurements.some((entry) => isDict(entry) && entry.id === mark.record.id)) continue;
          state.measurements.push(mark.record);
          changed = true;
          continue;
        }
        if (mark.kind === 'assessmentDelete') {
          const list = Array.isArray(state.measurements) ? state.measurements : [];
          const kept = list.filter((entry) => !isDict(entry) || String(entry.id ?? entry.date) !== mark.id);
          if (kept.length !== list.length) { state.measurements = kept; changed = true; }
          continue;
        }
        if (mark.kind === 'water') {
          for (const field of ['water', 'waterDates']) if (!isDict(state[field])) state[field] = {};
          if (typeof state.waterDates[mark.day] === 'string' && state.waterDates[mark.day] > mark.date) { skipped++; continue; }
          if (state.water[mark.day] === mark.ml && state.waterDates[mark.day] === mark.date) continue;
          state.water[mark.day] = mark.ml;
          state.waterDates[mark.day] = mark.date;
          changed = true;
          continue;
        }
        if (mark.kind === 'drink') {
          for (const field of ['water', 'waterDates']) if (!isDict(state[field])) state[field] = {};
          const last = state.waterDates[mark.day];
          if (typeof last === 'string' && last > mark.date) { skipped++; continue; }
          const entry = entryOf(state, mark.date);
          const known = listOf(entry.drinks);
          // A resposta anterior pode ter se perdido no caminho: este já foi somado.
          if (known.includes(mark.id)) continue;
          const before = last === mark.date && Number.isFinite(Number(state.water[mark.day])) ? Number(state.water[mark.day]) : 0;
          state.water[mark.day] = Math.min(${WATER_MAX}, Math.max(0, before + mark.ml));
          state.waterDates[mark.day] = mark.date;
          entry.drinks = [...known, mark.id];
          // Os de outros dias já não protegem nada.
          for (const [date, other] of Object.entries(state.diary)) if (date < mark.date && isDict(other)) delete other.drinks;
          changed = true;
          continue;
        }
        if (mark.kind === 'extra' || mark.kind === 'extraDelete') {
          const entry = entryOf(state, mark.date);
          const list = listOf(entry.extras);
          const id = mark.kind === 'extra' ? mark.food.id : mark.id;
          const exists = list.some((food) => isDict(food) && food.id === id);
          if (exists === (mark.kind === 'extra')) continue;
          entry.extras = mark.kind === 'extra' ? [...list, mark.food] : list.filter((food) => !isDict(food) || food.id !== id);
          changed = true;
          continue;
        }
        if (mark.kind === 'note') {
          const entry = entryOf(state, mark.date);
          if (!isDict(entry.note)) entry.note = {};
          if ((entry.note[mark.field] ?? null) === mark.value) continue;
          if (mark.value === null) delete entry.note[mark.field];
          else entry.note[mark.field] = mark.value;
          changed = true;
          continue;
        }
        if (mark.kind === 'weigh') {
          const entry = entryOf(state, mark.date);
          if ((entry.weight ?? null) === mark.kg) continue;
          if (mark.kg === null) delete entry.weight;
          else entry.weight = mark.kg;
          changed = true;
          continue;
        }
        if (mark.kind === 'projection') {
          const projection = { ...(isDict(state.projection) ? state.projection : {}), ...mark.values };
          if (!same(projection, state.projection)) { state.projection = projection; changed = true; }
          continue;
        }
        if (mark.kind === 'freeMeal' || mark.kind === 'freeMealUndo' || mark.kind === 'foodRemove') {
          const outcome = mark.kind === 'foodRemove' ? removeFood(state, mark) : changeFree(state, mark);
          if (outcome === 'skipped') skipped++;
          if (outcome === 'changed') changed = true;
          continue;
        }
        if (['diet', 'draft', 'copy', 'revert', 'template', 'templateApply', 'templateDelete'].includes(mark.kind)) {
          const outcome = changeDiet(state, mark);
          if (outcome === 'skipped') skipped++;
          if (outcome === 'changed') changed = true;
          continue;
        }
        const key = mark.day + ':' + mark.mealId + ':' + mark.index;
        const meals = Array.isArray(state.mealsByDay[mark.day]) ? state.mealsByDay[mark.day] : [];
        const meal = meals.find((entry) => isDict(entry) && entry.id === mark.mealId);
        const item = meal && Array.isArray(meal.items) ? meal.items[mark.index] : null;
        if (mark.kind === 'swap') {
          // Mesma regra de applyFoodSwap e restoreOriginalFood do site.
          if (!isDict(item) || (item.name !== mark.name && item.name !== mark.after)) { skipped++; continue; }
          const groupOf = (entry) => entry.originalKey || entry.key;
          const group = groupOf(item);
          for (const day of mark.all ? Object.keys(state.mealsByDay) : [mark.day]) {
            let touched = false;
            for (const entry of Array.isArray(state.mealsByDay[day]) ? state.mealsByDay[day] : []) {
              if (!isDict(entry) || !Array.isArray(entry.items)) continue;
              entry.items.forEach((old, index) => {
                if (!isDict(old)) return;
                const slot = day === mark.day && entry.id === mark.mealId && index === mark.index;
                if (!slot && !(mark.all && group && groupOf(old) === group)) return;
                if (mark.to ? old.name === mark.to.name && isDict(old._original) : !isDict(old._original)) return;
                const { name, key: oldKey, qty, grams, kcal, g, c, f, cl, p } = old;
                const original = isDict(old._original) ? old._original : { name, key: oldKey, qty, grams, kcal, g, c, f, cl, p };
                const to = mark.to && ((mark.places || {})[day + ':' + entry.id + ':' + index] || mark.to);
                entry.items[index] = to
                  ? { ...to, key: original.key, originalKey: original.key, originalName: original.name, originalQty: original.qty, _original: original }
                  : { ...original };
                touched = true;
              });
            }
            if (!touched) continue;
            changed = true;
            // A base do ajuste de macros traria o alimento antigo de volta.
            if (isDict(state.macroDietBaseByDay)) delete state.macroDietBaseByDay[day];
          }
          continue;
        }
        if (mark.kind === 'quantity') {
          // Mesma conta de updateFoodGrams em nutrition-engine.js.
          const before = isDict(item) ? Number(item.grams) : NaN;
          const equal = (grams) => Math.abs(grams - before) < 1e-6;
          if (!isDict(item) || item.name !== mark.name || !(before >= 0)) { skipped++; continue; }
          if (equal(mark.grams)) continue;
          if (!mark.from.some(equal) || (before === 0 && !mark.seed)) { skipped++; continue; }
          if (before === 0) {
            // Zerado não tem proporção: entra a composição da tabela, como o site faz.
            Object.assign(item, mark.seed);
            if (isDict(state.macroDietBaseByDay)) delete state.macroDietBaseByDay[mark.day];
            changed = true;
            continue;
          }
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
        if (mark.clear) {
          if (state.checkDates[key] !== mark.date) continue;
          delete state.checks[key];
          delete state.checkDates[key];
          cleared.push(mark);
          changed = true;
          continue;
        }
        if (Boolean(state.checks[key]) === mark.done && state.checkDates[key] === mark.date) continue;
        state.checks[key] = mark.done;
        state.checkDates[key] = mark.date;
        changed = true;
      }
      if (changed) {
        const touched = new Set([today(), ...changes.filter((change) => !change.kind).map((change) => change.date)]);
        keepTotals(state, (date) => touched.has(date));
        // Desfeita a única marcação do dia, o total guardado contaria comida que não foi comida.
        for (const { day, date } of cleared) {
          if (isDict(state.diary) && isDict(state.diary[date]) && !Object.entries(ofDay(state.checkDates, day)).some(([, value]) => value === date)) delete state.diary[date].total;
        }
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
        .map(({ id, date, weight, bf, waist, methodLabel, leanMass, fatMass, energy, dietaryFocus, sex, age, metrics }) => ({ id, date, weight, bf, waist, methodLabel, leanMass, fatMass, energy, dietaryFocus, sex, age, metrics: { height: isDict(metrics) ? metrics.height : null } }));
      const { mealsByDay, checks, checkDates, macroSettingsByDay, priorityFoodsByDay, macroDietBaseByDay, savedDietTemplates, projection, water, waterDates, diary, eatingHabits } = state;
      // Da versão anterior basta saber que existe, e o que volta nas refeições livres: quem a restaura é a nuvem.
      const savedMeals = (day, undo) => {
        const free = (Array.isArray(mealsByDay[day]) ? mealsByDay[day] : []).filter((meal) => isFree(meal) && originalOf(undo, meal.id));
        return free.length ? free.map(({ id }) => ({ id, items: originalOf(undo, id).items.map((item) => ({ name: isDict(item) ? item.name : undefined })) })) : Boolean(undo && undo.meals);
      };
      const macroDietUndoByDay = Object.fromEntries(Object.entries(isDict(state.macroDietUndoByDay) ? state.macroDietUndoByDay : {}).map(([day, undo]) => [day, { meals: savedMeals(day, undo) }]));
      return send({ type: 'saved', skipped, body: JSON.stringify({ state: { mealsByDay, checks, checkDates, measurements, macroSettingsByDay, priorityFoodsByDay, macroDietBaseByDay, macroDietUndoByDay, savedDietTemplates, projection, water, waterDates, diary, eatingHabits }, account: current.account, hevy: current.hevy }) });
    }
    send({ type: 'failed', status: 409, error: 'busy' });
  } catch (_) {
    send({ type: 'failed', status: 0, error: 'network' });
  }
}`;

export function buildWriteScript(changes: Change[], account?: string) {
  return `(${WRITE_FUNCTION})(${JSON.stringify(changes)}, (result) => window.ReactNativeWebView.postMessage(JSON.stringify(result)), ${JSON.stringify(account ?? null)}); true;`;
}

export function describeFailure({ status, error }: { status: number; error?: string }) {
  if (status === 403) return error === 'Consent required' ? REFUSED : 'Esta conta não tem acesso para gravar agora. Suas alterações estão guardadas aqui.';
  if (status === 413) return 'Os dados passaram do limite da nuvem. Suas alterações estão guardadas aqui.';
  return 'Não foi possível enviar agora. Suas alterações estão guardadas aqui.';
}

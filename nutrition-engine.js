/* Motor nutricional e otimizador sequencial.
 * Valores por 100 g de parte comestível. Campos sem fonte ficam null (não analisados).
 * TACO/TBCA/rótulos são preservados como fontes distintas; não se copia base proprietária.
 */
(function () {
  'use strict';

  const DETAIL_FIELDS = [
    'proteinAnimal','proteinPlant','carbsAvailable','fiber',
    'fatSaturated','fatMonounsaturated','fatPolyunsaturated','fatTrans',
    'sugarsTotal','sugarsAdded','sodium','cholesterol',
    'calcium','iron','magnesium','phosphorus','potassium','zinc',
    'vitaminA','vitaminC','vitaminD','vitaminE','thiamin','riboflavin',
    'niacin','vitaminB6','folate','vitaminB12'
  ];
  const PLANT_KEYS = new Set(['abacate','abacaxi','tomate','morango','mamao','arroz','feijao','aveia','amendoim','uva','maca','nozes','legumes','chia']);
  const ANIMAL_KEYS = new Set(['frango','ovo','iogurte','whey']);

  function sourceType(ref) {
    const source = String(ref?.source || '');
    if (/proxy|referência composta|referencia composta/i.test(source)) return 'PROXY';
    if (/TBCA/i.test(source)) return 'TBCA';
    if (/TACO/i.test(source)) return 'TACO';
    if (/rótulo|rotulo/i.test(source)) return 'LABEL';
    return 'UNVERIFIED';
  }

  function getReference(item) {
    const key = item?.key;
    const name = item?.name || '';
    const brandRef = key === 'aveia' && /quaker/i.test(name) ? BRAND_FOODS.quaker_aveia
      : key === 'whey' ? BRAND_FOODS.darklab_whey
      : key === 'iogurte' ? BRAND_FOODS.fazenda_iogurte
      : key === 'chocolate' ? BRAND_FOODS.lindt_70 : null;
    return brandRef || TBCA_FOODS[key] || TACO_FOODS[key] || null;
  }

  function scaleProfile(ref, factor, key) {
    const profile = {};
    DETAIL_FIELDS.forEach(field => { profile[field] = Number.isFinite(ref?.[field]) ? ref[field] * factor : null; });
    profile.carbsTotal = Number.isFinite(ref?.c) ? ref.c * factor : null;
    profile.energySourceKcal = Number.isFinite(ref?.kcal) ? ref.kcal * factor : null;
    profile.sourceType = sourceType(ref);
    profile.source = ref?.source || 'Sem fonte identificada';
    profile.sourceBasis = 'por 100 g de parte comestível';
    profile.verificationStatus = profile.sourceType === 'PROXY' ? 'proxy' :
      profile.sourceType === 'UNVERIFIED' ? 'não verificado' : 'fonte identificada';
    profile.proteinSplitStatus = PLANT_KEYS.has(key) ? 'classificação vegetal por alimento' :
      ANIMAL_KEYS.has(key) ? 'classificação animal por alimento' : 'não disponível';
    return profile;
  }

  window.applyVerifiedFoodComposition = function (item) {
    const ref = getReference(item);
    if (!ref || !Number.isFinite(Number(item?.grams)) || Number(item.grams) < 0) return item;
    const factor = Number(item.grams) / 100;
    item.p = Number(ref.p || 0) * factor; // proteína total inclui vegetal e animal
    item.g = Number(ref.g || 0) * factor;
    item.c = Number(ref.c || 0) * factor; // carboidrato total
    item.f = Number(ref.f || 0) * factor; // fibra separada, nunca somada novamente ao carboidrato
    item.cl = Math.max(0, Number(ref.availableCarbs ?? (Number(ref.c || 0) - Number(ref.f || 0)))) * factor;
    // Energia publicada pela fonte é mantida. TBCA com carboidrato disponível usa
    // 4/4/9 + 2 kcal/g de fibra quando os dados necessários estão presentes.
    if (sourceType(ref) === 'TBCA' && Number.isFinite(ref.availableCarbs) && Number.isFinite(ref.f)) {
      item.kcal = (Number(ref.p || 0) * 4 + ref.availableCarbs * 4 + Number(ref.g || 0) * 9 + ref.f * 2) * factor;
    } else {
      item.kcal = Number(ref.kcal || 0) * factor;
    }
    item.nutritionProfile = scaleProfile(ref, factor, item.key);
    item.nutritionSource = ref.source || 'Sem fonte identificada';
    item.nutritionSourceType = sourceType(ref);
    item.nutritionVerified = ['TACO','TBCA','LABEL'].includes(item.nutritionSourceType);
    return item;
  };

  // Migra os alimentos já carregados para o perfil detalhado sem alterar suas quantidades.
  try {
    Object.values(state.mealsByDay || {}).forEach(meals =>
      (meals || []).forEach(meal => (meal.items || []).forEach(item => window.applyVerifiedFoodComposition(item)))
    );
    if (typeof saveState === 'function') saveState();
  } catch (error) {
    console.warn('Não foi possível enriquecer os perfis nutricionais iniciais:', error);
  }

  const originalSumMacros = window.sumMacros;
  window.sumMacros = function (items) {
    const result = originalSumMacros(items);
    const numericFields = DETAIL_FIELDS;
    result.nutritionDetails = {};
    numericFields.forEach(field => {
      const values = (items || []).map(item => item?.nutritionProfile?.[field]).filter(Number.isFinite);
      result.nutritionDetails[field] = values.length ? values.reduce((a,b) => a+b,0) : null;
    });
    result.nutritionCoverage = {};
    numericFields.forEach(field => {
      const total = (items || []).filter(item => Number(item?.grams) > 0).length;
      const known = (items || []).filter(item => Number(item?.grams) > 0 && Number.isFinite(item?.nutritionProfile?.[field])).length;
      result.nutritionCoverage[field] = {known,total};
    });
    return result;
  };

  const originalUpdateFoodGrams = window.updateFoodGrams;
  window.updateFoodGrams = function (dayId, mealId, itemIdx, newGrams) {
    const meals = getDayMeals(dayId);
    const meal = meals.find(m => m.id === mealId);
    const item = meal?.items?.[itemIdx];
    const previousGrams = Number(item?.grams);
    if (!item || !Number.isFinite(newGrams) || newGrams < 0 || !Number.isFinite(previousGrams) || previousGrams <= 0) {
      return originalUpdateFoodGrams(dayId, mealId, itemIdx, newGrams);
    }
    const factor = newGrams / previousGrams;
    ['kcal','p','c','f','cl','g'].forEach(key => { item[key] = (Number(item[key]) || 0) * factor; });
    if (item.nutritionProfile) {
      Object.keys(item.nutritionProfile).forEach(key => {
        if (Number.isFinite(item.nutritionProfile[key])) item.nutritionProfile[key] *= factor;
      });
    }
    item.grams = newGrams;
    item.qty = formatFoodQuantity(item, newGrams);
    if (state.macroDietBaseByDay) delete state.macroDietBaseByDay[dayId];
    return true;
  };

  function runCoordinateStage(entries, quantities, fixed, targets, keys, currentKey) {
    const activeKeys = keys.slice(0, keys.indexOf(currentKey) + 1);
    const weights = activeKeys.map(key => key === currentKey ? 1 : 1000000);
    const denominators = activeKeys.map(key => Math.max(Number(targets[key]) || 0, 1));
    const a = activeKeys.map((key,m) => entries.map(entry => (Number(entry.item[key]) || 0) / denominators[m]));
    const b = activeKeys.map((key,m) => ((Number(targets[key]) || 0) - (Number(fixed[key]) || 0)) / denominators[m]);
    const regularizers = entries.map(entry => entry.priority ? 0.0008 : 0.006);
    for (let pass=0; pass<1800; pass++) {
      let largest = 0;
      for (let i=0; i<entries.length; i++) {
        let numerator = regularizers[i], denominator = regularizers[i];
        for (let m=0; m<activeKeys.length; m++) {
          let residualWithout = b[m];
          for (let j=0; j<entries.length; j++) if (j !== i) residualWithout -= a[m][j] * quantities[j];
          numerator += weights[m] * a[m][i] * residualWithout;
          denominator += weights[m] * a[m][i] * a[m][i];
        }
        const next = Math.max(0, Math.min(50, numerator / Math.max(denominator, 1e-12)));
        largest = Math.max(largest, Math.abs(next - quantities[i]));
        quantities[i] = next;
      }
      if (largest < 0.000001) break;
    }
  }

  window.buildMacroAdjustmentPreview = function (dayId, settings, sourceMeals = null) {
    const meals = JSON.parse(JSON.stringify(sourceMeals || state.macroDietBaseByDay?.[dayId] || getDayMeals(dayId)));
    const before = calcDayMacros(meals);
    const targets = calculateMacroGramTargets(settings);
    if (!Number.isFinite(targets.g) || targets.g < 0) return {error:'A meta de proteína e carboidratos ultrapassa as calorias disponíveis para este dia.'};
    const priorityKeys = new Set(state.priorityFoodsByDay?.[dayId] || []);
    const selected = [];
    const fixedEntries = [];
    meals.forEach(meal => meal.items.forEach((item,itemIdx) => {
      const entry = {mealId:meal.id,itemIdx,item,priority:priorityKeys.has(meal.id + ':' + itemIdx)};
      if (Number(item.grams) > 0 && item.key !== 'refeed') selected.push(entry);
      else fixedEntries.push(entry);
    }));
    if (!selected.length) return {error:'Não há alimentos com quantidade em gramas para ajustar neste dia.'};
    const keys = ['p','c','g','kcal'];
    const fixed = {};
    keys.forEach(key => { fixed[key] = fixedEntries.reduce((sum,entry) => sum + (Number(entry.item[key]) || 0),0); });
    for (const key of keys) {
      if (fixed[key] > (Number(targets[key]) || 0) + 0.05) {
        const label = key === 'kcal' ? 'calorias' : key === 'p' ? 'proteína' : key === 'c' ? 'carboidratos' : 'gorduras';
        return {error:'A meta de ' + label + ' é menor que a quantidade fixa de um item sem porção ajustável. Revise a meta ou o alimento fixo.'};
      }
    }
    const quantities = selected.map(() => 1);
    // Fases sequenciais: cada fase minimiza o macro atual preservando os anteriores
    // com restrições numéricas muito mais fortes (P -> C -> G -> energia).
    keys.forEach(key => runCoordinateStage(selected, quantities, fixed, targets, keys, key));

    const riceIndex = selected.findIndex(entry => entry.item.key === 'arroz');
    const beanIndex = selected.findIndex(entry => entry.item.key === 'feijao');
    if (riceIndex >= 0 && beanIndex >= 0) {
      const pairedScale = (quantities[riceIndex] + quantities[beanIndex]) / 2;
      quantities[riceIndex] = pairedScale;
      quantities[beanIndex] = pairedScale;
    }
    const changes = selected.map((entry,index) => {
      let raw = Math.max(0, (Number(entry.item.grams) || 0) * quantities[index]);
      if (entry.item.key === 'mamao') raw = Math.min(raw,160);
      const portion = getFoodUnitConfig(entry.item);
      const finalGrams = portion ? Math.max(0,Math.round(raw / portion.grams)) * portion.grams : raw;
      return {mealId:entry.mealId,itemIdx:entry.itemIdx,name:entry.item.name,isRefeed:false,
        from:Number(entry.item.grams)||0,to:finalGrams,unitLabel:portion?.label||null,
        fromDisplay:portion?formatFoodQuantity(entry.item,entry.item.grams):null,
        toDisplay:portion?formatFoodQuantity(entry.item,finalGrams):null};
    });
    const after = {kcal:0,p:0,c:0,f:0,cl:0,g:0};
    meals.forEach(meal => meal.items.forEach((item,itemIdx) => {
      const change = changes.find(entry => entry.mealId === meal.id && entry.itemIdx === itemIdx);
      const scale = change && change.from > 0 ? change.to / change.from : 1;
      ['kcal','p','c','f','cl','g'].forEach(key => { after[key] += (Number(item[key]) || 0) * scale; });
    }));
    const deviations = {kcal:after.kcal-targets.kcal,p:after.p-targets.p,c:after.c-targets.c,g:after.g-targets.g};
    const phaseOrder = ['proteína','carboidratos','gorduras','energia'];
    return {dayId,before,after,targets,changes,settings,deviations,
      optimization:{method:'sequencial',phaseOrder,proteinIncludesPlant:true,
        note:'Metas são prioridades sequenciais; a precisão final depende da variedade, limites e porções dos alimentos disponíveis.'}};
  };

  window.DietNutritionEngine = Object.freeze({
    version:'1.0.0',
    detailFields:DETAIL_FIELDS.slice(),
    sources:['TACO 4ª edição','TBCA/USP','rótulos oficiais'],
    policy:'Valores ausentes permanecem null; proxies são identificados e não tratados como dados analíticos.',
    classifyProteinSource(key) {
      return PLANT_KEYS.has(key) ? 'vegetal' : ANIMAL_KEYS.has(key) ? 'animal' : 'não disponível';
    }
  });
})();
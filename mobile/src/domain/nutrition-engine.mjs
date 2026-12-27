/* Motor nutricional e otimizador sequencial para o aplicativo Dieta.
 * Campos são expressos por 100 g de parte comestível na referência de origem.
 * Valores ausentes permanecem null; proxies são identificados explicitamente.
 */
export function installNutritionEngine(deps) {
  const {getState,getDayMeals,calcDayMacros,calculateMacroGramTargets,getFoodUnitConfig,formatFoodQuantity,originalSumMacros,nutritionReferences,getSwapReference} = deps;
  const DETAIL_FIELDS = [
    'proteinAnimal','proteinPlant','carbsAvailable','fiber',
    'fatSaturated','fatMonounsaturated','fatPolyunsaturated','fatTrans',
    'sugarsTotal','sugarsAdded','sodium','cholesterol',
    'calcium','iron','magnesium','manganese','phosphorus','potassium','copper','zinc','retinol',
    'vitaminA','vitaminC','vitaminD','vitaminE','thiamin','riboflavin',
    'niacin','vitaminB6','folate','vitaminB12'
  ];
  const PLANT_KEYS = new Set(['glutenTrigo','gergelim','pacoca','goiabada','pipoca','abacate','abacaxi','tomate','morango','mamao','arroz','feijao','aveia','amendoim','uva','maca','nozes','legumes','chia','lentilha','graoDeBico','batataDoce','macarrao','pastaAmendoim','paoIntegral','pao_frances','castanhaCaju','amendoas','castanhaPara','banana','laranja','pera','melancia','brocolis','cenoura','abobrinha','alface','couve','cuscuz','tofu','proteinaSoja','proteinaVegetal']);
  const ANIMAL_KEYS = new Set(['sardinha','frango','ovo','iogurte','whey','tilapia','atumAgua','patinhoMoido','leiteDesnatado','patinho','lomboPorco']);

  function sourceType(ref) {
    const source = String(ref?.source || '');
    if (/proxy|referência composta|referencia composta/i.test(source)) return 'PROXY';
    if (/TBCA/i.test(source)) return 'TBCA';
    if (/TACO/i.test(source)) return 'TACO';
    if (/USDA|FoodData Central|FDC/i.test(source)) return 'USDA';
    if (/rótulo|rotulo/i.test(source)) return 'LABEL';
    return 'UNVERIFIED';
  }
  function getReference(item) {
    // Alimento trocado guarda a chave do original: sem isto, receberia a composição do alimento que saiu.
    const swapped=getSwapReference?.(item);
    if(swapped===false)return null;
    if(swapped){
      item.nutritionResolvedKey='troca';
      return swapped;
    }
    // Normaliza o antigo item de marca para o alimento genérico da TACO,
    // inclusive no nome exibido e na chave usada pelo otimizador.
    if(/quaker.*aveia|aveia.*quaker/i.test(String(item?.name||''))){
      item.name='Aveia';
      item.key='aveia';
    }
    const key=String(item?.key||''), name=String(item?.name||'');
    const refs=nutritionReferences, brands=refs.BRAND_FOODS;
    // Aveia Quaker é normalizada para a entrada genérica "aveia" da TACO,
    // conforme solicitado; não usar o perfil de rótulo da marca neste cálculo.
    const brandRef=/dark\s*lab/i.test(name)?brands.darklab_whey
      :key==='whey'&&/whey protein/i.test(name)?{...brands.darklab_whey,source:brands.darklab_whey.source+' (proxy: marca e sabor não identificados no nome do alimento)'}
      :/fazenda\s*bela\s*vista/i.test(name)?brands.fazenda_iogurte
      :/lindt/i.test(name)?brands.lindt_70:null;
    if(brandRef){
      item.nutritionResolvedKey=/iogurte/i.test(name)?'iogurte':/lindt/i.test(name)?'chocolate':key;
      return brandRef;
    }
    const direct=refs.TBCA_FOODS[key]||refs.TACO_FOODS[key]||refs.USDA_FOODS?.[key];
    if(direct){item.nutritionResolvedKey=key;return direct;}
    const aliases=[
      [/whey|prote[ií]na em p[oó]|suplemento proteico/i,'whey'],[/aveia/i,'aveia'],[/lentilha/i,'lentilha'],[/gr[aã]o[- ]de[- ]bico/i,'graoDeBico'],[/til[aá]pia(?!.*pescada)/i,'tilapia'],[/patinho.*mo[ií]do/i,'patinhoMoido'],
      [/batata[- ]doce/i,'batataDoce'],[/macarr[aã]o/i,'macarrao'],
      [/atum.*[aá]gua/i,'atumAgua'],[/pasta de amendoim/i,'pastaAmendoim'],
      [/p[aã]o integral/i,'paoIntegral'],[/leite desnatado/i,'leiteDesnatado'],
      [/castanha de caju/i,'castanhaCaju'],[/am[eê]ndoas/i,'amendoas'],
      [/castanha[- ]do[- ]par[aá]/i,'castanhaPara'],[/cookie.*chocolate|biscoito.*chocolate/i,'biscoitoChocolate'],[/cracker.*queijo/i,'crackerQueijo'],[/chocolate ao leite/i,'chocolateAoLeite']
    ];
    const alias=aliases.find(([pattern])=>pattern.test(name));
    if(!alias)return null;
    const resolved=alias[1]==='aveia'?refs.TACO_FOODS?.aveia
      :alias[1]==='whey'?{...brands.darklab_whey,source:brands.darklab_whey.source+' (proxy: nome sem marca/sabor; confirmar rótulo)'}
      :refs.USDA_FOODS?.[alias[1]]||null;
    if(resolved)item.nutritionResolvedKey=alias[1];
    return resolved;
  }
  function scaleProfile(ref,factor,key) {
    const profile={};
    DETAIL_FIELDS.forEach(field=>{profile[field]=Number.isFinite(ref?.[field])?ref[field]*factor:null;});
    profile.carbsTotal=Number.isFinite(ref?.c)?ref.c*factor:null;
    profile.carbsAvailable=Number.isFinite(ref?.availableCarbs)?ref.availableCarbs*factor:null;
    profile.fiber=Number.isFinite(ref?.f)?ref.f*factor:null;
    profile.energySourceKcal=Number.isFinite(ref?.kcal)?ref.kcal*factor:null;
    profile.sourceType=sourceType(ref);
    profile.source=ref?.source||'Sem fonte identificada';
    profile.referenceBasis='por 100 g de parte comestível';
    profile.amountBasis='quantidade consumida';
    profile.verificationStatus=profile.sourceType==='PROXY'?'proxy':profile.sourceType==='UNVERIFIED'?'não verificado':'fonte identificada';
    if(PLANT_KEYS.has(key)){
      profile.proteinPlant=Number.isFinite(ref?.p)?ref.p*factor:null;
      profile.proteinAnimal=null;
    } else if(ANIMAL_KEYS.has(key)){
      profile.proteinAnimal=Number.isFinite(ref?.p)?ref.p*factor:null;
      profile.proteinPlant=null;
    } else {
      profile.proteinPlant=null;
      profile.proteinAnimal=null;
    }
    profile.proteinSplitStatus=PLANT_KEYS.has(key)?'atribuída à fonte vegetal do alimento':ANIMAL_KEYS.has(key)?'atribuída à fonte animal do alimento':'não disponível';
    return profile;
  }
  function applyVerifiedFoodComposition(item) {
    const ref=getReference(item);
    if(!Number.isFinite(Number(item?.grams))||Number(item.grams)<0)return item;
    if(!ref){
      item.nutritionVerified=false;
      item.nutritionSourceType='UNVERIFIED';
      item.nutritionSource='Sem correspondência em TACO, TBCA, USDA ou rótulo; revisar alimento/preparo';
      item.nutritionMissing=true;
      item.nutritionProfile=scaleProfile(null,Number(item.grams)/100,item.key);
      item.nutritionProfile.verificationStatus='sem referência';
      return item;
    }
    item.nutritionMissing=false;
    const factor=Number(item.grams)/100;
    item.p=Number(ref.p||0)*factor; // proteína total: vegetal + animal
    item.g=Number(ref.g||0)*factor;
    item.c=Number(ref.c||0)*factor; // carboidrato total
    item.f=Number(ref.f||0)*factor; // fibra permanece discriminada
    item.cl=Math.max(0,Number(ref.availableCarbs??(Number(ref.c||0)-Number(ref.f||0))))*factor;
    // Preserva energia publicada; para TBCA, aplica disponíveis*4 + proteína*4 + gordura*9 + fibra*2.
    item.kcal=sourceType(ref)==='TBCA'&&Number.isFinite(ref.availableCarbs)&&Number.isFinite(ref.f)
      ?(Number(ref.p||0)*4+ref.availableCarbs*4+Number(ref.g||0)*9+ref.f*2)*factor
      :Number(ref.kcal||0)*factor;
    item.nutritionProfile=scaleProfile(ref,factor,item.nutritionResolvedKey||item.key);
    item.nutritionSource=ref.source||'Sem fonte identificada';
    item.nutritionSourceType=sourceType(ref);
    item.nutritionVerified=['TACO','TBCA','USDA','LABEL'].includes(item.nutritionSourceType) && !/proxy|aproximação|aproximacao/i.test(ref.source||'');
    return item;
  }
  function sumMacros(items) {
    const result=originalSumMacros(items);
    result.nutritionDetails={};
    DETAIL_FIELDS.forEach(field=>{
      const values=(items||[]).map(item=>item?.nutritionProfile?.[field]).filter(Number.isFinite);
      result.nutritionDetails[field]=values.length?values.reduce((a,b)=>a+b,0):null;
    });
    result.nutritionCoverage={};
    DETAIL_FIELDS.forEach(field=>{
      const total=(items||[]).filter(item=>Number(item?.grams)>0).length;
      const known=(items||[]).filter(item=>Number(item?.grams)>0&&Number.isFinite(item?.nutritionProfile?.[field])).length;
      result.nutritionCoverage[field]={known,total};
    });
    result.nutritionWarnings=(items||[]).filter(item=>Number(item?.grams)>0&&item?.key!=='refeed'&&!item?.nutritionVerified)
      .map(item=>({name:item.name||item.key||'Alimento sem nome',source:item.nutritionSource||'Fonte não identificada',status:item.nutritionSourceType||'UNVERIFIED'}));
    result.nutritionSources=[...new Set((items||[]).filter(item=>Number(item?.grams)>0&&item?.nutritionSource).map(item=>item.nutritionSource))];
    return result;
  }
  function updateFoodGrams(dayId,mealId,itemIdx,newGrams) {
    const state=getState(), meals=getDayMeals(dayId), meal=meals.find(m=>m.id===mealId), item=meal?.items?.[itemIdx];
    const previousGrams=Number(item?.grams);
    if(!item||!Number.isFinite(newGrams)||newGrams<0||!Number.isFinite(previousGrams)||previousGrams<0)return false;
    if(previousGrams===0&&newGrams>0){
      // Um alimento que estava zerado precisa receber a composição da referência
      // nutricional, não uma multiplicação de valores que também eram zero.
      item.grams=newGrams;
      applyVerifiedFoodComposition(item);
    } else {
      const factor=previousGrams>0?newGrams/previousGrams:0;
      ['kcal','p','c','f','cl','g'].forEach(key=>{item[key]=(Number(item[key])||0)*factor;});
      if(item.nutritionProfile)Object.keys(item.nutritionProfile).forEach(key=>{
        if(Number.isFinite(item.nutritionProfile[key]))item.nutritionProfile[key]*=factor;
      });
      item.grams=newGrams;
    }
    item.qty=formatFoodQuantity(item,newGrams);
    if(state.macroDietBaseByDay)delete state.macroDietBaseByDay[dayId];
    return true;
  }
  const FRUIT_KEYS = new Set(['abacaxi','morango','mamao','uva','maca','banana','laranja','pera','melancia','melao','goiaba','manga','ameixa','kiwi','tangerina']);
  const VEGETABLE_KEYS = new Set(['tomate','legumes','brocolis','cenoura','abobrinha','pepino','couve','espinafre','berinjela']);
  function isVegetableItem(item) { const key=String(item?.key||'').toLowerCase(),name=String(item?.name||'').toLowerCase(); return VEGETABLE_KEYS.has(key)||/tomate|legumes|br[oó]colis|cenoura|abobrinha|pepino|couve|espinafre|berinjela/.test(name); }
  function isFruitItem(item) {
    const key=String(item?.key||'').toLowerCase(), name=String(item?.name||'').toLowerCase();
    return FRUIT_KEYS.has(key)||/abacaxi|morango|mam[aã]o|uva|ma[cç][aã]|banana|laranja|pera|melancia|mel[aã]o|goiaba|manga|ameixa|kiwi|tangerina/.test(name);
  }
  function getAdjustmentStep(item) {
    if(isFruitItem(item)||isVegetableItem(item))return 50;
    const portion=getFoodUnitConfig(item);
    if(portion?.grams)return Math.max(1,portion.grams/2);
    const grams=Number(item?.grams)||0;
    return grams>=100&&grams%100===0?50:1;
  }
  function nutrientMetricScales(targets,before) {
    return {
      kcal:Math.max(Math.abs(Number(targets.kcal)||0),Math.abs(Number(before.kcal)||0),100),
      p:Math.max(Math.abs(Number(targets.p)||0),Math.abs(Number(before.p)||0),10),
      c:Math.max(Math.abs(Number(targets.c)||0),Math.abs(Number(before.c)||0),10),
      g:Math.max(Math.abs(Number(targets.g)||0),Math.abs(Number(before.g)||0),5)
    };
  }
  function runWeightedNutrientBalance(variables,targets,keys,fixed) {
    // Cada variável representa um alimento (ou o grupo de iogurte limitado a 170 g).
    // As contribuições vêm dos valores já recalculados pela referência nutricional por 100 g.
    const coefficients=variables.map(variable=>{
      const values={};
      keys.forEach(key=>{
        values[key]=variable.items.reduce((sum,entry)=>{
          const grams=Math.max(0,Number(entry.item.grams)||0);
          const isK=key.startsWith('mealKcal:'),isC=key.startsWith('mealCarbs:'),mealId=isK?key.slice(9):isC?key.slice(10):null,nutrient=isK?'kcal':isC?'c':key;
          const value=mealId?(entry.mealId===mealId?Number(entry.item[nutrient])||0:0):(Number(entry.item[key])||0);
          return sum+value;
        },0);
      });
      return values;
    });
    const baseline={};
    keys.forEach(key=>{
      baseline[key]=(Number(fixed[key])||0)+coefficients.reduce((sum,row)=>sum+(Number(row[key])||0),0);
    });
    const scales=nutrientMetricScales(targets,baseline);
    keys.forEach(key=>{if(!Number.isFinite(scales[key]))scales[key]=Math.max(Math.abs(Number(targets[key])||0),Math.abs(Number(baseline[key])||0),50);});
    const weights={kcal:1,p:1,c:1,g:1};
    const mobility=variables.map(variable=>Math.max(0.05,Number(variable.mobility)||0.5));
    // Penalização mais forte contra mudanças extremas em um único alimento:
    // preserva a estrutura da dieta e favorece ajustes distribuídos entre fontes.
    const regularization=0.035;
    const x=variables.map(()=>1);
    const totals={...baseline};
    // Minimiza simultaneamente kcal, proteína, carboidratos e gorduras.
    // Coordinate descent com limites mantém cada alimento dentro de uma faixa viável.
    for(let pass=0;pass<3000;pass++){
      let largestChange=0;
      for(let i=0;i<variables.length;i++){
        const lambda=regularization/mobility[i];
        let numerator=lambda,denominator=lambda;
        keys.forEach(key=>{
          const a=Number(coefficients[i][key])||0;
          if(!a)return;
          const scale=scales[key],weight=weights[key]||1;
          const without=totals[key]-a*x[i];
          numerator+=weight*a*((Number(targets[key])||0)-without)/(scale*scale);
          denominator+=weight*a*a/(scale*scale);
        });
        if(denominator<=1e-15)continue;
        const maxScale=Number.isFinite(variables[i].maxScale)?Math.max(0,variables[i].maxScale):10;
        const minScale=Number.isFinite(variables[i].minScale)?Math.max(0,variables[i].minScale):0;
        const next=Math.max(minScale,Math.min(maxScale,numerator/denominator));
        const delta=next-x[i];
        if(Math.abs(delta)>largestChange)largestChange=Math.abs(delta);
        if(delta){
          x[i]=next;
          keys.forEach(key=>{totals[key]+=(Number(coefficients[i][key])||0)*delta;});
        }
      }
      if(largestChange<1e-8)break;
    }
    return x;
  }
  function buildMacroAdjustmentPreview(dayId,settings,sourceMeals=null) {
    const state=getState();
    const meals=JSON.parse(JSON.stringify(sourceMeals||state.macroDietBaseByDay?.[dayId]||getDayMeals(dayId)));
    const breakfast=meals.find(meal=>meal.id==='cafe'||/café da manhã|cafe da manha/i.test(meal.title||''));
    const breakfastHasCarbSource=(breakfast?.items||[]).some(item=>{const key=String(item.key||'').toLowerCase();return ['aveia','pao_frances','paointegral','arroz','feijao','lentilha','graodebico','batatadoce','macarrao','banana','abacaxi','morango','mamao','uva','maca','laranja','pera','melancia','melao','goiaba','manga','ameixa','kiwi','tangerina'].includes(key)&&(Number(item.grams)>0||key==='aveia');});
    if(breakfast&&!breakfastHasCarbSource&&!settings?.avoidBread)breakfast.items.push({name:'Pão francês',key:'pao_frances',qty:'1 pão francês',grams:50,kcal:0,p:0,c:0,g:0,f:0,cl:0,_macroAddedByOptimizer:true});
    meals.forEach(meal=>(meal.items||[]).forEach(applyVerifiedFoodComposition));
    const missingFoods=meals.flatMap(meal=>(meal.items||[]).filter(item=>Number(item.grams)>0&&item.key!=='refeed'&&item.nutritionMissing).map(item=>item.name||item.key||'Alimento sem nome'));
    if(missingFoods.length)return {error:'Não é possível ajustar os macros com segurança: faltam referências nutricionais para '+missingFoods.join(', ')+'. Revise o alimento ou cadastre uma fonte antes de aplicar o ajuste.',unverifiedFoods:missingFoods};
    const before=calcDayMacros(meals),targets=calculateMacroGramTargets(settings);
    if(targets.valid===false||!Number.isFinite(targets.g)||targets.g<0)return {error:'A soma das metas de proteína, carboidratos e gorduras ultrapassa as calorias disponíveis para este dia.'};
    // Aveia já existente na refeição continua elegível mesmo quando está em 0 g.
    // Usa uma porção técnica de referência para calcular seus coeficientes TACO;
    // a quantidade original permanece registrada como zero para a aplicação.
    meals.forEach(meal=>(meal.items||[]).forEach(item=>{
      const key=String(item?.key||'').toLowerCase(),name=String(item?.name||'');
      const isOats=key==='aveia'||/aveia/i.test(name);
      if(isOats&&Number(item.grams)===0&&item.key!=='refeed'){
        item._macroOriginalGrams=0;
        item.grams=45;
        applyVerifiedFoodComposition(item);
      }
    }));
    const priorityKeys=new Set(state.priorityFoodsByDay?.[dayId]||[]),selected=[],fixedEntries=[];
    meals.forEach(meal=>meal.items.forEach((item,itemIdx)=>{
      const entry={mealId:meal.id,itemIdx,item,priority:priorityKeys.has(meal.id+':'+itemIdx),
        originalGrams:Number.isFinite(Number(item._macroOriginalGrams))?Number(item._macroOriginalGrams):Number(item.grams)||0,
        solverBaseGrams:Number(item.grams)||0};
      if(Number(item.grams)>0&&item.key!=='refeed')selected.push(entry);else fixedEntries.push(entry);
    }));
    if(!selected.length)return {error:'Não há alimentos com quantidade em gramas para ajustar neste dia.'};
    const nutrientKeys=['kcal','p','c','g'];
    const mealWeights=new Map(meals.map((meal,index)=>[meal.id,meal.id==='cafe'?0.45:meal.id==='almoco'?0.40:(meal.id==='jantar'||/jantar|ceia/i.test(meal.title||''))?0.15:(meals.length===1?1:index===0?0.45:index===1?0.40:0.15)]));
    const activeMealIds=meals.filter(meal=>meal.items?.some(item=>Number(item.grams)>0&&item.key!=='refeed')).map(meal=>meal.id);
    const totalMealWeight=activeMealIds.reduce((sum,id)=>sum+(mealWeights.get(id)||0),0)||activeMealIds.length||1;
    const mealMetricKeys=activeMealIds.map(id=>'mealKcal:'+id),mealCarbMetricKeys=activeMealIds.map(id=>'mealCarbs:'+id),keys=[...nutrientKeys,...mealMetricKeys,...mealCarbMetricKeys],fixed={};
    keys.forEach(key=>{fixed[key]=fixedEntries.reduce((sum,entry)=>{const isK=key.startsWith('mealKcal:'),isC=key.startsWith('mealCarbs:'),mealId=isK?key.slice(9):isC?key.slice(10):null;if(mealId&&entry.mealId!==mealId)return sum;const nutrient=isK?'kcal':isC?'c':key;return sum+(Number(entry.item[nutrient])||0);},0);});
    const fixedKcalByMeal=new Map(activeMealIds.map(id=>[id,fixedEntries.filter(entry=>entry.mealId===id).reduce((sum,entry)=>sum+(Number(entry.item.kcal)||0),0)]));
    const fixedCarbsByMeal=new Map(activeMealIds.map(id=>[id,fixedEntries.filter(entry=>entry.mealId===id).reduce((sum,entry)=>sum+(Number(entry.item.c)||0),0)]));
    const remainingMealKcal=Math.max(0,(Number(targets.kcal)||0)-[...fixedKcalByMeal.values()].reduce((sum,value)=>sum+value,0));
    const remainingMealCarbs=Math.max(0,(Number(targets.c)||0)-[...fixedCarbsByMeal.values()].reduce((sum,value)=>sum+value,0));
    const solverTargets={...targets};
    activeMealIds.forEach(id=>{const normalizedWeight=(mealWeights.get(id)||0)/(totalMealWeight||1);solverTargets['mealKcal:'+id]=(fixedKcalByMeal.get(id)||0)+remainingMealKcal*normalizedWeight;solverTargets['mealCarbs:'+id]=(fixedCarbsByMeal.get(id)||0)+remainingMealCarbs*normalizedWeight;});
    for(const key of nutrientKeys)if(fixed[key]>(Number(targets[key])||0)+0.05){
      const label=key==='kcal'?'calorias':key==='p'?'proteína':key==='c'?'carboidratos':'gorduras';
      return {error:'A meta de '+label+' é menor que a quantidade fixa de um item sem porção ajustável. Revise a meta ou o alimento fixo.'};
    }

    const variables=[];
    const yogurtGroup={items:[],priority:false,mobility:0.25,maxScale:1};
    const portionGroups=new Map();
    const animalProteinMealGroups=new Map();
    const nutKeys=new Set(['amendoim','nozes','pastaAmendoim','castanhaCaju','amendoas','castanhaPara','chia','gergelim']);
    const proteinKeys=new Set(['glutenTrigo','whey','ovo','sardinha','frango','tilapia','atumAgua','patinhoMoido','leiteDesnatado','patinho','lomboPorco','tofu','proteinaSoja','proteinaVegetal']);
    const carbKeys=new Set(['arroz','feijao','aveia','lentilha','graoDeBico','batataDoce','macarrao','paoIntegral','pao_frances']);
    const fruitKeys=FRUIT_KEYS;
    selected.forEach(entry=>{
      const key=String(entry.item.key||'');
      if(key==='iogurte'||/iogurte/i.test(entry.item.name||'')){
        yogurtGroup.items.push(entry);
        yogurtGroup.priority=yogurtGroup.priority||entry.priority;
        return;
      }
      // Prioridades influenciam quais alimentos podem variar mais; os nutrientes
      // efetivos de cada alimento continuam determinando a direção e o tamanho do ajuste.
      const fruit=isFruitItem(entry.item),vegetable=isVegetableItem(entry.item);
      const isStapleCarb=key==='arroz'||key==='feijao';
      const isFatSource=nutKeys.has(key)||key==='abacate'||key==='azeite';
      const isProteinSource=proteinKeys.has(key);
      // As prioridades agora favorecem ajustes moderados em proteínas, aveia e
      // gorduras, sem deixar arroz/feijão absorverem a maior parte do aumento.
      const mobility=entry.priority?2.5:isProteinSource?1.8:key==='aveia'?2.8:fruit?1.5:vegetable?1.2:isStapleCarb?0.65:carbKeys.has(key)?2.0:isFatSource?1.0:0.7;
      if(fruit||vegetable){const groupKey=(fruit?'fruit:':'vegetable:')+(key||String(entry.item.name||'').toLowerCase());if(!portionGroups.has(groupKey))portionGroups.set(groupKey,{items:[],priority:false,mobility, maxScale:1,portionCap:fruit?(key==='mamao'?160:200):200});const group=portionGroups.get(groupKey);group.items.push(entry);group.priority=group.priority||entry.priority;return;}
      const meal=meals.find(candidate=>candidate.id===entry.mealId);
      const mealTitle=String(meal?.title||'');
      const isLunch=entry.mealId==='almoco'||/almoço|almoco/i.test(mealTitle);
      const isDinner=entry.mealId==='jantar'||/jantar|ceia/i.test(mealTitle);
      if(isProteinSource&&(isLunch||isDinner)){
        const groupKey=entry.mealId;
        if(!animalProteinMealGroups.has(groupKey))animalProteinMealGroups.set(groupKey,{items:[],priority:false,mobility:1.8,portionCap:isLunch?130:100});
        const group=animalProteinMealGroups.get(groupKey);
        group.items.push(entry);group.priority=group.priority||entry.priority;
        return;
      }
      const maxScale=isStapleCarb?1.5:key==='aveia'?Math.min(80/Math.max(1,entry.solverBaseGrams||entry.item.grams),2.5):isProteinSource?2.0:carbKeys.has(key)?2.0:isFatSource?1.5:2.0;
      const oatsFloor=entry.mealId==='cafe'?30:0;
      const minScale=key==='aveia'?oatsFloor/Math.max(1,entry.solverBaseGrams||entry.item.grams):0;
      variables.push({items:[entry],priority:entry.priority,mobility,maxScale,minScale});
    });
    portionGroups.forEach(group=>{const totalGrams=group.items.reduce((sum,entry)=>sum+(Number(entry.solverBaseGrams)||Number(entry.item.grams)||0),0);group.maxScale=totalGrams>0?group.portionCap/totalGrams:1;variables.push(group);});
    animalProteinMealGroups.forEach(group=>{const totalGrams=group.items.reduce((sum,entry)=>sum+(Number(entry.solverBaseGrams)||Number(entry.item.grams)||0),0);group.maxScale=totalGrams>0?group.portionCap/totalGrams:1;variables.push(group);});
    if(yogurtGroup.items.length){
      const totalYogurtGrams=yogurtGroup.items.reduce((sum,entry)=>sum+(Number(entry.item.grams)||0),0);
      yogurtGroup.maxScale=totalYogurtGrams>0?Math.min(10,170/totalYogurtGrams):1;
      if(yogurtGroup.priority)yogurtGroup.mobility=1.0;
      variables.push(yogurtGroup);
    }

    const variableScales=runWeightedNutrientBalance(variables,solverTargets,keys,fixed);
    const mobilityByEntry=new Map();
    const scaleByEntry=new Map();
    variables.forEach((variable,index)=>variable.items.forEach(entry=>{
      scaleByEntry.set(entry,variableScales[index]);
      mobilityByEntry.set(entry,variable.mobility);
    }));
    const changes=selected.map(entry=>{
      const quantityScale=scaleByEntry.get(entry)??1;
      const from=Number(entry.item.grams)||0;
      const variable=variables.find(candidate=>candidate.items.includes(entry));
      const solverBaseGrams=Number(entry.solverBaseGrams)||from;
      const maxGrams=solverBaseGrams*(Number.isFinite(variable?.maxScale)?Math.max(0,variable.maxScale):10);
      const raw=Math.max(0,Math.min(maxGrams,solverBaseGrams*quantityScale));
      const portion=getFoodUnitConfig(entry.item);
      const step=getAdjustmentStep(entry.item);
      let finalGrams=step>1?Math.max(0,Math.round(raw/step))*step:raw;
      if((isFruitItem(entry.item)||isVegetableItem(entry.item))&&finalGrams>0)finalGrams=Math.max(50,finalGrams);
      if(step>1&&finalGrams>maxGrams)finalGrams=Math.floor(maxGrams/step)*step;
      return {mealId:entry.mealId,itemIdx:entry.itemIdx,name:entry.item.name,isRefeed:false,isNewFood:Boolean(entry.item._macroAddedByOptimizer),newFood:entry.item._macroAddedByOptimizer?JSON.parse(JSON.stringify(entry.item)):undefined,
        from:Number(entry.originalGrams)||0,to:finalGrams,maxGrams,solverBaseGrams,
        nutritionSeeded:Number(entry.originalGrams)===0&&solverBaseGrams>0,
        adjustmentStep:step,unitLabel:isFruitItem(entry.item)?'porção de 50 g':(portion?.label||null),
        fromDisplay:portion&&!isFruitItem(entry.item)?formatFoodQuantity(entry.item,Number(entry.originalGrams)||0):Math.round(Number(entry.originalGrams)||0)+' g',
        toDisplay:portion&&!isFruitItem(entry.item)?formatFoodQuantity(entry.item,finalGrams):Math.round(finalGrams)+' g'};
    });
    // Reaplica os limites após arredondamentos: frutas podem ter no máximo duas porções positivas por tipo.
    const fruitGroups=new Map(),vegetableGroups=new Map();
    changes.forEach(change=>{
      const item=meals.find(meal=>meal.id===change.mealId)?.items?.[change.itemIdx];
      if(!item)return;
      const key=String(item.key||String(item.name||'').toLowerCase()).toLowerCase();
      const groups=isFruitItem(item)?fruitGroups:isVegetableItem(item)?vegetableGroups:null;
      if(groups){if(!groups.has(key))groups.set(key,[]);groups.get(key).push(change);}
    });
    fruitGroups.forEach((group,key)=>{
      const cap=key==='mamao'?160:200;
      const active=group.filter(change=>change.to>0).sort((a,b)=>b.to-a.to||b.from-a.from);
      active.slice(2).forEach(change=>{change.to=0;});
      const kept=active.slice(0,2);
      kept.forEach(change=>{if(change.to>0&&change.to<50)change.to=50;change.maxGrams=Math.max(change.maxGrams,change.to);});
      let total=kept.reduce((sum,change)=>sum+change.to,0);
      while(total>cap+1e-8){
        const reducible=kept.filter(change=>change.to>=150).sort((a,b)=>b.to-a.to)[0];
        if(reducible){reducible.to-=50;total-=50;}
        else{const smallest=kept.filter(change=>change.to>0).sort((a,b)=>a.to-b.to)[0];if(!smallest)break;total-=smallest.to;smallest.to=0;}
      }
    });
    vegetableGroups.forEach(group=>{
      let total=group.reduce((sum,change)=>sum+change.to,0);
      while(total>200+1e-8){
        const largest=group.filter(change=>change.to>=100).sort((a,b)=>b.to-a.to)[0];
        if(!largest)break;
        const reduction=Math.min(50,largest.to);
        largest.to-=reduction;total-=reduction;
      }
    });
    changes.forEach(change=>{
      const item=meals.find(meal=>meal.id===change.mealId)?.items?.[change.itemIdx];
      if(item){const portion=getFoodUnitConfig(item);change.toDisplay=portion&&!isFruitItem(item)?formatFoodQuantity(item,change.to):Math.round(change.to)+' g';}
    });
    const changeByKey=new Map(changes.map(change=>[change.mealId+':'+change.itemIdx,change]));
    const calculateAfter=()=>{
      const totals={kcal:0,p:0,c:0,f:0,cl:0,g:0};[...mealMetricKeys,...mealCarbMetricKeys].forEach(key=>{totals[key]=0;});
      meals.forEach(meal=>meal.items.forEach((item,itemIdx)=>{
        const change=changeByKey.get(meal.id+':'+itemIdx);
        const base=Number(change?.solverBaseGrams)||Number(change?.from)||0;
        const scale=change&&base>0?change.to/base:1;
        ['kcal','p','c','f','cl','g'].forEach(key=>{totals[key]+=(Number(item[key])||0)*scale;});const mealKcalKey='mealKcal:'+meal.id,mealCarbsKey='mealCarbs:'+meal.id;if(Object.prototype.hasOwnProperty.call(totals,mealKcalKey))totals[mealKcalKey]+=(Number(item.kcal)||0)*scale;if(Object.prototype.hasOwnProperty.call(totals,mealCarbsKey))totals[mealCarbsKey]+=(Number(item.c)||0)*scale;
      }));
      return totals;
    };
    const scales=nutrientMetricScales(targets,before);keys.forEach(key=>{if(!Number.isFinite(scales[key]))scales[key]=Math.max(Math.abs(Number(solverTargets[key])||0),Math.abs(Number(fixed[key])||0),50);});
    const objective=after=>{
      let loss=0;
      keys.forEach(key=>{
        const residual=((Number(after[key])||0)-(Number(solverTargets[key])||0))/scales[key];
        loss+=residual*residual;
      });
      changes.forEach(change=>{
        const entry=selected.find(item=>item.mealId===change.mealId&&item.itemIdx===change.itemIdx);
        const mobility=Math.max(0.05,mobilityByEntry.get(entry)||0.5);
        const base=Number(change.solverBaseGrams)||Number(change.from)||0;
        const ratio=base>0?change.to/base:1;
        loss+=(0.035/mobility)*(ratio-1)*(ratio-1);
      });
      return loss;
    };
    // Refinamento após arredondar alimentos vendidos por unidade (ovo, pão etc.).
    // Testa um passo para cima/baixo e mantém apenas mudanças que melhoram o conjunto
    // kcal + P + C + G, sem ultrapassar os limites de mamão e iogurte.
    let after=calculateAfter();
    let bestLoss=objective(after);
    for(let pass=0;pass<24;pass++){
      let improved=false;
      for(const change of changes){
        const item=meals.find(meal=>meal.id===change.mealId)?.items?.[change.itemIdx];
        if(!item||(Number(change.solverBaseGrams)||change.from)<=0||change.isNewFood)continue;
        const portion=getFoodUnitConfig(item);
        const step=getAdjustmentStep(item);
        const current=change.to;
        let localBest=current,localLoss=bestLoss;
        for(const direction of [-1,1]){
          const candidate=current+direction*step;
          if(candidate<0||candidate>change.maxGrams)continue;
          if(isFruitItem(item)&&candidate>0&&candidate<100)continue;
          const isFruit=isFruitItem(item),isVegetable=isVegetableItem(item);
          if(isFruit||isVegetable){const cap=item.key==='mamao'?160:200;const total=changes.reduce((sum,other)=>{const otherItem=meals.find(meal=>meal.id===other.mealId)?.items?.[other.itemIdx];return sum+(otherItem&&((isFruit&&isFruitItem(otherItem)&&otherItem.key===item.key)||(isVegetable&&isVegetableItem(otherItem)&&otherItem.key===item.key))?(other===change?candidate:other.to):0);},0);if(total>cap+1e-8)continue;}
          const isYogurt=item.key==='iogurte'||/iogurte/i.test(item.name||'');
          if(isYogurt){
            const yogurtTotal=changes.reduce((sum,other)=>{
              const otherItem=meals.find(meal=>meal.id===other.mealId)?.items?.[other.itemIdx];
              return sum+(otherItem&&(otherItem.key==='iogurte'||/iogurte/i.test(otherItem.name||''))?(other===change?candidate:other.to):0);
            },0);
            if(yogurtTotal>170+1e-8)continue;
          }
          change.to=candidate;
          const candidateLoss=objective(calculateAfter());
          if(candidateLoss<localLoss-1e-12){localLoss=candidateLoss;localBest=candidate;}
        }
        change.to=localBest;
        if(localBest!==current){bestLoss=localLoss;improved=true;}
        change.toDisplay=portion&&!isFruitItem(item)?formatFoodQuantity(item,change.to):Math.round(change.to)+' g';
      }
      if(!improved)break;
    }
    after=calculateAfter();
    const deviations={kcal:after.kcal-targets.kcal,p:after.p-targets.p,c:after.c-targets.c,g:after.g-targets.g};
    return {dayId,before,after,targets,changes,settings,deviations,
      optimization:{method:'balanceamento simultâneo por composição nutricional e distribuição por refeição',metrics:['kcal','proteína','carboidratos','gorduras','calorias por refeição','carboidratos por refeição'],mealCalorieDistribution:{cafe:0.45,almoco:0.40,jantar:0.15},mealCarbDistribution:{cafe:0.45,almoco:0.40,jantar:0.15},
        source:'TACO/TBCA/USDA/rótulos cadastrados; composição aplicada por alimento antes do ajuste',
        proteinIncludesPlant:true,yogurtDailyLimitGrams:170,fruitAdjustmentStepGrams:50,fruitMinimumPositivePortionGrams:50,vegetableAdjustmentStepGrams:50,fruitDailyLimitGrams:200,vegetableDailyLimitGrams:200,lunchAnimalProteinLimitGrams:130,dinnerAnimalProteinLimitGrams:100,papayaDailyLimitGrams:160,maxFruitPortionsPerType:2,oatsBreakfastRangeGrams:[30,80],breakfastBreadAddedOnlyWhenNoCarbSource:true,
        fatSourcePreference:['oleaginosas e sementes','abacate','azeite'],
        note:'Calorias e carboidratos ajustáveis são distribuídos entre café da manhã (45%), almoço (40%) e jantar (15%), respeitando itens fixos. A aveia pode variar de 30 a 80 g no café; pão francês só é incluído quando não há outra fonte de carboidrato na refeição. Frutas têm no máximo duas porções por tipo e teto diário; vegetais também respeitam o teto por tipo.'}};
  }
  function renderSummary(macros) {
    const rows=[
      ['Proteína vegetal','proteinPlant','g'],['Proteína animal','proteinAnimal','g'],
      ['Carboidratos disponíveis','carbsAvailable','g'],['Fibras','fiber','g'],
      ['Gordura saturada','fatSaturated','g'],['Gordura monoinsaturada','fatMonounsaturated','g'],
      ['Gordura poli-insaturada','fatPolyunsaturated','g'],['Gordura trans','fatTrans','g'],
      ['Açúcares totais','sugarsTotal','g'],['Açúcares adicionados','sugarsAdded','g'],
      ['Sódio','sodium','mg'],['Colesterol','cholesterol','mg'],
      ['Cálcio','calcium','mg'],['Ferro','iron','mg'],['Magnésio','magnesium','mg'],
      ['Manganês','manganese','mg'],['Fósforo','phosphorus','mg'],['Potássio','potassium','mg'],
      ['Cobre','copper','mg'],['Zinco','zinc','mg'],['Retinol','retinol','µg'],
      ['Tiamina (B1)','thiamin','mg'],['Riboflavina (B2)','riboflavin','mg'],
      ['Niacina (B3)','niacin','mg'],['Vitamina B6','vitaminB6','mg'],
      ['Vitamina C','vitaminC','mg'],['Vitamina D','vitaminD','µg'],
      ['Vitamina E','vitaminE','mg'],['Folato','folate','µg'],['Vitamina B12','vitaminB12','µg']
    ];
    const details=macros?.nutritionDetails||{},coverage=macros?.nutritionCoverage||{};
    const warnings=macros?.nutritionWarnings||[];
    const warningHtml=warnings.length?'<div class="rounded-lg border border-amber-700/60 bg-amber-950/20 p-2 mb-3"><p class="text-[11px] font-bold text-amber-300">Alimentos que precisam de conferência ('+warnings.length+')</p>'+warnings.map(item=>'<p class="text-[10px] text-amber-100 mt-1">'+item.name+' — '+item.status+': '+item.source+'</p>').join('')+'</div>':'';
    const sources=macros?.nutritionSources||[];
    const sourceHtml=sources.length?'<div class="mt-3 border-t border-slate-800 pt-2"><p class="text-[10px] font-bold text-slate-300 mb-1">Referências usadas nos alimentos deste dia</p>'+sources.map(source=>'<p class="text-[9px] text-slate-500 mt-1">'+source+'</p>').join('')+'</div>':'';
    const cells=rows.map(([label,key,unit])=>{
      const value=details[key],c=coverage[key]||{known:0,total:0};
      const display=Number.isFinite(value)?value.toFixed(1).replace('.',',')+' '+unit:'ND';
      const sourceCount=c.total?c.known+'/'+c.total+' alimentos':'sem dados';
      return '<div class="rounded-lg bg-surface border border-slate-800 px-2.5 py-2"><p class="text-[10px] text-slate-400">'+label+'</p><p class="text-xs font-bold text-white">'+display+'</p><p class="text-[9px] text-slate-500">'+sourceCount+'</p></div>';
    }).join('');
    return '<details class="rounded-xl border border-slate-800 bg-surface p-3"><summary class="cursor-pointer text-xs font-bold text-sky-200">Detalhamento nutricional completo</summary><p class="text-[10px] text-slate-500 mt-2 mb-3">Totais dos nutrientes com dados disponíveis. ND significa não disponível; a contagem mostra quantos alimentos da dieta têm informação para cada nutriente. Proteína total continua incluindo todas as fontes.</p>'+warningHtml+'<div class="grid grid-cols-2 gap-2">'+cells+'</div>'+sourceHtml+'</details>';
  }

  // Enriquece os cardápios carregados; não altera quantidades nem metas.
  const state=getState();
  Object.values(state.mealsByDay||{}).forEach(meals=>(meals||[]).forEach(meal=>(meal.items||[]).forEach(applyVerifiedFoodComposition)));
  return {applyVerifiedFoodComposition,sumMacros,updateFoodGrams,buildMacroAdjustmentPreview,renderSummary,
    metadata:{version:'1.4.0',detailFields:DETAIL_FIELDS.slice(),sources:['TACO 4ª edição','TBCA/USP','USDA FoodData Central SR Legacy','rótulos oficiais'],
      missingValues:'null',proxyPolicy:'identificado como proxy; não tratado como análise laboratorial'}};
}

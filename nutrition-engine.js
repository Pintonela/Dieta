/* Motor nutricional e otimizador sequencial para o aplicativo Dieta.
 * Campos são expressos por 100 g de parte comestível na referência de origem.
 * Valores ausentes permanecem null; proxies são identificados explicitamente.
 */
export function installNutritionEngine(deps) {
  const {getState,getDayMeals,calcDayMacros,calculateMacroGramTargets,getFoodUnitConfig,formatFoodQuantity,originalSumMacros,nutritionReferences} = deps;
  const DETAIL_FIELDS = [
    'proteinAnimal','proteinPlant','carbsAvailable','fiber',
    'fatSaturated','fatMonounsaturated','fatPolyunsaturated','fatTrans',
    'sugarsTotal','sugarsAdded','sodium','cholesterol',
    'calcium','iron','magnesium','manganese','phosphorus','potassium','copper','zinc','retinol',
    'vitaminA','vitaminC','vitaminD','vitaminE','thiamin','riboflavin',
    'niacin','vitaminB6','folate','vitaminB12'
  ];
  const PLANT_KEYS = new Set(['abacate','abacaxi','tomate','morango','mamao','arroz','feijao','aveia','amendoim','uva','maca','nozes','legumes','chia','lentilha','graoDeBico','batataDoce','macarrao','pastaAmendoim','paoIntegral','castanhaCaju','amendoas','castanhaPara']);
  const ANIMAL_KEYS = new Set(['frango','ovo','iogurte','whey','tilapia','atumAgua','patinhoMoido','leiteDesnatado']);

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
    const key=String(item?.key||''), name=String(item?.name||'');
    const refs=nutritionReferences, brands=refs.BRAND_FOODS;
    const brandRef=/quaker/i.test(name)?brands.quaker_aveia
      :/dark\s*lab/i.test(name)?brands.darklab_whey
      :key==='whey'&&/whey protein/i.test(name)?{...brands.darklab_whey,source:brands.darklab_whey.source+' (proxy: marca e sabor não identificados no nome do alimento)'}
      :/fazenda\s*bela\s*vista/i.test(name)?brands.fazenda_iogurte
      :/lindt/i.test(name)?brands.lindt_70:null;
    if(brandRef){
      item.nutritionResolvedKey=/aveia|quaker/i.test(name)?'aveia':/iogurte/i.test(name)?'iogurte':/lindt/i.test(name)?'chocolate':key;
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
    if(!item||!Number.isFinite(newGrams)||newGrams<0||!Number.isFinite(previousGrams)||previousGrams<=0)return false;
    const factor=newGrams/previousGrams;
    ['kcal','p','c','f','cl','g'].forEach(key=>{item[key]=(Number(item[key])||0)*factor;});
    if(item.nutritionProfile)Object.keys(item.nutritionProfile).forEach(key=>{
      if(Number.isFinite(item.nutritionProfile[key]))item.nutritionProfile[key]*=factor;
    });
    item.grams=newGrams; item.qty=formatFoodQuantity(item,newGrams);
    if(state.macroDietBaseByDay)delete state.macroDietBaseByDay[dayId];
    return true;
  }
  function runSequentialStages(variables,targets,keys,fixed) {
    const mobility=variables.map(v=>Number.isFinite(v.mobility)?v.mobility:Math.sqrt(v.priority?1:0.35));
    // z is the weighted coordinate; the applied scale is sqrt(mobility) * z.
    const z=mobility.map(value=>1/value);
    const basis=[];
    keys.forEach(key=>{
      const denominator=Math.max(Number(targets[key])||0,1);
      const row=variables.map((variable,i)=>
        variable.items.reduce((sum,entry)=>sum+(Number(entry.item[key])||0),0)*mobility[i]/denominator
      );
      const target=(Number(targets[key])||0)-(Number(fixed[key])||0);
      let projected=row.slice();
      basis.forEach(vector=>{
        const dot=projected.reduce((sum,value,i)=>sum+value*vector[i],0);
        projected=projected.map((value,i)=>value-dot*vector[i]);
      });
      const normSquared=projected.reduce((sum,value)=>sum+value*value,0);
      if(normSquared>1e-12){
        const current=row.reduce((sum,value,i)=>sum+value*z[i],0);
        const step=(target/denominator-current)/normSquared;
        let fraction=1;
        for(let i=0;i<z.length;i++){
          const delta=step*projected[i];
          if(delta>0)fraction=Math.min(fraction,((variables[i].maxScale??50)/mobility[i]-z[i])/delta);
          else if(delta<0)fraction=Math.min(fraction,(0-z[i])/delta);
        }
        fraction=Math.max(0,Math.min(1,fraction));
        for(let i=0;i<z.length;i++)z[i]+=fraction*step*projected[i];
        const length=Math.sqrt(normSquared);
        basis.push(projected.map(value=>value/length));
      }
    });
    return z.map((value,i)=>Math.max(0,Math.min(variables[i].maxScale??50,mobility[i]*value)));
  }
  function buildMacroAdjustmentPreview(dayId,settings,sourceMeals=null) {
    const state=getState();
    const meals=JSON.parse(JSON.stringify(sourceMeals||state.macroDietBaseByDay?.[dayId]||getDayMeals(dayId)));
    meals.forEach(meal=>(meal.items||[]).forEach(applyVerifiedFoodComposition));
    const missingFoods=meals.flatMap(meal=>(meal.items||[]).filter(item=>Number(item.grams)>0&&item.key!=='refeed'&&item.nutritionMissing).map(item=>item.name||item.key||'Alimento sem nome'));
    if(missingFoods.length)return {error:'Não é possível ajustar os macros com segurança: faltam referências nutricionais para '+missingFoods.join(', ')+'. Revise o alimento ou cadastre uma fonte antes de aplicar o ajuste.',unverifiedFoods:missingFoods};
    const before=calcDayMacros(meals),targets=calculateMacroGramTargets(settings);
    if(targets.valid===false||!Number.isFinite(targets.g)||targets.g<0)return {error:'A soma das metas de proteína, carboidratos e gorduras ultrapassa as calorias disponíveis para este dia.'};
    const priorityKeys=new Set(state.priorityFoodsByDay?.[dayId]||[]),selected=[],fixedEntries=[];
    meals.forEach(meal=>meal.items.forEach((item,itemIdx)=>{
      const entry={mealId:meal.id,itemIdx,item,priority:priorityKeys.has(meal.id+':'+itemIdx)};
      if(Number(item.grams)>0&&item.key!=='refeed')selected.push(entry);else fixedEntries.push(entry);
    }));
    if(!selected.length)return {error:'Não há alimentos com quantidade em gramas para ajustar neste dia.'};
    const keys=['p','c','g','kcal'],fixed={};
    keys.forEach(key=>{fixed[key]=fixedEntries.reduce((sum,entry)=>sum+(Number(entry.item[key])||0),0);});
    for(const key of keys)if(fixed[key]>(Number(targets[key])||0)+0.05){
      const label=key==='kcal'?'calorias':key==='p'?'proteína':key==='c'?'carboidratos':'gorduras';
      return {error:'A meta de '+label+' é menor que a quantidade fixa de um item sem porção ajustável. Revise a meta ou o alimento fixo.'};
    }
    const variables=[];
    const riceBeanGroup={items:[],priority:false,mobility:0.55,maxScale:50};
    const yogurtGroup={items:[],priority:false,mobility:0.2,maxScale:50};
    const nutKeys=new Set(['amendoim','nozes','pastaAmendoim','castanhaCaju','amendoas','castanhaPara','chia']);
    selected.forEach(entry=>{
      const key=String(entry.item.key||'');
      if(key==='arroz'||key==='feijao'){
        riceBeanGroup.items.push(entry); riceBeanGroup.priority=riceBeanGroup.priority||entry.priority;
      } else if(key==='iogurte'||/iogurte/i.test(entry.item.name||'')){
        yogurtGroup.items.push(entry);
      } else {
        // Aumentos de gordura devem recair primeiro em oleaginosas/sementes,
        // depois em abacate e, por último, azeite. Prioridades manuais continuam valendo.
        const proteinKeys=new Set(['whey','ovo','frango','tilapia','atumAgua','patinhoMoido','leiteDesnatado']);
        const carbKeys=new Set(['arroz','feijao','aveia','lentilha','graoDeBico','batataDoce','macarrao','paoIntegral']);
        const fruitKeys=new Set(['abacaxi','morango','mamao','uva','maca']);
        const mobility=entry.priority?2.8
          :proteinKeys.has(key)?2.5
          :carbKeys.has(key)?2.1
          :nutKeys.has(key)?1.9
          :key==='abacate'?1.35
          :key==='azeite'?1.0
          :fruitKeys.has(key)?0.18:0.35;
        variables.push({items:[entry],priority:entry.priority,mobility,maxScale:50});
      }
    });
    if(riceBeanGroup.items.length)variables.push(riceBeanGroup);
    if(yogurtGroup.items.length){
      const totalYogurtGrams=yogurtGroup.items.reduce((sum,entry)=>sum+(Number(entry.item.grams)||0),0);
      yogurtGroup.maxScale=totalYogurtGrams>0?170/totalYogurtGrams:1;
      variables.push(yogurtGroup);
    }
    const variableScales=runSequentialStages(variables,targets,keys,fixed);
    const scaleByEntry=new Map();
    variables.forEach((variable,index)=>variable.items.forEach(entry=>scaleByEntry.set(entry,variableScales[index])));
    const changes=selected.map(entry=>{
      const quantityScale=scaleByEntry.get(entry) ?? 1;
      let raw=Math.max(0,(Number(entry.item.grams)||0)*quantityScale);
      if(entry.item.key==='mamao')raw=Math.min(raw,160);
      const portion=getFoodUnitConfig(entry.item),finalGrams=portion?Math.max(0,Math.round(raw/portion.grams))*portion.grams:raw;
      return {mealId:entry.mealId,itemIdx:entry.itemIdx,name:entry.item.name,isRefeed:false,
        from:Number(entry.item.grams)||0,to:finalGrams,unitLabel:portion?.label||null,
        fromDisplay:portion?formatFoodQuantity(entry.item,entry.item.grams):null,
        toDisplay:portion?formatFoodQuantity(entry.item,finalGrams):null};
    });
    // Correção final: se o arredondamento/solução deixar proteína acima da meta,
    // reduz primeiro fontes proteicas animais; depois outras fontes proteicas ajustáveis.
    const calculateAfter=()=>{
      const totals={kcal:0,p:0,c:0,f:0,cl:0,g:0};
      meals.forEach(meal=>meal.items.forEach((item,itemIdx)=>{
        const change=changes.find(entry=>entry.mealId===meal.id&&entry.itemIdx===itemIdx);
        const scale=change&&change.from>0?change.to/change.from:1;
        ['kcal','p','c','f','cl','g'].forEach(key=>{totals[key]+=(Number(item[key])||0)*scale;});
      }));
      return totals;
    };
    let after=calculateAfter();
    if(after.p>targets.p+0.25){
      const animalKeys=new Set(['whey','ovo','frango','tilapia','atumAgua','patinhoMoido','leiteDesnatado']);
      const proteinCandidates=changes.filter(change=>{
        const item=meals.find(meal=>meal.id===change.mealId)?.items?.[change.itemIdx];
        return item&&change.to>0&&(Number(item.p)||0)>0;
      }).sort((a,b)=>{
        const ia=meals.find(meal=>meal.id===a.mealId)?.items?.[a.itemIdx];
        const ib=meals.find(meal=>meal.id===b.mealId)?.items?.[b.itemIdx];
        return Number(animalKeys.has(ib?.key))-Number(animalKeys.has(ia?.key));
      });
      for(const change of proteinCandidates){
        if(after.p<=targets.p+0.1)break;
        const item=meals.find(meal=>meal.id===change.mealId)?.items?.[change.itemIdx];
        const proteinPerGram=(Number(item?.p)||0)/Math.max(1,Number(change.from)||1);
        if(proteinPerGram<=0)continue;
        const reduction=Math.min(change.to,(after.p-targets.p)/proteinPerGram);
        const portion=getFoodUnitConfig(item);
        const proposed=Math.max(0,change.to-reduction);
        change.to=portion?Math.max(0,Math.round(proposed/portion.grams))*portion.grams:proposed;
        change.toDisplay=portion?formatFoodQuantity(item,change.to):null;
        after=calculateAfter();
      }
    }
    const deviations={kcal:after.kcal-targets.kcal,p:after.p-targets.p,c:after.c-targets.c,g:after.g-targets.g};
    return {dayId,before,after,targets,changes,settings,deviations,
      optimization:{method:'sequencial',phaseOrder:['proteína','carboidratos','gorduras','energia'],
        proteinIncludesPlant:true,yogurtDailyLimitGrams:170,fatSourcePreference:['oleaginosas e sementes','abacate','azeite'],
        note:'Iogurte limitado a 170 g no total do dia; aumentos de gordura priorizam oleaginosas e sementes, depois abacate e azeite. A precisão depende dos alimentos e limites disponíveis.'}};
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
    metadata:{version:'1.3.1',detailFields:DETAIL_FIELDS.slice(),sources:['TACO 4ª edição','TBCA/USP','USDA FoodData Central SR Legacy','rótulos oficiais'],
      missingValues:'null',proxyPolicy:'identificado como proxy; não tratado como análise laboratorial'}};
}

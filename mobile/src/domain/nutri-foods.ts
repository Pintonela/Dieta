/** Alimentos que o rascunho pode usar e leitura das preferências e restrições escritas pela pessoa. */
import { composedFood } from './engine.ts';
import { TACO_FOODS, TBCA_FOODS, USDA_FOODS } from './food-tables.mjs';
import type { CoreFood } from './nutri-core.mjs';

/** Mesmos nomes de ORBE_NUTRI_FOOD_LABELS no site (conferido em teste). */
export const FOOD_LABELS: Record<string, string> = {
  abacate: 'Abacate', abacaxi: 'Abacaxi', tomate: 'Tomate', morango: 'Morango', mamao: 'Mamão',
  frango: 'Peito de frango grelhado', arroz: 'Arroz cozido', feijao: 'Feijão carioca cozido', aveia: 'Aveia em flocos',
  azeite: 'Azeite de oliva', amendoim: 'Amendoim torrado', uva: 'Uva Rubi', maca: 'Maçã Fuji', nozes: 'Nozes',
  ovo: 'Ovo cozido', legumes: 'Legumes cozidos', pao_frances: 'Pão francês', chia: 'Chia', gergelim: 'Gergelim', sardinha: 'Sardinha em lata', pacoca: 'Paçoca', goiabada: 'Goiabada cascão', pipoca: 'Pipoca sem sal',
  lentilha: 'Lentilha cozida', graoDeBico: 'Grão-de-bico cozido', batataDoce: 'Batata-doce cozida',
  macarrao: 'Macarrão cozido', tilapia: 'Tilápia cozida', atumAgua: 'Atum em água', patinhoMoido: 'Patinho moído',
  pastaAmendoim: 'Pasta de amendoim', paoIntegral: 'Pão integral', leiteDesnatado: 'Leite desnatado',
  castanhaCaju: 'Castanha de caju', amendoas: 'Amêndoas', castanhaPara: 'Castanha-do-pará',
  whey: 'Dark Lab 100% Whey Chocolate', iogurte: 'Fazenda Bela Vista Iogurte Natural Desnatado', chocolate: 'Lindt Excellence 70% cacau',
  banana: 'Banana prata', laranja: 'Laranja-pera', pera: 'Pera', melancia: 'Melancia',
  brocolis: 'Brócolis cozido', cenoura: 'Cenoura cozida', abobrinha: 'Abobrinha cozida', alface: 'Alface', couve: 'Couve',
  tofu: 'Tofu', proteinaSoja: 'Proteína de soja texturizada (seca)', glutenTrigo: 'Glúten de trigo em pó, para seitan', proteinaVegetal: 'Proteína vegetal em pó',
  cuscuz: 'Cuscuz de milho', patinho: 'Patinho grelhado', lomboPorco: 'Lombo de porco assado',
};

let catalog: CoreFood[] | null = null;
export const exactFood = (food: { key?: unknown; nutritionVerified?: unknown; nutritionSource?: unknown }) => Boolean(food.nutritionSource && (food.nutritionVerified || food.key === 'leiteDesnatado' || (food.key === 'ovo' && /TACO.*ovo inteiro cozido/.test(String(food.nutritionSource)))));
/** Igual ao catálogo do site: só entra alimento com referência exata. Valores aproximados (legumes) ficam de fora.
 * O ovo entra porque a referência da TACO é a do ovo cozido, e é assim que ele aparece aqui; a ressalva da tabela é para o ovo grelhado.
 * O leite desnatado entra com a referência do USDA: proteína e carboidrato quase não mudam entre países; a fonte aparece para a pessoa. */
export function foodCatalog() {
  catalog ??= [...Object.keys(TACO_FOODS), ...Object.keys(TBCA_FOODS), ...Object.keys(USDA_FOODS), 'whey', 'iogurte', 'chocolate'].flatMap((key) => {
    const name = FOOD_LABELS[key] ?? key;
    const food = composedFood({ key, name }, 100);
    if (!food || !exactFood(food)) return [];
    const value = (field: string) => Number(food[field]) || 0;
    return [{ key, name, source: String(food.nutritionSource), per100: { kcal: value('kcal'), p: value('p'), c: value('c'), g: value('g') } }];
  });
  return catalog;
}

export const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const BEEF = ['patinhoMoido', 'patinho'];
const MEAT = ['frango', ...BEEF, 'lomboPorco'];
const FISH = ['tilapia', 'atumAgua', 'sardinha'];
const DAIRY = ['iogurte', 'whey', 'leiteDesnatado', 'chocolate', 'chocolateAoLeite', 'biscoitoChocolate', 'crackerQueijo', 'queijo', 'coalhada'];
const WHEAT = ['glutenTrigo', 'pao_frances', 'paoIntegral', 'macarrao', 'aveia', 'biscoitoChocolate', 'crackerQueijo'];
const PEANUT = ['amendoim', 'pastaAmendoim', 'pacoca'];
const NUTS = ['nozes', 'castanhaCaju', 'amendoas', 'castanhaPara'];
const CHOCOLATES = ['chocolate', 'chocolateAoLeite', 'biscoitoChocolate'];
const SWEETS = [...CHOCOLATES, 'pacoca', 'goiabada'];
const SOY_FOODS = ['tofu', 'proteinaSoja'];
const SOY = [...SOY_FOODS, 'proteinaVegetal', 'whey', 'pao_frances', 'paoIntegral', 'pipoca', ...CHOCOLATES, 'crackerQueijo'];
/** Só aparecem nas trocas prontas, e não na dieta montada. */
const MORE_FRUITS = ['melao', 'kiwi', 'tangerina', 'manga', 'ameixa'];
const FRUITS = ['banana', 'laranja', 'pera', 'melancia', 'abacaxi', 'morango', 'mamao', 'uva', 'maca', 'abacate', 'goiabada', ...MORE_FRUITS];
const LEAVES = ['alface', 'couve'];
const VEGETABLES = ['tomate', 'brocolis', 'cenoura', 'abobrinha', ...LEAVES, 'legumes'];
const BEANS = ['feijao', 'lentilha', 'graoDeBico', 'ervilha'];

/**
 * Expressões que o código entende por inteiro e os alimentos que cada uma alcança.
 * Fora desta lista não há palpite. Em dúvida, a lista exclui a mais, e não a menos.
 * `wanted` diz o que a mesma palavra quer dizer como preferência, quando é menos do que ela exclui.
 */
const VOCABULARY: [phrases: string, keys: string[], wanted?: string[]][] = [
  ['lactose|leite|leite de vaca|proteina do leite|aplv|laticinio|laticinios|lacteos|derivados do leite|derivados|queijo|caseina', DAIRY, ['leiteDesnatado', 'iogurte']],
  ['iogurte|iogurtes', ['iogurte']], ['whey|whey protein|proteina do soro', ['whey']],
  ['gluten|doenca celiaca|celiaca|celiaco|trigo|cevada|centeio', WHEAT], ['aveia', ['aveia']],
  ['pao|paes', ['pao_frances', 'paoIntegral']], ['pao frances', ['pao_frances']], ['pao integral', ['paoIntegral']], ['macarrao|massa|massas', ['macarrao']],
  ['ovo|ovos|clara de ovo|gema', ['ovo', 'macarrao', 'biscoitoChocolate'], ['ovo']], ['soja|lecitina de soja', SOY, SOY_FOODS], ['tofu', ['tofu']], ['seitan|gluten de trigo', ['glutenTrigo']],
  ['proteina de soja|proteina de soja texturizada|proteina texturizada|carne de soja|pts', ['proteinaSoja']], ['proteina vegetal|proteina vegetal em po|proteina vegana|proteina de ervilha|whey vegano|whey vegetal', ['proteinaVegetal']],
  ['amendoim|amendoins|pasta de amendoim', PEANUT, ['amendoim', 'pastaAmendoim']],
  ['nozes|noz|castanha|castanhas|oleaginosa|oleaginosas|frutos secos', [...NUTS, ...PEANUT, 'chocolate', 'chocolateAoLeite'], NUTS],
  ['castanha de caju', ['castanhaCaju']], ['castanha do para', ['castanhaPara']], ['amendoa|amendoas', ['amendoas']],
  ['gergelim|tahine', ['gergelim', 'pao_frances', 'paoIntegral'], ['gergelim']], ['sementes', ['chia', 'gergelim', 'linhaca', 'pao_frances', 'paoIntegral'], ['chia', 'gergelim']], ['linhaca', ['linhaca'], []], ['sardinha|sardinhas', ['sardinha']], ['chia', ['chia']],
  ['peixe|peixes', FISH], ['frutos do mar|crustaceo|crustaceos|camarao|camaroes|marisco|mariscos', FISH, []], ['tilapia', ['tilapia']], ['atum', ['atumAgua']],
  ['frango|peito de frango|ave|aves', ['frango']], ['carne vermelha', [...BEEF, 'lomboPorco'], ['patinho', 'lomboPorco']], ['carne bovina|carne de boi|patinho|patinho moido|carne moida', BEEF, ['patinho']],
  ['milho', ['cuscuz', 'pipoca']], ['cuscuz', ['cuscuz']], ['pipoca', ['pipoca']], ['pacoca|pacocas|pacoquinha', ['pacoca']], ['goiabada|goiaba', ['goiabada']],
  ['carne|carnes', [...MEAT, ...FISH], ['frango', 'patinho', 'lomboPorco']], ['carne de porco|porco|carne suina|lombo|lombo de porco', ['lomboPorco']],
  ['vegetariano|vegetariana|ovolactovegetariano|ovolactovegetariana', [...MEAT, ...FISH]], ['vegano|vegana|vegetariano estrito|vegetariana estrita', [...MEAT, ...FISH, ...DAIRY, 'ovo', 'macarrao', 'paoIntegral']],
  ['chocolate|chocolates|cacau', [...CHOCOLATES, 'whey'], ['chocolate']], ['doce|doces', SWEETS],
  ['fruta|frutas', FRUITS, FRUITS.filter((key) => key !== 'goiabada' && !MORE_FRUITS.includes(key))], ['abacaxi', ['abacaxi']], ['morango|morangos', ['morango']], ['mamao', ['mamao']], ['uva|uvas', ['uva']], ['maca|macas', ['maca']], ['abacate|abacates', ['abacate']],
  ['tomate|tomates', ['tomate']], ['legumes', ['tomate', 'brocolis', 'cenoura', 'abobrinha', 'legumes'], ['brocolis', 'cenoura', 'abobrinha']], ['verdura|verduras|folhas|salada|saladas', VEGETABLES, LEAVES], ['vegetal|vegetais|hortalica|hortalicas', VEGETABLES],
  ['brocolis|brocoli', ['brocolis', 'legumes'], ['brocolis']], ['cenoura|cenouras', ['cenoura', 'legumes'], ['cenoura']], ['abobrinha|abobrinhas', ['abobrinha']], ['alface', ['alface']], ['couve|couve manteiga', ['couve']],
  ['banana|bananas', ['banana']], ['laranja|laranjas', ['laranja']], ['pera|peras', ['pera']], ['melancia|melancias', ['melancia']], ['azeite|azeite de oliva', ['azeite']],
  ['arroz', ['arroz']], ['feijao|feijoes', ['feijao']], ['lentilha|lentilhas', ['lentilha']], ['grao de bico', ['graoDeBico']], ['leguminosa|leguminosas', [...BEANS, ...PEANUT, ...SOY_FOODS, 'proteinaVegetal'], BEANS.filter((key) => key !== 'ervilha')],
  ['batata doce', ['batataDoce']], ['batata|batatas|batata inglesa', ['batata', 'batataDoce'], []], ['tapioca|mandioca|aipim|macaxeira', ['tapioca'], []], ['ervilha|ervilhas', ['ervilha'], []],
  ['melao', ['melao'], []], ['kiwi|kiwis', ['kiwi'], []], ['tangerina|tangerinas|mexerica|bergamota', ['tangerina'], []], ['manga|mangas', ['manga'], []], ['ameixa|ameixas', ['ameixa'], []],
];
const KNOWN = new Map(VOCABULARY.flatMap(([phrases, keys, wanted = keys]) => phrases.split('|').map((phrase) => [phrase, { keys, wanted }] as const)));

const NONE = /^(nao|nada|nenhum|nenhuma|nenhuma restricao|sem restricao|sem restricoes|nao tenho|nao tenho (?:restricao|restricoes)(?: alimentar| alimentares)?|nao ha|nenhuma alergia|sem alergias?)$/;
const NEGATIVE = /^(?:eu )?(?:(?:tenho |com )?(?:alergia|alergica|alergico|intolerancia|intolerante|restricao)(?: (?:grave|severa|severo|leve|moderada|forte))?(?: (?:a|ao|aos|as|de|com|por|para))?|sou alergic[oa] (?:a|ao|aos|as)|sou intolerante (?:a|ao)|nao (?:posso comer|posso|como|tomo|bebo|consumo|gosto de|gosto|quero|tolero)|evito|evitar|sem|detesto|odeio|zero) (?=\S)/;
const POSITIVE = /^(?:eu )?(?:gosto(?: muito)? de|prefiro|adoro|amo|quero|costumo comer|mais) (?=\S)/;
/** Título de lista, como em "Alergias: leite". */
const HEADING = /^(?:tenho )?(?:alergias?|intolerancias?|restricao|restricoes|nao como|evito|evitar|nao gosto)(?: a| ao| de)?$/;
/** Quem escreve isto está falando do que não come, mesmo no campo de preferências. */
const ALWAYS_EXCLUDES = /vegan|vegetarian|celiac|gluten|lactose|aplv|caseina|proteina do leite/;
/** Condição de saúde interrompe o rascunho, mesmo escrita como preferência: a dieta por regras não foi feita para ela. */
const HEALTH = /gravid|gestan|amament|lactante|renal|\brins?\b|hepatic|figado|hipertens|pressao alta|colesterol|acido urico|\bgota\b|bariatric|anorex|bulimi|transtorno|compulsao|remedio|medicament/;
const FILLER = /^(?:sou|tenho|comer|a|o|as|os|de) (?=\S)/;

/** Separa a frase em pedaços e diz se cada um nega o alimento. A negação vale até um "gosto de" ou o fim da frase. */
function readPhrases(text: string, startsNegative: boolean) {
  return normalize(text).replace(/-/g, ' ').split(/[.;\n!?]+/).flatMap((sentence) => {
    let negative = startsNegative;
    return sentence.split(/[,/()+:]+|\s(?:e|ou|nem|mas)\s/).flatMap((piece) => {
      let phrase = piece.replace(/\s+/g, ' ').trim();
      if (!phrase) return [];
      if (HEADING.test(phrase)) {
        negative = true;
        return [];
      }
      const wasNegative = NEGATIVE.test(phrase);
      if (wasNegative) negative = true;
      // Numa restrição, "gosto de" fica no texto: a frase não é reconhecida e o rascunho para.
      else if (!startsNegative && POSITIVE.test(phrase)) negative = false;
      const original = phrase;
      phrase = phrase.replace(NEGATIVE, '');
      if (!startsNegative) phrase = phrase.replace(POSITIVE, '');
      phrase = phrase.replace(FILLER, '');
      return [{ original, phrase, negative }];
    });
  });
}

/** Soja na restrição e nenhuma outra razão para tirar a proteína vegetal em pó: só uma de ervilha, com "sem soja" no rótulo, serve. */
export function onlySoyBlocksPowder(restrictions: string, preferences: string) {
  const blocking = [...readPhrases(restrictions, true), ...readPhrases(preferences, false)].filter(({ phrase, negative }) => negative && KNOWN.get(phrase)?.keys.some((key) => key === 'proteinaVegetal' || key === 'ervilha'));
  return blocking.length > 0 && blocking.every(({ phrase }) => KNOWN.get(phrase)!.keys === SOY);
}
/** Nome que aparece na dieta e nas compras de quem não pode com soja. */
export const PEA_POWDER = 'Proteína de ervilha em pó, sem soja';

export type FoodRules = { excluded: Set<string>; preferred: { text: string; keys: string[] }[]; unknown: string[]; ignored: string[] };

/**
 * `unknown` são restrições não entendidas: o rascunho não pode ser montado com elas.
 * `ignored` são preferências não entendidas: não oferecem risco, mas a tela avisa.
 */
export function readFoodRules(restrictions: string, preferences: string): FoodRules {
  const rules: FoodRules = { excluded: new Set(), preferred: [], unknown: [], ignored: [] };
  for (const { original, phrase, negative } of [...readPhrases(restrictions, true), ...readPhrases(preferences, false)]) {
    if (NONE.test(original)) continue;
    const known = KNOWN.get(phrase);
    // Preferência que fala de alergia, saúde ou proibição é tratada como restrição.
    const risky = negative || ALWAYS_EXCLUDES.test(phrase) || HEALTH.test(phrase) || /alerg|intoler|nao |sem |evit|doenca|diabet|restri|menos |exceto|nunca|faz mal|passo mal/.test(`${original} `);
    if (!known || (!risky && !known.wanted.length)) (risky ? rules.unknown : rules.ignored).push(original);
    else if (risky) known.keys.forEach((key) => rules.excluded.add(key));
    else rules.preferred.push({ text: phrase, keys: known.wanted });
  }
  return rules;
}

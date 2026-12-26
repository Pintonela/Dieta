/** Cópia das opções de SUBSTITUTIONS_DATA do site; um teste acusa qualquer diferença. */
export type SwapOption = { name: string; qty: string; grams: number; kcal: number; g: number; c: number; f: number; cl: number; p: number };

export const SWAPS: { matchKey: string; options: SwapOption[] }[] = [
  { matchKey: 'morango', options: [
    { name: 'Melancia', qty: '90 g', grams: 90, kcal: 27, g: 0.14, c: 6.8, f: 0.4, cl: 6.4, p: 0.55 },
    { name: 'Melão', qty: '85 g', grams: 85, kcal: 29, g: 0.16, c: 6.94, f: 0.8, cl: 6.14, p: 0.71 },
    { name: 'Kiwi', qty: '45 g', grams: 45, kcal: 27, g: 0.23, c: 6.6, f: 1.4, cl: 5.2, p: 0.51 },
  ] },
  { matchKey: 'abacaxi', options: [
    { name: 'Pera', qty: '65 g', grams: 65, kcal: 37, g: 0.09, c: 9.89, f: 2, cl: 7.89, p: 0.23 },
    { name: 'Laranja', qty: '80 g', grams: 80, kcal: 38, g: 0.1, c: 9.4, f: 1.9, cl: 7.5, p: 0.75 },
    { name: 'Tangerina', qty: '75 g', grams: 75, kcal: 40, g: 0.23, c: 10, f: 1.4, cl: 8.6, p: 0.61 },
  ] },
  { matchKey: 'uva', options: [
    { name: 'Banana prata', qty: '60 g', grams: 60, kcal: 54, g: 0.2, c: 13.7, f: 1.6, cl: 12.1, p: 0.65 },
    { name: 'Manga', qty: '90 g', grams: 90, kcal: 54, g: 0.34, c: 13.5, f: 1.4, cl: 12.1, p: 0.74 },
  ] },
  { matchKey: 'maca', options: [
    { name: 'Pera', qty: '90 g', grams: 90, kcal: 51, g: 0.13, c: 13.7, f: 2.8, cl: 10.9, p: 0.32 },
    { name: 'Goiaba', qty: '80 g', grams: 80, kcal: 54, g: 0.76, c: 11.46, f: 4.3, cl: 7.16, p: 2.04 },
    { name: 'Ameixa', qty: '110 g', grams: 110, kcal: 51, g: 0.31, c: 12.56, f: 1.5, cl: 11.06, p: 0.77 },
  ] },
  { matchKey: 'mamao', options: [
    { name: 'Banana prata', qty: '75 g', grams: 75, kcal: 67, g: 0.25, c: 17.13, f: 2, cl: 15.13, p: 0.82 },
    { name: 'Manga', qty: '110 g', grams: 110, kcal: 66, g: 0.42, c: 16.5, f: 1.8, cl: 14.7, p: 0.9 },
    { name: 'Melão', qty: '190 g', grams: 190, kcal: 65, g: 0.36, c: 15.5, f: 1.7, cl: 13.8, p: 1.6 },
  ] },
  { matchKey: 'aveia', options: [
    { name: 'Pão integral (2 fatias)', qty: '60 g', grams: 60, kcal: 152, g: 2.1, c: 25.8, f: 3.6, cl: 22.2, p: 6.2 },
    { name: 'Pão francês (1 unid.)', qty: '50 g', grams: 50, kcal: 150, g: 1.55, c: 29.3, f: 1.2, cl: 28.1, p: 4 },
    { name: 'Tapioca (goma hidratada)', qty: '45 g', grams: 45, kcal: 155, g: 0.05, c: 38, f: 0.5, cl: 37.5, p: 0.1 },
  ] },
  { matchKey: 'arroz', options: [
    { name: 'Batata inglesa cozida', qty: '150 g', grams: 150, kcal: 131, g: 0.15, c: 30, f: 2.7, cl: 27.3, p: 2.85 },
    { name: 'Batata-doce cozida', qty: '140 g', grams: 140, kcal: 126, g: 0.14, c: 29.1, f: 4.2, cl: 24.9, p: 2.24 },
    { name: 'Macarrão cozido', qty: '95 g', grams: 95, kcal: 134, g: 0.9, c: 26.6, f: 1.4, cl: 25.2, p: 4.8 },
  ] },
  { matchKey: 'feijao', options: [
    { name: 'Lentilha cozida', qty: '65 g', grams: 65, kcal: 75, g: 0.25, c: 13, f: 5.1, cl: 7.9, p: 5.85 },
    { name: 'Grão-de-bico cozido', qty: '50 g', grams: 50, kcal: 82, g: 1.3, c: 13.7, f: 3.8, cl: 9.9, p: 4.45 },
    { name: 'Ervilha cozida', qty: '90 g', grams: 90, kcal: 76, g: 0.2, c: 13.9, f: 4.9, cl: 9, p: 4.86 },
  ] },
  { matchKey: 'frango', options: [
    { name: 'Patinho moído magro', qty: '105 g', grams: 105, kcal: 200, g: 7.7, c: 0, f: 0, cl: 0, p: 29.8 },
    { name: 'Tilápia / Pescada grelhada', qty: '130 g', grams: 130, kcal: 166, g: 3.4, c: 0, f: 0, cl: 0, p: 33.8 },
    { name: 'Lombo suíno magro', qty: '95 g', grams: 95, kcal: 199, g: 8.5, c: 0, f: 0, cl: 0, p: 28.5 },
  ] },
  { matchKey: 'whey', options: [
    { name: 'Claras de ovo (4 unid.)', qty: '120 g', grams: 120, kcal: 62, g: 0.2, c: 0.88, f: 0, cl: 0.88, p: 13.08 },
    { name: 'Frango desfiado', qty: '45 g', grams: 45, kcal: 74, g: 1.6, c: 0, f: 0, cl: 0, p: 13.95 },
    { name: 'Atum em água', qty: '55 g', grams: 55, kcal: 64, g: 0.45, c: 0, f: 0, cl: 0, p: 14 },
  ] },
  { matchKey: 'ovo', options: [
    { name: 'Queijo minas frescal', qty: '60 g', grams: 60, kcal: 158, g: 12.1, c: 1.9, f: 0, cl: 1.9, p: 10.4 },
    { name: 'Frango (45 g) + azeite (5 g)', qty: '50 g', grams: 50, kcal: 133, g: 8.4, c: 0, f: 0, cl: 0, p: 13.3 },
  ] },
  { matchKey: 'iogurte', options: [
    { name: 'Leite desnatado', qty: '200 ml', grams: 200, kcal: 68, g: 0.2, c: 10, f: 0, cl: 10, p: 6.8 },
    { name: 'Coalhada desnatada', qty: '170 g', grams: 170, kcal: 74, g: 0.3, c: 11.2, f: 0, cl: 11.2, p: 6.5 },
  ] },
  { matchKey: 'abacate', options: [
    { name: 'Azeite extra-virgem', qty: '6 g', grams: 6, kcal: 53, g: 6, c: 0, f: 0, cl: 0, p: 0 },
    { name: 'Pasta de amendoim', qty: '10 g', grams: 10, kcal: 60, g: 5, c: 2, f: 0.6, cl: 1.4, p: 2.5 },
  ] },
  { matchKey: 'amendoim', options: [
    { name: 'Castanha-do-pará (2 unid.)', qty: '8 g', grams: 8, kcal: 53, g: 5.3, c: 1, f: 0.6, cl: 0.4, p: 1.15 },
    { name: 'Amêndoas torradas', qty: '10 g', grams: 10, kcal: 58, g: 5, c: 2.2, f: 1.2, cl: 1, p: 2.1 },
    { name: 'Nozes sem casca', qty: '9 g', grams: 9, kcal: 59, g: 5.87, c: 1.23, f: 0.6, cl: 0.63, p: 1.37 },
  ] },
  { matchKey: 'nozes', options: [
    { name: 'Castanha de caju', qty: '18 g', grams: 18, kcal: 100, g: 7.9, c: 5.4, f: 0.6, cl: 4.8, p: 3.3 },
    { name: 'Pasta de amendoim', qty: '17 g', grams: 17, kcal: 102, g: 8.5, c: 3.4, f: 1, cl: 2.4, p: 4.25 },
    { name: 'Azeite extra-virgem', qty: '11 g', grams: 11, kcal: 97, g: 11, c: 0, f: 0, cl: 0, p: 0 },
  ] },
  { matchKey: 'chia', options: [
    { name: 'Linhaça dourada/marrom', qty: '10 g', grams: 10, kcal: 53, g: 4.2, c: 2.9, f: 2.7, cl: 0.2, p: 1.8 },
    { name: 'Aveia (10 g) + azeite (3 g)', qty: '13 g', grams: 13, kcal: 63, g: 3.6, c: 5.67, f: 0.9, cl: 4.77, p: 1.4 },
  ] },
];

/** Ingredientes de cada opção, com as chaves do catálogo: é o que permite respeitar alergias e restrições. Opção sem ingrediente aqui nunca é oferecida a quem tem restrição (conferido em teste). */
export const SWAP_FOODS: Record<string, string[]> = {
  Melancia: ['melancia'], 'Melão': ['melao'], Kiwi: ['kiwi'], Pera: ['pera'], Laranja: ['laranja'], Tangerina: ['tangerina'], 'Banana prata': ['banana'], Manga: ['manga'], Goiaba: ['goiabada'], Ameixa: ['ameixa'],
  'Pão integral (2 fatias)': ['paoIntegral'], 'Pão francês (1 unid.)': ['pao_frances'], 'Tapioca (goma hidratada)': ['tapioca'],
  'Batata inglesa cozida': ['batata'], 'Batata-doce cozida': ['batataDoce'], 'Macarrão cozido': ['macarrao'],
  'Lentilha cozida': ['lentilha'], 'Grão-de-bico cozido': ['graoDeBico'], 'Ervilha cozida': ['ervilha'],
  'Patinho moído magro': ['patinhoMoido'], 'Tilápia / Pescada grelhada': ['tilapia'], 'Lombo suíno magro': ['lomboPorco'],
  'Claras de ovo (4 unid.)': ['ovo'], 'Frango desfiado': ['frango'], 'Atum em água': ['atumAgua'],
  'Queijo minas frescal': ['queijo'], 'Frango (45 g) + azeite (5 g)': ['frango', 'azeite'], 'Leite desnatado': ['leiteDesnatado'], 'Coalhada desnatada': ['coalhada'],
  'Azeite extra-virgem': ['azeite'], 'Pasta de amendoim': ['pastaAmendoim'], 'Castanha-do-pará (2 unid.)': ['castanhaPara'], 'Amêndoas torradas': ['amendoas'], 'Nozes sem casca': ['nozes'], 'Castanha de caju': ['castanhaCaju'],
  'Linhaça dourada/marrom': ['linhaca'], 'Aveia (10 g) + azeite (3 g)': ['aveia', 'azeite'],
};

/** Alimentos do catálogo que usam as opções de um parecido. */
const LIKE: Record<string, string> = {
  macarrao: 'arroz', batatadoce: 'arroz', lentilha: 'feijao', graodebico: 'feijao', tilapia: 'frango', atumagua: 'frango', patinhomoido: 'frango', patinho: 'frango', lomboporco: 'frango',
  pastaamendoim: 'amendoim', castanhacaju: 'nozes', castanhapara: 'nozes', amendoas: 'nozes', leitedesnatado: 'iogurte',
};
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Opções de um alimento: pela chave inteira ou, sem chave conhecida, pela palavra inteira do nome. "Macarrão" não é "maçã". */
export function swapGroup(key: string, name: string): SwapOption[] {
  const id = plain(key);
  const byKey = SWAPS.find(({ matchKey }) => matchKey === (LIKE[id] ?? id));
  const words = plain(name).split(/[^a-z]+/);
  const found = byKey ?? SWAPS.find(({ matchKey }) => words.includes(matchKey));
  return found?.options.filter((option) => !(SWAP_FOODS[option.name] ?? []).some((food) => plain(food) === id)) ?? [];
}

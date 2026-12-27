/** Medida de cozinha, para quem não tem balança. É aproximada: a conta do app continua em gramas. */
const MEASURES: Record<string, { grams: number; one: string; many: string }> = {
  arroz: { grams: 25, one: 'colher de sopa cheia', many: 'colheres de sopa cheias' },
  feijao: { grams: 100, one: 'concha média', many: 'conchas médias' },
  lentilha: { grams: 100, one: 'concha média', many: 'conchas médias' },
  graoDeBico: { grams: 25, one: 'colher de sopa cheia', many: 'colheres de sopa cheias' },
  glutenTrigo: { grams: 10, one: 'colher de sopa cheia', many: 'colheres de sopa cheias' },
  proteinaSoja: { grams: 10, one: 'colher de sopa cheia', many: 'colheres de sopa cheias' },
  tofu: { grams: 50, one: 'fatia média', many: 'fatias médias' },
  macarrao: { grams: 110, one: 'pegador', many: 'pegadores' },
  aveia: { grams: 15, one: 'colher de sopa cheia', many: 'colheres de sopa cheias' },
  gergelim: { grams: 10, one: 'colher de sopa', many: 'colheres de sopa' },
  leiteDesnatado: { grams: 200, one: 'copo', many: 'copos' },
  pacoca: { grams: 20, one: 'paçoca', many: 'paçocas' },
  goiabada: { grams: 25, one: 'fatia fina', many: 'fatias finas' },
  pipoca: { grams: 8, one: 'xícara', many: 'xícaras' },
  chia: { grams: 10, one: 'colher de sopa', many: 'colheres de sopa' },
  azeite: { grams: 4.5, one: 'colher de chá', many: 'colheres de chá' },
};

/** Carnes: o tamanho do pedaço, já pronto. */
const PIECES: Record<string, string> = { frango: 'filé', tilapia: 'filé', patinho: 'bife', lomboPorco: 'bife' };
const CANS: Record<string, number> = { sardinha: 84, atumAgua: 120 };

const SKIMMER = { grams: 85, one: 'escumadeira cheia', many: 'escumadeiras cheias' };

/** "cerca de 4 colheres de sopa cheias", ou null quando não há medida conhecida ou a porção é menor que meia medida. */
export function kitchenMeasure(key: string | undefined, grams: number | null | undefined): string | null {
  if (key && grams && PIECES[key]) return grams < 40 ? null : `cerca de 1 ${PIECES[key]} ${grams < 90 ? 'pequeno' : grams <= 115 ? 'médio' : 'grande'}`;
  if (key && grams && CANS[key]) {
    const cans = Math.round((grams / CANS[key]) * 2) / 2;
    return cans < 0.5 ? null : `cerca de ${cans === 0.5 ? 'meia lata' : cans === 1 ? '1 lata' : cans === 1.5 ? '1 lata e meia' : `${cans} latas`}, sem o óleo ou a água`;
  }
  // Muito arroz se conta em escumadeiras, e não em colheres.
  const measure = key === 'arroz' && grams && grams >= 150 ? SKIMMER : key ? MEASURES[key] : undefined;
  if (!measure || !grams) return null;
  const count = Math.round((grams / measure.grams) * 2) / 2;
  if (count < 0.5) return null;
  const whole = Math.floor(count);
  const amount = count === 0.5 ? 'meia' : `${whole}${count % 1 ? ' e meia' : ''}`;
  const text = ['pegador', 'copo'].includes(measure.one) ? amount.replace('meia', 'meio') : amount;
  return `cerca de ${text} ${count < 2 ? measure.one : measure.many}`;
}

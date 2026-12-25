/** Frutas, vegetais e gorduras boas: o que uma dieta completa precisa ter, além de calorias e macros. */
export const FRUITS = ['banana', 'mamao', 'maca', 'laranja', 'morango', 'abacaxi', 'melancia', 'pera', 'uva'];
export const VEGETABLES = ['brocolis', 'cenoura', 'tomate', 'abobrinha', 'legumes'];
export const LEAVES = ['alface', 'couve'];
/** Castanha-do-pará tem limite pequeno, por causa do selênio, e sozinha não chega ao mínimo. */
export const NUTS = ['nozes', 'amendoim', 'chia', 'castanhaPara', 'pastaAmendoim', 'castanhaCaju', 'amendoas'];
/** Porção de fruta ou vegetal da Organização Mundial da Saúde, em gramas. */
export const PORTION = 80;
export const MIN_FRUIT = 3;
export const MIN_VEGETABLES = 3;
export const MIN_NUTS = 15;
export const MIN_OIL = 5;

type Item = { key?: string; grams?: number };
export type Quality = { fruit: number; vegetables: number; oil: number; nuts: number };

/** Frutas e vegetais em porções de 80 g; azeite e oleaginosas em gramas. */
export function qualityOf(items: Item[]): Quality {
  const grams = (keys: string[]) => items.reduce((sum, item) => sum + (keys.includes(item.key ?? '') ? item.grams ?? 0 : 0), 0);
  return { fruit: Math.round((grams(FRUITS) / PORTION) * 10) / 10, vegetables: Math.round((grams([...VEGETABLES, ...LEAVES]) / PORTION) * 10) / 10, oil: grams(['azeite']), nuts: grams(NUTS) };
}

export type QualityRow = { label: string; amount: string; ok: boolean; goal: string };
const portions = (value: number) => { const whole = Math.floor(value); return `${whole} ${whole === 1 ? 'porção' : 'porções'}`; };

export function qualityRows(items: Item[]): QualityRow[] {
  const { fruit, vegetables, oil, nuts } = qualityOf(items);
  return [
    { label: 'Frutas', amount: portions(fruit), ok: fruit >= MIN_FRUIT, goal: `${MIN_FRUIT} porções` },
    { label: 'Vegetais', amount: portions(vegetables), ok: vegetables >= MIN_VEGETABLES, goal: `${MIN_VEGETABLES} porções` },
    { label: 'Azeite de oliva', amount: `${oil} g`, ok: oil >= MIN_OIL, goal: `${MIN_OIL} g` },
    { label: 'Nozes, amendoim e sementes', amount: `${nuts} g`, ok: nuts >= MIN_NUTS, goal: `${MIN_NUTS} g` },
  ];
}

/** O que a proposta da IA deixou de fora, comparado ao que as regras conseguem com os mesmos alimentos permitidos. */
export function shortOf(proposed: Item[], byRules: Item[]): string[] {
  const reachable = qualityRows(byRules);
  return qualityRows(proposed).flatMap(({ label, ok }, index) => (!ok && reachable[index].ok ? [label.toLowerCase()] : []));
}

/** Código de barras: os números vêm da Open Food Facts, uma base aberta (ODbL) preenchida por voluntários. Não se misturam à tabela do app. */
import type { FoodChoice } from './diary.ts';
import { isDict } from './workouts.ts';

export const BARCODE_CREDIT = { text: 'Open Food Facts, base aberta feita por voluntários (licença ODbL)', url: 'https://br.openfoodfacts.org' } as const;
const FIELDS = 'code,product_name,product_name_pt,brands,serving_quantity,nutriments';

/** Só os números, quando o último dígito confere. Pega quase todo erro de digitação. */
export function readCode(typed: string): string | null {
  const digits = typed.replace(/[\s.-]/g, '');
  if (!/^(\d{8}|\d{12,14})$/.test(digits)) return null;
  const sum = [...digits].reverse().reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return sum % 10 === 0 && Number(digits) > 0 ? digits : null;
}
export const productUrl = (code: string) => `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const upTo = (value: unknown, max: number) => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) && number >= 0 && number <= max ? number : null;
};

/** `null`: o produto não está na base. Lança quando está, mas sem calorias que façam sentido. */
export function readProduct(raw: unknown): FoodChoice | null {
  if (!isDict(raw) || !isDict(raw.product)) return null;
  const { product } = raw;
  const facts = isDict(product.nutriments) ? product.nutriments : {};
  const kj = upTo(facts['energy-kj_100g'], 3900);
  const kcal = upTo(facts['energy-kcal_100g'], 930) ?? (kj === null ? null : Math.round(kj / 4.184));
  const name = text(product.product_name_pt) || text(product.product_name);
  if (kcal === null || !name) throw new Error('Este produto está na base, mas sem as calorias. Copie do rótulo.');
  const brand = text(product.brands).split(',')[0].trim();
  const [p, c, g, f] = ['proteins', 'carbohydrates', 'fat', 'fiber'].map((field) => upTo(facts[`${field}_100g`], 100));
  const portion = upTo(product.serving_quantity, 1000);
  return { key: '', name: `${name}${brand && !name.toLowerCase().includes(brand.toLowerCase()) ? ` (${brand})` : ''}`.slice(0, 60), usual: portion && portion >= 1 ? portion : 100, per100: { kcal, p, c, g, f } };
}

/** Lista de compras: soma os gramas de cada alimento da dieta nos dias escolhidos. Pesos de alimento pronto. */
import { formatUnits } from './engine.ts';
import { DAYS, type DayId, type OrbeSnapshot } from './orbe-state.ts';
import { unitOf } from './quantity.ts';

export type SectionId = 'produce' | 'meat' | 'dairy' | 'grains' | 'other';
export type ShoppingItem = {
  id: string;
  name: string;
  /** Soma do que tem quantidade; null quando nenhuma ocorrência informa. */
  grams: number | null;
  /** Há ao menos uma ocorrência sem quantidade: a soma pode ser maior. */
  unknown: boolean;
  /** Texto pronto: unidades, gramas ou quilos. */
  amount: string;
  /** Quanto comprar antes de cozinhar, arredondado para cima; null quando não há rendimento conhecido. */
  raw: string | null;
};
export type ShoppingList = {
  sections: { id: SectionId; title: string; items: ShoppingItem[] }[];
  /** Refeições livres, que não têm lista de alimentos. */
  freeMeals: number;
  /** Dias escolhidos que não têm nenhuma refeição. */
  emptyDays: DayId[];
};

/** Peso pronto dividido pelo peso cru. São médias: muda com o preparo, por isso a tela diz "cerca de". */
const YIELD: Record<string, number> = { arroz: 2.4, feijao: 2.2, lentilha: 2.2, graoDeBico: 2, macarrao: 2.2, frango: 0.73, patinho: 0.75, patinhoMoido: 0.75, tilapia: 0.75, lomboPorco: 0.65 };
const rawOf = (key: string, grams: number | null) => (grams && YIELD[key] ? `cerca de ${weight(Math.ceil(grams / YIELD[key] / 50) * 50)} cru` : null);

export const NO_AMOUNT = 'quantidade não informada';
const SECTIONS: { id: SectionId; title: string }[] = [
  { id: 'produce', title: 'Hortifrúti' },
  { id: 'meat', title: 'Carnes e ovos' },
  { id: 'dairy', title: 'Laticínios' },
  { id: 'grains', title: 'Grãos e padaria' },
  { id: 'other', title: 'Outros' },
];

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const FREE = /\b(refeed|refeicao livre)\b/;

/** A ordem importa: "pasta de amendoim" não é massa, "pão de queijo" não é queijo. */
const RULES: [SectionId, RegExp][] = [
  ['other', /\+|\b(azeite|oleo|whey|tofu|gluten de trigo|proteina de soja|proteina vegetal|pasta de|suco|geleia|chocolate|pacoca|goiabada|pipoca|passas?|molho|doce de|doces)\b/],
  ['grains', /^(pao|paes)\b/],
  ['dairy', /\b(iogurte|queijo|leite|coalhada|requeijao|ricota|cottage)\b/],
  ['meat', /\b(frango|patinho|carne|lombo|suino|peixe|tilapia|pescada|atum|sardinha|salmao|ovos?|claras?|peru|file|alcatra|bife|camarao)\b/],
  ['grains', /\b(arroz|aveia|pao|paes|macarrao|massa|tapioca|feijao|lentilhas?|ervilhas?|grao|quinoa|cuscuz|granola|farinha|torradas?|milho)\b/],
  ['produce', /\b(abacate|abacaxi|ameixa|banana|goiaba|kiwi|laranja|maca|mamao|manga|melancia|melao|morangos?|pera|tangerina|uvas?|limao|frutas?|legumes?|tomates?|cenouras?|brocolis|couve|couve-flor|alface|rucula|espinafre|abobrinha|abobora|berinjela|pepino|pimentao|cebola|alho|batata|batata-doce|mandioca|inhame|beterraba|folhas|verduras?|salada)\b/],
];

export const sectionOf = (name: string, key = ''): SectionId => {
  const read = (text: string) => RULES.find(([, rule]) => rule.test(plain(text)))?.[0];
  // O nome vale mais: um alimento trocado guarda a chave do original.
  return read(name) ?? read(key.replace(/_/g, ' ')) ?? 'other';
};

/** Tira do nome a porção, como em "Pão francês (1 unid.)": na lista vale a soma. */
const cleanName = (name: string) => name.replace(/\s*\(\d[^)]*\)/g, '').trim() || name;
/** Junta "Arroz Branco (Cozido)" com "arroz branco cozido". */
const idOf = (name: string) => plain(name).replace(/[^a-z0-9+%]+/g, ' ').trim();

const weight = (grams: number) =>
  grams >= 1000 ? `${String(Math.round(grams / 10) / 100).replace('.', ',')} kg` : `${Math.max(1, Math.round(grams))} g`;

export function shoppingList(snapshot: Pick<OrbeSnapshot, 'mealsByDay'>, days: DayId[] = DAYS.map(({ id }) => id)): ShoppingList {
  const found = new Map<string, { name: string; key: string; grams: number | null; unknown: boolean; unit: ReturnType<typeof unitOf> | null; shown: number }>();
  const emptyDays: DayId[] = [];
  let freeMeals = 0;
  for (const { id: day } of DAYS.filter(({ id }) => days.includes(id))) {
    const meals = snapshot.mealsByDay[day] ?? [];
    if (!meals.some((meal) => meal.items.length || FREE.test(plain(meal.title)))) emptyDays.push(day);
    for (const meal of meals) {
      let free = !meal.items.length && FREE.test(plain(meal.title));
      for (const item of meal.items) {
        if (item.key === 'refeed' || FREE.test(plain(item.name))) {
          free = true;
          continue;
        }
        if (item.grams === 0) continue;
        const name = cleanName(item.name);
        const id = idOf(name);
        const unit = unitOf(item) ?? null;
        const entry = found.get(id) ?? { name, key: item.key ?? '', grams: null, unknown: false, unit, shown: 0 };
        if (item.grams == null) entry.unknown = true;
        else entry.grams = (entry.grams ?? 0) + item.grams;
        // A dieta mostra "1 laranja" mesmo quando ela é menor que a média: a compra segue o que está escrito.
        if (unit) entry.shown += Math.round((item.grams ?? 0) / unit.grams);
        // Só conta em unidades quando todas as ocorrências são por unidade.
        if (!unit) entry.unit = null;
        found.set(id, entry);
      }
      if (free) freeMeals += 1;
    }
  }
  const items = [...found].map(([id, { name, key, grams, unknown, unit, shown }]) => {
    // Para comprar, a unidade arredonda para cima.
    const known = grams === null ? null
      : unit ? formatUnits(unit, Math.max(1, shown, Math.ceil(grams / unit.grams - 0.01)) * unit.grams) : weight(grams);
    const amount = known === null ? NO_AMOUNT : unknown ? `${known} + ${NO_AMOUNT}` : known;
    return { section: sectionOf(name, key), item: { id, name, grams, unknown, amount, raw: unknown ? null : rawOf(key, grams) } };
  });
  return {
    sections: SECTIONS.map((section) => ({
      ...section,
      items: items.filter((entry) => entry.section === section.id).map(({ item }) => item).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    })).filter((section) => section.items.length),
    freeMeals,
    emptyDays,
  };
}

/** A marcação vale para aquela quantidade: se a soma mudar, o item volta a aparecer como pendente. */
export const markOf = ({ id, amount }: ShoppingItem) => `${id}|${amount}`;

export const freeMealsNotice = (count: number) =>
  count === 1 ? '1 refeição livre ficou de fora: ela não tem lista de alimentos.' : `${count} refeições livres ficaram de fora: elas não têm lista de alimentos.`;

/** Texto para compartilhar. O que já foi comprado fica de fora. */
export function shoppingText({ sections, freeMeals }: ShoppingList, days: DayId[], bought: ReadonlySet<string> = new Set()) {
  const chosen = DAYS.filter(({ id }) => days.includes(id));
  const lines = [`Lista de compras (${chosen.length === DAYS.length ? 'semana inteira' : chosen.map(({ short }) => short).join(', ')})`, 'Pesos do alimento pronto. O peso cru é aproximado.'];
  for (const section of sections) {
    const open = section.items.filter((item) => !bought.has(markOf(item)));
    if (open.length) lines.push('', section.title, ...open.map((item) => `- ${item.name}: ${item.amount}${item.raw ? ` pronto (compre ${item.raw})` : ''}`));
  }
  if (freeMeals) lines.push('', freeMealsNotice(freeMeals));
  return lines.join('\n');
}

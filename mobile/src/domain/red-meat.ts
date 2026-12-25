/** Carne vermelha na semana: boi, porco, cordeiro e cabrito. A recomendação é ficar entre 300 e 500 g, já preparada. */
import { normalize } from './nutri-foods.ts';
import { DAYS, type DayId, type OrbeSnapshot } from './orbe-state.ts';

export const RED_MIN = 300;
export const RED_MAX = 500;
export const RED_KEYS = ['patinho', 'lomboPorco'];
const NAMES = /\b(patinho|alcatra|maminha|picanha|contra-?file|file mignon|fraldinha|acem|coxao|lagarto|cupim|musculo|costela|carne (?:moida|bovina|vermelha|de boi|de porco|suina|seca|de sol|assada|de panela)|bife|almondegas?|hamburguer|kafta|rosbife|porco|suin[oa]|lombo|lombinho|pernil|bisteca|bacon|linguica|calabresa|presunto|cordeiro|carneiro|cabrito|bode)\b/;
const NOT_RED = /\b(frango|peru|peixe|soja|vegetal|vegan[oa]|lentilha|grao de bico|tilapia|salmao|atum)\b/;

export const isRedMeat = ({ key = '', name }: { key?: string; name: string }) => {
  if (RED_KEYS.includes(key) && normalize(name).match(NAMES)) return true;
  const plain = normalize(name);
  return NAMES.test(plain) && !NOT_RED.test(plain);
};

/** Gramas planejadas na semana. `without` deixa de fora os dias que vão receber a dieta nova. */
export function redMeatOf(snapshot: OrbeSnapshot, without: DayId[] = []): number {
  return DAYS.filter(({ id }) => !without.includes(id)).flatMap(({ id }) => snapshot.mealsByDay[id] ?? []).flatMap(({ items }) => items)
    .reduce((sum, item) => sum + (isRedMeat(item) ? item.grams ?? 0 : 0), 0);
}

/** Dias que recebem carne vermelha no almoço: os mais espaçados possíveis, até a semana chegar a 300 g sem passar de 500 g. */
export function redDays(days: DayId[], already: number, portion: number): DayId[] {
  let count = 0;
  while (count < days.length && already + count * portion < RED_MIN && already + (count + 1) * portion <= RED_MAX) count++;
  return days.filter((_, index) => Math.floor(((index + 1) * count) / days.length) > Math.floor((index * count) / days.length));
}

export function redMeatText(total: number) {
  const amount = `${Math.round(total)} g na semana`;
  if (total > RED_MAX) return `${amount}. A recomendação é não passar de ${RED_MAX} g: troque um dos dias por frango, peixe ou ovo.`;
  if (total < RED_MIN) return total ? `${amount}. A recomendação é de ${RED_MIN} a ${RED_MAX} g.` : `Nenhuma na semana. A recomendação é de ${RED_MIN} a ${RED_MAX} g, mas dá para ter uma boa dieta sem ela.`;
  return `${amount}, dentro da recomendação de ${RED_MIN} a ${RED_MAX} g.`;
}

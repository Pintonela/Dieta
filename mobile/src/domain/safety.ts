/**
 * Limites PROVISÓRIOS de segurança, até um nutricionista definir os do Norbi.
 * O app não monta nem ajusta uma dieta abaixo do piso. Menos que isso, só com acompanhamento.
 */
export const MIN_KCAL = 1200;
/** O maior entre o mínimo geral e o metabolismo basal estimado, quando existe. */
export const kcalFloor = (tmb: number | null | undefined) => Math.max(MIN_KCAL, Math.ceil(tmb ?? 0));

export const HEALTH = [
  { value: 'none', label: 'Nada disso' },
  { value: 'pregnancy', label: 'Grávida ou amamentando' },
  { value: 'eating', label: 'Transtorno alimentar, hoje ou antes' },
  { value: 'condition', label: 'Doença que muda a alimentação' },
  { value: 'medicine', label: 'Remédio que muda o apetite, o peso ou o açúcar no sangue' },
];
const KNOWN = HEALTH.map(({ value }) => value);

/** Lista vazia é "não respondeu", e não "nada disso". */
export const readHealth = (saved: string | undefined) => (saved ?? '').split(',').filter((value) => KNOWN.includes(value));

/** "Nada disso" e as outras respostas não valem juntas: fica a que foi tocada por último. */
export function pickHealth(before: string[], after: string[]): string[] {
  if (after.includes('none') && !before.includes('none')) return ['none'];
  return after.filter((value) => value !== 'none' || after.length === 1);
}

/** A última resposta dada continua valendo como proteção até a pessoa responder de novo. */
export const healthOf = (measurements: { focus?: { health?: string } }[]) => measurements.map(({ focus }) => readHealth(focus?.health)).find((answer) => answer.length) ?? [];

export const needsCare = (health: string[]) => health.some((value) => value !== 'none');
/** Aqui, comer menos do que se gasta só com acompanhamento. */
export const noDeficit = (health: string[]) => health.includes('pregnancy') || health.includes('eating');

export const CARE_TEXT = 'Pela sua resposta de saúde, a sua dieta precisa de um médico ou nutricionista. Eu não monto sozinho, mas você pode registrar aqui a dieta que o profissional passar.';

export const dotted = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, '.');
/** Abaixo do peso para a idade: IMC menor que 18,5 ou, a partir dos 60 anos, que 22 (corte do Ministério da Saúde). Sem altura, não dá para dizer. */
export function underweight(weight?: number | null, body?: { height: number | null; age: number | null } | null) {
  if (!weight || !body?.height) return false;
  return weight / (body.height / 100) ** 2 < ((body.age ?? 0) >= 60 ? 22 : 18.5);
}
export const UNDERWEIGHT_TEXT = 'Pelo peso e pela altura da avaliação, você já está abaixo do peso para a sua idade. Por segurança, eu não monto dieta para emagrecer. Confira se os números estão certos e converse com um médico ou nutricionista.';
/** Explica por que a meta não pode ser usada; `null` quando pode. */
export function goalProblem(kcal: number, { tmb, get, health = [], thin = false }: { tmb?: number | null; get?: number | null; health?: string[]; thin?: boolean } = {}): string | null {
  const floor = kcalFloor(tmb);
  if (kcal < floor) return `Por segurança, eu não ajusto para menos de ${dotted(floor)} kcal por dia. Menos que isso, só com um nutricionista ou médico.`;
  if (get && noDeficit(health) && kcal < Math.round(get)) return `Pela sua resposta de saúde, eu não ajusto para menos do que você gasta: cerca de ${dotted(Math.round(get))} kcal por dia. Converse com um médico ou nutricionista.`;
  if (get && thin && kcal < Math.round(get)) return UNDERWEIGHT_TEXT;
  return null;
}

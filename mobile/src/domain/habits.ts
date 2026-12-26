/**
 * Anamnese da alimentação: o que a pessoa come hoje e quanto costuma seguir uma dieta.
 * Serve para a dieta nova começar em um ponto que ela consegue manter. Nada aqui é obrigatório, e ausente nunca vira zero.
 */
import { intakeOn } from './diary.ts';
import { energyFactor, goalRange } from './goals.ts';
import { dayIdOf, localDateKey, plannedForDay, type OrbeSnapshot } from './orbe-state.ts';

export type TrainingTime = 'manha' | 'almoco' | 'tarde' | 'noite' | 'nao';
export const TRAINING_TIMES: { value: TrainingTime; label: string }[] = [
  { value: 'manha', label: 'De manhã' }, { value: 'almoco', label: 'Na hora do almoço' }, { value: 'tarde', label: 'À tarde' }, { value: 'noite', label: 'À noite' }, { value: 'nao', label: 'Não treino' },
];
export type Adherence = 'high' | 'some' | 'low' | 'new';
export type HabitFood = { name: string; key: string; qty: string; kcal: number | null; /** Refeição escrita no print da dieta. */ meal?: string };
/** `kcal: null` é "não sei". `source` diz de onde veio o número. */
export type Habits = { date: string; kcal: number | null; source: 'diary' | 'day' | 'typed' | null; foods: HabitFood[]; adherence: Adherence | null; barriers: string[]; /** Quando treina. Ausente é "não respondeu". */ training?: TrainingTime; /** Quer um doce ou lanche gostoso pequeno. Ausente: vale `suggestsTreat`. */ treat?: boolean };

/** Dieta para muito tempo tem lugar para algo gostoso. Vem marcado para mulheres e a partir dos 60 anos, e cada pessoa decide. Decisão de nutricionista em 25/12/2026. */
export const suggestsTreat = (body: { sex?: string | null; age?: number | null } | null | undefined) => body?.sex === 'female' || (body?.age ?? 0) >= 60;

export const ADHERENCE: { value: Adherence; label: string }[] = [
  { value: 'high', label: 'Quase sempre' }, { value: 'some', label: 'Às vezes' }, { value: 'low', label: 'Quase nunca' }, { value: 'new', label: 'Nunca fiz dieta' },
];
export const BARRIERS = [
  { value: 'fome', label: 'Fome', tip: 'Por causa da fome, a proteína começou um pouco mais alta: ela ajuda a saciar.' },
  { value: 'tempo', label: 'Falta de tempo', tip: 'Com pouco tempo, prepare de uma vez a comida de três ou quatro dias.' },
  { value: 'doce', label: 'Vontade de doce', tip: 'Para a vontade de doce, deixe marcado o doce pequeno: ele entra na conta, sem culpa.' },
  { value: 'fora', label: 'Comer fora', tip: 'Se você come fora, combine uma refeição livre no dia em que isso acontece.' },
  { value: 'fim de semana', label: 'Fim de semana', tip: 'Se o fim de semana atrapalha, deixe a refeição livre para ele.' },
];
const FOOD_LIMIT = 40;

const isDict = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const positive = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

export function parseHabits(raw: unknown): Habits | undefined {
  if (!isDict(raw) || typeof raw.date !== 'string') return undefined;
  const kcal = positive(raw.kcal);
  return {
    date: raw.date, kcal, source: kcal ? (['diary', 'day', 'typed'] as const).find((source) => source === raw.source) ?? null : null,
    foods: (Array.isArray(raw.foods) ? raw.foods : []).filter(isDict).filter(({ name }) => typeof name === 'string' && name).slice(0, FOOD_LIMIT)
      .map((food) => ({ name: String(food.name), key: typeof food.key === 'string' ? food.key : '', qty: typeof food.qty === 'string' ? food.qty : '', kcal: typeof food.kcal === 'number' && food.kcal >= 0 ? food.kcal : null, ...(typeof food.meal === 'string' && food.meal ? { meal: food.meal.slice(0, 30) } : {}) })),
    adherence: ADHERENCE.find(({ value }) => value === raw.adherence)?.value ?? null,
    barriers: BARRIERS.map(({ value }) => value).filter((value) => Array.isArray(raw.barriers) && raw.barriers.includes(value)),
    ...(TRAINING_TIMES.some(({ value }) => value === raw.training) ? { training: raw.training as TrainingTime } : {}),
    ...(typeof raw.treat === 'boolean' ? { treat: raw.treat } : {}),
  };
}

const WINDOW = 14;
const MIN_DAYS = 3;
/** Até 15% de diferença conta como dia seguido. */
const CLOSE = 0.15;

/** O que o diário das últimas duas semanas mostra. Só dias registrados por inteiro; com menos de três, não dá para dizer. */
export function recordedHabits(snapshot: OrbeSnapshot, now = new Date()): { kcal: number; days: number; followed: number; adherence: Adherence | null } | null {
  const days = Array.from({ length: WINDOW }, (_, index) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1 - index)).flatMap((date) => {
    const eaten = intakeOn(snapshot, localDateKey(date), now);
    return eaten?.full ? [{ kcal: eaten.kcal, planned: plannedForDay(snapshot, dayIdOf(date)).kcal }] : [];
  });
  if (days.length < MIN_DAYS) return null;
  const followed = days.filter(({ kcal, planned }) => planned > 0 && Math.abs(kcal - planned) <= planned * CLOSE).length;
  const share = followed / days.length;
  return {
    kcal: Math.round(days.reduce((sum, { kcal }) => sum + kcal, 0) / days.length), days: days.length, followed,
    adherence: days.every(({ planned }) => planned > 0) ? (share >= 0.8 ? 'high' : share >= 0.5 ? 'some' : 'low') : null,
  };
}

export function readIntake(typed: string): number | null {
  const text = typed.trim();
  if (!text) return null;
  if (!/^\d{3,4}$/.test(text) || Number(text) < 500 || Number(text) > 8000) throw new Error('Calorias que você come hoje: escreva um número entre 500 e 8000, sem ponto. Se não souber, deixe vazio.');
  return Number(text);
}

/** Soma do dia comum. Um dia pela metade faria a dieta partir de um número baixo demais. */
export function dayTotal(foods: HabitFood[]): number | null {
  if (!foods.length) return null;
  const total = Math.round(foods.reduce((sum, { kcal }) => sum + (kcal ?? 0), 0));
  if (total < 500) throw new Error(`O dia comum soma só ${total} kcal. Complete o que falta, ou escolha “Não sei”.`);
  return total;
}

/** Quanto a meta se aproxima do que a pessoa já faz: 0 mantém a meta do objetivo, 1 usa o começo mais suave dele. */
const EASE: Record<Adherence, number> = { high: 0, some: 0.5, low: 1, new: 0.5 };

/**
 * Calorias do começo. Quem costuma seguir recebe a meta cheia do objetivo; quem tem dificuldade começa mais perto do que já come.
 * Nunca sai da faixa segura do objetivo e nunca corta mais só porque a pessoa disse comer pouco: é comum esquecer alimentos.
 */
export function startingKcal(get: number, goals: string[], habits?: Pick<Habits, 'kcal' | 'adherence'>): { kcal: number; full: number } | null {
  const factor = energyFactor(goals);
  const range = goalRange(goals);
  if (!factor || !range) return null;
  const full = get * factor;
  const ease = habits?.adherence ? EASE[habits.adherence] : habits?.kcal ? 0.5 : 0;
  const near = Math.min(get * range[1], Math.max(get * range[0], habits?.kcal ?? get));
  const gentle = factor < 1 ? Math.max(full, near) : factor > 1 ? Math.min(full, near) : full;
  return { kcal: Math.round(full + (gentle - full) * ease), full: Math.round(full) };
}

export type Split = { protein: number; carbs: number; fat: number };
const MIN_CARBS = 10;
/** Uma folga dentro dos limites do validador: porções arredondadas não podem cair fora deles. */
export function splitLimits(kcal: number, weight: number) {
  const percent = (perKg: number) => ((perKg * weight * 4) / kcal) * 100;
  return { protein: [Math.ceil(percent(0.9)), Math.floor(percent(2.1))], fat: [17, 28] };
}
/** Porcentagens inteiras que somam 100. */
export function splitOf({ kcal, protein, fat }: { kcal: number; protein: number; fat: number }): Split {
  const [p, g] = [Math.round((protein * 400) / kcal), Math.round((fat * 900) / kcal)];
  return { protein: p, fat: g, carbs: 100 - p - g };
}
/** Muda um macro em `step` pontos e compensa em outro, para a soma ser sempre 100. `null`: chegou ao limite. */
export function shiftSplit(split: Split, id: keyof Split, step: 1 | -1, { protein, fat }: ReturnType<typeof splitLimits>): Split | null {
  // Quem já está fora da faixa pode voltar para ela, mas não se afastar mais.
  const fits = (value: number, change: number, [low, high]: number[]) => (change > 0 ? value + change <= high : value + change >= low);
  if (id === 'carbs') {
    if (split.carbs + step < MIN_CARBS) return null;
    if (fits(split.fat, -step, fat)) return { ...split, carbs: split.carbs + step, fat: split.fat - step };
    return fits(split.protein, -step, protein) ? { ...split, carbs: split.carbs + step, protein: split.protein - step } : null;
  }
  if (!fits(split[id], step, id === 'protein' ? protein : fat) || split.carbs - step < MIN_CARBS) return null;
  return { ...split, [id]: split[id] + step, carbs: split.carbs - step };
}

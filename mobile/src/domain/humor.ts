/**
 * Humor do Norbi: constância de registrar a dieta e treinar nos últimos 7 dias.
 * De propósito, nunca olha calorias, peso nem o que a pessoa comeu: marcar "não comi" vale igual.
 */
import { localDateKey, type OrbeSnapshot } from './orbe-state.ts';
import { summarizeWeek } from './week-summary.ts';
import { lastSevenDays, type Training } from './workouts.ts';

export type Humor = 'fogo' | 'feliz' | 'bem' | 'bravo' | 'gelado';
export type HumorReport = {
  humor: Humor; title: string; text: string;
  /** De 0 a 100, só com o que se conhece; `null` quando ainda não há o que contar. */
  score: number | null;
  diet: { done: number; days: number } | null;
  training: { done: number; goal: number } | null;
  /** Ofensiva: dias seguidos com alguma marcação ou treino. */
  streak: number;
};
/** A partir de quantos dias seguidos o Norbi pega fogo. */
export const FIRE_DAYS = 3;
/** Mesma referência da consistência, para quem não disse quantos dias treina. */
const REFERENCE_DAYS = 2;
const DAY_MS = 86_400_000;
const between = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY_MS);

const TEXTS: Record<Humor, { title: string; text: string }> = {
  fogo: { title: 'Estamos em chamas!', text: '' },
  feliz: { title: 'Mandou bem hoje!', text: 'Estou muito feliz com você. Continue assim.' },
  bem: { title: 'Oi, eu sou o Norbi!', text: 'Marque suas refeições e seus treinos, que eu fico feliz.' },
  bravo: { title: 'Ei, cadê você?', text: 'Fiquei bravo de saudade! Marque uma refeição ou faça um treino que passa na hora.' },
  gelado: { title: 'Brrr… congelei!', text: 'Faz tempo que você não aparece. Marque qualquer refeição, mesmo pequena, para me descongelar.' },
};

/** Dias seguidos até hoje. Hoje ainda sem registro não quebra a ofensiva: o dia não acabou. */
function streakOf(days: Set<string>, now: Date) {
  const key = (back: number) => localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back));
  const start = days.has(key(0)) ? 0 : 1;
  let count = 0;
  while (days.has(key(start + count))) count += 1;
  return count;
}

export function humorOf(snapshot: OrbeSnapshot, training: Training | null, now = new Date(), exercising = false): HumorReport {
  const report = (humor: Humor, parts: Omit<HumorReport, 'humor' | 'title' | 'text'>): HumorReport => ({ humor, ...TEXTS[humor], ...(humor === 'fogo' ? { text: `Já são ${parts.streak} dias seguidos cuidando de você. Bora manter!` } : {}), ...parts });
  // O backup é uma foto antiga: não dá para cobrar por ele.
  if (snapshot.source !== 'cloud') return report('bem', { score: null, diet: null, training: null, streak: 0 });
  const today = localDateKey(now);
  const marked = [...Object.values(snapshot.loggedOn ?? {}), ...Object.values(snapshot.consumedOn)].filter((date) => date <= today).sort();
  const trained = (training?.workouts ?? []).map(({ startTime }) => localDateKey(new Date(startTime))).filter((date) => date <= today).sort();
  const { diet: { days }, training: recent } = summarizeWeek(snapshot, training, now);
  const planned = days.filter(({ status }) => status !== 'empty');

  // Dias antes do primeiro registro não contam contra quem acabou de chegar. Hoje só conta quando completo: ainda dá tempo.
  const counted = marked.length ? planned.filter(({ key, today: isToday, status }) => key >= marked[0] && (!isToday || status === 'full')) : [];
  const diet = counted.length ? { done: counted.filter(({ status }) => status === 'full').length, days: counted.length } : null;
  const dietPoints = diet ? counted.reduce((sum, { status }) => sum + (status === 'full' ? 1 : status === 'part' ? 0.5 : 0), 0) / diet.days : null;
  const known = training && trained.length && lastSevenDays(training, now).complete && between(trained[0], today) >= 6;
  const sessions = known && recent ? { done: recent.trainedDays, goal: recent.planned ?? REFERENCE_DAYS } : null;
  const parts = [dietPoints, sessions ? Math.min(1, sessions.done / sessions.goal) : null].filter((value) => value !== null);
  const score = parts.length ? Math.round((parts.reduce((sum, value) => sum + value, 0) / parts.length) * 100) : null;
  // O diário guarda os dias antigos; as marcações do plano só alcançam a última semana.
  const noted = Object.entries(snapshot.diary ?? {}).filter(([date, { total, extras, weight }]) => date <= today && Boolean(total?.n || extras?.length || weight)).map(([date]) => date);
  const streak = streakOf(new Set([...marked, ...trained, ...noted]), now);
  const result = { score, diet, training: sessions, streak };

  const last = [marked.at(-1), trained.at(-1)].filter((date) => date !== undefined).sort().at(-1);
  // Treinando agora: não há do que reclamar.
  if (!last || exercising) return report('bem', result);
  if (last === today && streak >= FIRE_DAYS) return report('fogo', result);
  if (trained.at(-1) === today || planned.some(({ today: isToday, status }) => isToday && status === 'full')) return report('feliz', result);
  // Quem fez algo hoje já está de volta: não leva bronca.
  if (last === today) return report('bem', result);
  // Sem dieta no app, só o treino conta, e descansar alguns dias é normal.
  const [angry, frozen] = planned.length ? [2, 5] : [5, 10];
  const idle = between(last, today);
  if (idle >= frozen) return report('gelado', result);
  if (idle >= angry || (score !== null && score < 40)) return report('bravo', result);
  return report('bem', result);
}

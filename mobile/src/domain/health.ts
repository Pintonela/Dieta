/** Dados do relógio, lidos do Health Connect. `null` é ausente: nunca vira zero. */
import { localDateKey } from './orbe-state.ts';

export type Stage = 'awake' | 'rem' | 'light' | 'deep' | 'asleep';
export type StageSpan = { stage: Stage; from: number; to: number };
export type SleepSession = { from: number; to: number; origin: string; stages: StageSpan[] };
/** `minutes` soma os cochilos; horários, fases e tempo acordado são do sono principal. */
export type Night = { minutes: number; from: number; to: number; stages: StageSpan[]; awakeMinutes: number | null; efficiency: number | null; heart: number | null; hrv: number | null };
export type HealthDay = { date: string; steps: number | null; activeKcal: number | null; night: Night | null };
export type HealthStatus = 'off' | 'install' | 'ask' | 'ready';
export type Metric = 'steps' | 'sleep' | 'energy' | 'active';
export type Part = { label: string; detail: string; score: number | null };
export type Score = { value: number; parts: Part[] };
/** Sem uma permissão extra, o Health Connect só abre os 30 dias anteriores à autorização. */
export const HEALTH_DAYS = 30;
const MINUTE = 60_000;

/** Do dia mais antigo até hoje. O sono conta no dia em que a pessoa acordou: das 18h da véspera às 18h. */
export function healthWindows(now = new Date(), count = HEALTH_DAYS) {
  return Array.from({ length: count }, (_, index) => {
    const at = (day: number, hour = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - count + 1 + index + day, hour);
    const until = (end: Date) => (end > now ? now : end);
    return { date: localDateKey(at(0)), day: [at(0), until(at(1))] as const, night: [at(-1, 18), until(at(0, 18))] as const };
  });
}

/** O Health Connect responde 0 também quando ninguém gravou nada: só vale se alguma origem mandou o dado. */
export const measuredTotal = (value: unknown, origins: unknown, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max && Array.isArray(origins) && origins.length ? Math.round(value) : null;

const STAGES: Record<number, Stage> = { 0: 'asleep', 1: 'awake', 2: 'asleep', 3: 'awake', 4: 'light', 5: 'deep', 6: 'rem', 7: 'awake' };
export const stageOf = (code: number): Stage => STAGES[code] ?? 'asleep';

const awakeIn = ({ stages }: SleepSession) => stages.reduce((sum, { stage, from, to }) => sum + (stage === 'awake' ? to - from : 0), 0);
const asleepIn = (session: SleepSession) => Math.max(0, session.to - session.from - awakeIn(session));

/** Dois apps podem gravar a mesma noite: vale só o que registrou mais sono, para não contar em dobro. */
export function nightOf(sessions: SleepSession[], [start, end]: readonly [Date, Date]): Night | null {
  const inside = sessions.filter(({ from, to }) => to > from && to > start.getTime() && to <= end.getTime() && to - from <= 24 * 60 * MINUTE);
  const byOrigin = new Map<string, SleepSession[]>();
  for (const session of inside.sort((a, b) => a.from - b.from)) {
    const list = byOrigin.get(session.origin) ?? [];
    // A mesma origem às vezes regrava o trecho: fica o mais longo.
    const last = list.at(-1);
    if (last && session.from < last.to) { if (asleepIn(session) > asleepIn(last)) list[list.length - 1] = session; }
    else list.push(session);
    byOrigin.set(session.origin, list);
  }
  const total = (list: SleepSession[]) => list.reduce((sum, session) => sum + asleepIn(session), 0);
  const best = [...byOrigin.values()].sort((a, b) => total(b) - total(a))[0];
  if (!best || !total(best)) return null;
  const main = best.reduce((longest, session) => (asleepIn(session) > asleepIn(longest) ? session : longest));
  const known = main.stages.length > 0;
  return {
    minutes: Math.round(total(best) / MINUTE), from: main.from, to: main.to, stages: main.stages, heart: null, hrv: null,
    awakeMinutes: known ? Math.round(awakeIn(main) / MINUTE) : null, efficiency: known ? asleepIn(main) / (main.to - main.from) : null,
  };
}

/** Minutos por fase. O relógio que não separa as fases devolve lista vazia. */
export function stageMinutes(night: Night) {
  const order: Stage[] = ['deep', 'light', 'rem', 'awake'];
  if (!night.stages.some(({ stage }) => stage === 'deep' || stage === 'light' || stage === 'rem')) return [];
  return order.map((stage) => ({ stage, minutes: Math.round(night.stages.reduce((sum, span) => sum + (span.stage === stage ? span.to - span.from : 0), 0) / MINUTE) }));
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** De 0 em `zero` a 100 em `full`, sem passar dos limites. */
const ramp = (value: number, zero: number, full: number) => Math.min(1, Math.max(0, (value - zero) / (full - zero))) * 100;
/** O que falta sai da conta, em vez de valer zero. */
const weigh = (entries: { weight: number; part: Part }[]): Score => {
  const known = entries.filter(({ part }) => part.score !== null);
  const weight = known.reduce((sum, entry) => sum + entry.weight, 0);
  return { value: Math.round(known.reduce((sum, entry) => sum + entry.weight * entry.part.score!, 0) / weight), parts: entries.map(({ part }) => ({ ...part, score: part.score === null ? null : Math.round(part.score) })) };
};

/** Horas por idade da National Sleep Foundation, em minutos. Sem idade, usa a de adulto. */
export function sleepRange(age: number | null): [number, number] {
  if (age && age >= 65) return [420, 480];
  if (age && age < 18) return age < 14 ? [540, 660] : [480, 600];
  return [420, 540];
}

/** Hora de dormir em minutos depois das 18h, para a meia-noite não quebrar a conta. */
const bedtime = ({ from }: Night) => {
  const at = new Date(from);
  return (at.getHours() * 60 + at.getMinutes() - 18 * 60 + 1440) % 1440;
};
const before = (days: HealthDay[], index: number, count: number) => days.slice(Math.max(0, index - count), index);
const nights = (days: HealthDay[]) => days.flatMap(({ night }) => night ?? []);

export const sleepText = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
export const clock = (time: number) => new Date(time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Nota do Norbi: tempo (50), continuidade (25) e horário (25). As fases aparecem, mas não contam: o relógio erra muito nelas. */
export function sleepScore(days: HealthDay[], index: number, age: number | null): Score | null {
  const night = days[index]?.night;
  if (!night) return null;
  const [low, high] = sleepRange(age);
  const usual = nights(before(days, index, 14)).map(bedtime);
  const shift = usual.length >= 3 ? Math.abs(bedtime(night) - mean(usual)) : null;
  return weigh([
    { weight: 50, part: { label: 'Tempo de sono', detail: `${sleepText(night.minutes)} · referência de ${low / 60} a ${high / 60} h`, score: night.minutes > high ? 60 + ramp(night.minutes, high + 180, high) * 0.4 : ramp(night.minutes, low - 180, low) } },
    { weight: 25, part: { label: 'Sono sem interrupção', detail: night.efficiency === null ? 'O relógio não informou' : `${Math.round(night.efficiency * 100)}% do tempo dormindo`, score: night.efficiency === null ? null : ramp(night.efficiency, 0.6, 0.85) } },
    { weight: 25, part: { label: 'Horário de dormir', detail: shift === null ? 'Aparece depois de 3 noites' : shift <= 30 ? 'Perto do seu horário de sempre' : `${Math.round(shift)} min fora do seu horário`, score: shift === null ? null : ramp(shift, 150, 30) } },
  ]);
}

/** Nota do Norbi: a noite (50), as últimas noites (15), o coração dormindo (20) e o esforço de ontem (15), sempre contra o normal da própria pessoa. */
export function energyScore(days: HealthDay[], index: number, age: number | null): Score | null {
  const night = days[index]?.night;
  const slept = sleepScore(days, index, age);
  if (!night || !slept) return null;
  const recent = before(days, index, 6).flatMap((_, at) => sleepScore(days, Math.max(0, index - 6) + at, age)?.value ?? []);
  const past = nights(before(days, index, 14));
  const hearts = past.flatMap(({ heart }) => heart ?? []);
  const variations = past.flatMap(({ hrv }) => hrv ?? []);
  const beat = night.heart !== null && hearts.length >= 5 ? night.heart - mean(hearts) : null;
  const vary = night.hrv !== null && variations.length >= 5 ? night.hrv / mean(variations) : null;
  const heart = [...(beat === null ? [] : [ramp(beat, 12, 1)]), ...(vary === null ? [] : [ramp(vary, 0.5, 0.95)])];
  const yesterday = days[index - 1]?.activeKcal ?? null;
  const efforts = before(days, Math.max(0, index - 1), 14).flatMap(({ activeKcal }) => activeKcal ?? []);
  const load = yesterday !== null && efforts.length >= 5 && mean(efforts) > 0 ? yesterday / mean(efforts) : null;
  return weigh([
    { weight: 50, part: { label: 'Sono desta noite', detail: `Nota ${slept.value}`, score: slept.value } },
    { weight: 15, part: { label: 'Últimas noites', detail: recent.length >= 3 ? `Média ${Math.round(mean(recent))} em ${recent.length} noites` : 'Aparece depois de 3 noites', score: recent.length >= 3 ? mean(recent) : null } },
    { weight: 20, part: { label: 'Coração durante o sono', detail: beat !== null ? `${night.heart} bpm · o seu normal é ${Math.round(mean(hearts))}` : vary !== null ? 'Variação comparada com o seu normal' : 'Precisa de 5 noites com batimentos', score: heart.length ? mean(heart) : null } },
    { weight: 15, part: { label: 'Esforço de ontem', detail: load === null ? 'Aparece depois de alguns dias com gasto' : load > 1.25 ? 'Acima do seu normal' : 'Dentro do seu normal', score: load === null ? null : ramp(load, 3, 1.25) } },
  ]);
}

export const scoreWord = (value: number) => (value >= 80 ? 'Ótima' : value >= 60 ? 'Boa' : value >= 40 ? 'Regular' : 'Baixa');
/** Sugestão, nunca ordem: o treino da pessoa não muda sozinho. */
export const energyTip = (value: number) =>
  value >= 80 ? 'Bom dia para treinar com vontade.' : value >= 60 ? 'Dá para seguir o treino planejado.' : value >= 40 ? 'Se pesar, tire um pouco de carga ou de séries.' : 'Vá com calma hoje. Um treino leve ou um descanso também contam.';

export const metricOf = (days: HealthDay[], index: number, metric: Metric, age: number | null): number | null => {
  const day = days[index];
  if (!day) return null;
  return metric === 'steps' ? day.steps : metric === 'active' ? day.activeKcal : metric === 'sleep' ? day.night?.minutes ?? null : energyScore(days, index, age)?.value ?? null;
};

/** Média só dos dias com dado. Passos e gasto de hoje ainda não acabaram e ficam de fora. */
export function averageOf(days: HealthDay[], metric: Metric, age: number | null, [start, end] = [0, days.length]) {
  const stop = (metric === 'steps' || metric === 'active') && end === days.length ? end - 1 : end;
  const known = Array.from({ length: Math.max(0, stop - start) }, (_, at) => metricOf(days, start + at, metric, age)).filter((value) => value !== null);
  return known.length ? { value: Math.round(mean(known)), days: known.length } : null;
}

/** Faixa em que os estudos veem a maior parte do ganho (Paluch 2022). Sem idade, não escolhe por ela. */
export function stepRange(age: number | null): [number, number] | null {
  if (!age || age < 18) return null;
  return age >= 60 ? [6000, 8000] : [8000, 10000];
}

export function stepNote(average: number, range: [number, number] | null) {
  if (!range) return 'Diga a sua idade na avaliação para ver a faixa de referência.';
  if (average < range[0]) return `A faixa dos estudos para a sua idade começa em ${range[0].toLocaleString('pt-BR')}. Um pouco mais a cada semana já ajuda.`;
  return average <= range[1] ? 'Dentro da faixa dos estudos para a sua idade.' : 'Acima da faixa dos estudos para a sua idade.';
}

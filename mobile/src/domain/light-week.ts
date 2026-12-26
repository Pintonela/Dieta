/**
 * Séries por músculo na semana e semana leve. Só regras: o app pergunta o motivo antes de reduzir, sugere e a pessoa decide.
 * Estudos conferidos no PubMed em 24/12/2026 (ver `LIGHT_STUDIES`).
 */
import { ASSISTED } from './live-workout.ts';
import { BASE } from './nutri-base.ts';
import type { LiveExercise, LiveWorkout } from './live-workout.ts';
import type { Tiredness } from './health.ts';
import { localDateKey } from './orbe-state.ts';
import { MUSCLES } from './training-catalog.ts';
import { isDict, topSet, type Exercise, type SetDetail, type Workout } from './workouts.ts';

/** Séries de trabalho por músculo na semana: manter, crescer e o teto. O piso fica acima do mínimo dos estudos, por cautela. */
export const FLOOR = 6;
export const GROW = 10;
export const CEILING = 20;
export const LIGHT_STUDIES = BASE.filter(({ id }) => ['treino-manutencao', 'treino-semana-leve', 'treino-semana-parada', 'treino-volume-faixa'].includes(id));

const LIGHT_DAYS = 7;
const SKIPPED = new Set(['cardio', 'full_body', 'other', 'neck']);
/** Já trabalham junto nos exercícios grandes: poucas séries diretas não são um problema. */
export const HELPED = new Set(['upper_back', 'biceps', 'triceps', 'glutes', 'calves', 'abdominals', 'forearms', 'traps', 'lower_back', 'abductors', 'adductors']);

export type MuscleOf = (exercise: Pick<Exercise, 'templateId' | 'title'>) => string | null;
const keyOf = ({ templateId, title }: { templateId?: string; title: string }) => templateId || title;
const workOf = ({ details, sets }: Exercise) => (details ? details.filter(({ type }) => type !== 'warmup').length : sets ?? 0);

/** Só as séries diretas, sem aquecimento. `unknown`: séries de exercícios sem músculo conhecido. */
export function setsBetween(workouts: Workout[], muscleOf: MuscleOf, from: number, to: number) {
  const sets = new Map<string, number>();
  let unknown = 0;
  for (const workout of workouts) {
    const time = Date.parse(workout.startTime);
    if (time < from || time >= to) continue;
    for (const exercise of workout.exercises) {
      const muscle = muscleOf(exercise);
      if (!muscle) unknown += workOf(exercise);
      else if (!SKIPPED.has(muscle)) sets.set(muscle, (sets.get(muscle) ?? 0) + workOf(exercise));
    }
  }
  return { sets, unknown };
}

/** Começo do dia, `days` dias atrás. */
const dayStart = (now: Date, days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getTime();

export type MuscleWeek = { muscle: string; name: string; sets: number; note: string; level: 'pouco' | 'manter' | 'bom' | 'muito' };
export function muscleWeek(workouts: Workout[], muscleOf: MuscleOf, now = new Date()): { rows: MuscleWeek[]; unknown: number } {
  const { sets, unknown } = setsBetween(workouts, muscleOf, dayStart(now, 6), Infinity);
  const rows = [...sets].filter(([, count]) => count > 0).map(([muscle, count]): MuscleWeek => {
    const level = count > CEILING ? 'muito' : count >= GROW ? 'bom' : count >= FLOOR ? 'manter' : 'pouco';
    const note = level === 'muito' ? 'Bastante: veja se está recuperando' : level === 'bom' ? 'Bom para crescer' : level === 'manter' ? 'Bom para manter'
      : HELPED.has(muscle) ? 'Também trabalha em outros exercícios' : 'Pouco';
    return { muscle, name: MUSCLES[muscle] ?? muscle, sets: count, note, level };
  });
  return { rows: rows.sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name, 'pt-BR')), unknown };
}

/** Média das semanas com treino, nas últimas quatro. Semana parada não conta: diria que a pessoa treina menos do que treina. */
export function usualSets(workouts: Workout[], muscleOf: MuscleOf, now = new Date()) {
  const weeks = [0, 1, 2, 3].map((week) => setsBetween(workouts, muscleOf, dayStart(now, 7 * week + 6), week ? dayStart(now, 7 * week - 1) : Infinity).sets).filter(({ size }) => size);
  const usual = new Map<string, number>();
  for (const week of weeks) for (const [muscle, count] of week) usual.set(muscle, (usual.get(muscle) ?? 0) + count / weeks.length);
  return usual;
}

/** Metade do costume, sem ficar abaixo do piso. Quem já faz pouco não perde nada. */
export const lightTarget = (usual: number) => (usual <= FLOOR ? usual : Math.max(FLOOR, usual / 2));
const HALF = 0.5;

/** `shares`: quanto fica de cada exercício. Exercício que não está nela fica com a metade. */
export type LightWeek = { from: string; until: string; shares: Record<string, number> };
/** O motivo não é guardado: é assunto da pessoa. */
export type LightState = { week: LightWeek | null; /** Não perguntar de novo até este dia. */ quietUntil: string | null };
export const NO_LIGHT: LightState = { week: null, quietUntil: null };

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
export function parseLight(content: string | null): LightState {
  let raw: unknown = null;
  try {
    raw = JSON.parse(content ?? 'null');
  } catch {
    // Arquivo estragado: segue sem semana leve.
  }
  if (!isDict(raw)) return NO_LIGHT;
  const { week, quietUntil } = raw;
  return {
    quietUntil: isDay(quietUntil) ? quietUntil : null,
    week: isDict(week) && isDay(week.from) && isDay(week.until) ? {
      from: week.from, until: week.until,
      shares: Object.fromEntries(Object.entries(isDict(week.shares) ? week.shares : {}).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0 && entry[1] <= 1)),
    } : null,
  };
}
const later = (now: Date, days: number) => localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
export const activeWeek = ({ week }: LightState, now = new Date()) => (week && localDateKey(now) >= week.from && localDateKey(now) <= week.until ? week : null);
export const stayQuiet = (state: LightState, now = new Date()): LightState => ({ ...state, quietUntil: later(now, 7) });

export function startLight(workouts: Workout[], muscleOf: MuscleOf, now = new Date()): LightState {
  const usual = usualSets(workouts, muscleOf, now);
  const shares: Record<string, number> = {};
  for (const { startTime, exercises } of workouts) {
    if (Date.parse(startTime) < dayStart(now, 27)) continue;
    for (const exercise of exercises) {
      const count = usual.get(muscleOf(exercise) ?? '');
      if (count) shares[keyOf(exercise)] = lightTarget(count) / count;
    }
  }
  return { week: { from: localDateKey(now), until: later(now, LIGHT_DAYS - 1), shares }, quietUntil: later(now, 21) };
}
export const endLight = (state: LightState, now = new Date()): LightState => ({ ...stayQuiet(state, now), week: null });

const isWork = ({ type }: { type: SetDetail['type'] }) => type !== 'warmup';
/** Cuidado do corpo, alongamento e cardio já são leves. */
const canCut = ({ care, stretch, fields }: LiveExercise) => !care && !stretch && fields.includes('reps');
/** Tira séries do fim, nunca o exercício inteiro. O arredondamento passa de um exercício para o outro, para a soma da semana dar certo. */
export function lighten(live: LiveWorkout, week: LightWeek | null): LiveWorkout {
  if (!week) return live;
  let wanted = 0;
  let given = 0;
  return { ...live, exercises: live.exercises.map((exercise) => {
    const count = exercise.sets.filter(isWork).length;
    if (!canCut(exercise) || !count) return exercise;
    wanted += count * (week.shares[keyOf(exercise)] ?? HALF);
    const keep = Math.min(count, Math.max(1, Math.round(wanted - given)));
    given += keep;
    let seen = 0;
    return { ...exercise, light: true, sets: exercise.sets.filter((set) => !isWork(set) || ++seen <= keep) };
  }) };
}

/** Carga e repetições em um número só (fórmula de Epley), para comparar dias. */
const strength = (set: SetDetail | null) => (set?.weightKg && set.reps && set.reps <= 15 ? set.weightKg * (1 + set.reps / 30) : null);
/** Exercícios que caíram 5% ou mais nas duas últimas vezes. Um dia ruim não conta. */
export function droppedExercises(workouts: Workout[], now = new Date()): { names: string[]; seen: number } {
  const history = new Map<string, { title: string; days: { time: number; value: number }[] }>();
  for (const { startTime, exercises } of workouts) {
    const time = Date.parse(startTime);
    if (time < dayStart(now, 42)) continue;
    for (const exercise of exercises) {
      const value = ASSISTED.test(exercise.title) ? null : strength(topSet(exercise));
      if (value === null) continue;
      const entry = history.get(keyOf(exercise)) ?? { title: exercise.title, days: [] };
      entry.days.push({ time, value });
      history.set(keyOf(exercise), entry);
    }
  }
  const names: string[] = [];
  let seen = 0;
  for (const { title, days } of history.values()) {
    const [last, before, ...older] = days.sort((a, b) => b.time - a.time);
    if (!older.length || last.time < dayStart(now, 14)) continue;
    seen += 1;
    const best = Math.max(...older.map(({ value }) => value));
    if (last.value <= best * 0.95 && before.value <= best * 0.95) names.push(title);
  }
  return { names, seen };
}
/**
 * Vale perguntar: pelo menos dois exercícios caíram, e eles são a metade ou mais. O relógio é um sinal a mais: com a energia baixa na semana,
 * basta um exercício cair; com duas semanas assim, pergunta mesmo sem queda. Sem relógio, nada muda.
 */
export function asksReason(workouts: Workout[], state: LightState, now = new Date(), tired: Tiredness | null = null): 'treino' | 'relogio' | null {
  if (activeWeek(state, now) || (state.quietUntil && localDateKey(now) < state.quietUntil)) return null;
  const { names, seen } = droppedExercises(workouts, now);
  if (names.length >= 2 && names.length * 2 >= seen) return 'treino';
  const trained = workouts.some(({ startTime }) => Date.parse(startTime) >= dayStart(now, 14));
  return tired && trained && (names.length || tired.weeks === 2) ? 'relogio' : null;
}

export type Reason = 'cabeca' | 'sono' | 'comida' | 'corpo' | 'dor' | 'doente' | 'nenhum';
export const REASONS: { value: Reason; label: string }[] = [
  { value: 'cabeca', label: 'Pressão ou cabeça cheia' }, { value: 'sono', label: 'Dormindo mal' }, { value: 'comida', label: 'Comendo pouco' }, { value: 'corpo', label: 'Corpo cansado ou dolorido' },
  { value: 'dor', label: 'Dor em um lugar ou machucado' }, { value: 'doente', label: 'Doente ou com febre' }, { value: 'nenhum', label: 'Não sei dizer' },
];
export type Since = 'dias' | 'semanas';
export const SINCE: { value: Since; label: string }[] = [{ value: 'dias', label: 'Há poucos dias' }, { value: 'semanas', label: 'Há uma semana ou mais' }];

const TIPS: Partial<Record<Reason, string>> = {
  cabeca: 'Treine sem cobrar recorde. Se estiver pesado, converse com alguém de confiança ou com um profissional. O CVV atende de graça, a qualquer hora, no 188.',
  sono: 'Antes de mexer no treino, tente dormir e acordar no mesmo horário por alguns dias.',
  comida: 'Sem comida o corpo não se recupera. Veja se a sua dieta não está baixa demais.',
  corpo: 'Dor muscular que passa em poucos dias é normal. Se não passa, o corpo está pedindo descanso.',
};
/** `leve`: sugere a semana leve. `manter`: o treino fica como está. `parar` e `cuidar`: o caminho não é reduzir séries. */
export type Verdict = { kind: 'leve' | 'manter' | 'parar' | 'cuidar'; title: string; text: string; tips: string[] };
export function decide(reasons: Reason[], since: Since): Verdict {
  const has = (reason: Reason) => reasons.includes(reason);
  const tips = reasons.flatMap((reason) => TIPS[reason] ?? []);
  if (has('doente')) return { kind: 'parar', title: 'Descanse primeiro', text: 'Doente ou com febre, não treine. Volte com calma quando melhorar. Se piorar ou não passar, procure atendimento.', tips };
  if (has('dor')) return { kind: 'cuidar', title: 'Cuide da dor primeiro', text: 'Tirar séries não resolve uma dor no mesmo lugar. Pare o que dói. Se for forte ou não passar, procure um médico ou fisioterapeuta.', tips };
  if (since === 'dias') return { kind: 'manter', title: 'Mantenha o seu treino', text: 'Alguns dias ruins são normais e não querem dizer que o corpo deixou de se recuperar. Se continuar por mais de uma semana, volte aqui.', tips };
  if (has('corpo') || has('sono') || has('comida')) return { kind: 'leve', title: 'Uma semana leve pode ajudar', text: 'O corpo parece não estar conseguindo se recuperar. Por 7 dias, faça menos séries com a mesma carga.', tips };
  if (has('cabeca')) return { kind: 'manter', title: 'Pode ser a cabeça, e não o músculo', text: 'A pressão do dia a dia derruba o rendimento mesmo com o corpo descansado. Mantenha o treino, sem buscar recorde. Se preferir treinos mais curtos agora, a semana leve também serve.', tips };
  return { kind: 'leve', title: 'Vale testar uma semana leve', text: 'O rendimento caiu por mais de uma semana, sem um motivo claro. Sete dias com menos séries mostram se era cansaço acumulado.', tips };
}

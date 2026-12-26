/** Carga sugerida e recorde. Só regras: o que foi feito da última vez, a meta e o esforço anotado. */
import { ASSISTED, numbersOf, type LiveExercise } from './live-workout.ts';
import { localDateKey } from './orbe-state.ts';
import type { ExerciseHistory } from './training.ts';
import { TO_FAILURE } from './workout-plan.ts';
import { describeSet, topSet, type SetDetail } from './workouts.ts';

export type Advice = { move: 'up' | 'keep' | 'down'; weight: number; text: string; why: string };

const DAY_MS = 86_400_000;
/** Depois deste tempo sem o exercício, subir a carga é arriscado. */
const LONG_BREAK = 21;
/** Quanto da carga usar na volta, pelo tempo parado: [dias, parte da carga]. Valores cautelosos, para o profissional revisar. */
const RETURN: [number, number][] = [[120, 0.7], [60, 0.8], [LONG_BREAK, 0.9]];
/** Tantas repetições além do topo da meta pagam um salto grande de carga. */
const EXTRA_REPS = 3;
const kilos = (value: number) => `${String(Math.round(value * 100) / 100).replace('.', ',')} kg`;
/** Exercício assistido: nele, mais carga é mais ajuda. */
const isAssisted = ({ title, fields, assisted }: LiveExercise) => assisted || ASSISTED.test(title) || !fields.includes('weight') || !fields.includes('reps');
const stepOf = (title: string, weight: number) => (weight < 10 ? 1 : /dumbbell/i.test(title) ? 2 : 2.5);

/** Alguma série de trabalho que falta ainda não está na carga sugerida. */
export const canApply = ({ sets }: LiveExercise, { weight }: Advice) => sets.some((set) => !set.done && (set.type === 'normal' || set.type === 'failure') && Number(set.weight.replace(',', '.')) !== weight);

/** null quando não há base para sugerir: primeira vez, sem carga, cuidado com o corpo ou treino já começado. */
export function adviseLoad(exercise: LiveExercise, now = new Date()): Advice | null {
  if (isAssisted(exercise) || exercise.care || exercise.stretch) return null;
  const work = exercise.sets.filter(({ type }) => type === 'normal' || type === 'failure');
  if (!work.length || work.some(({ done }) => done)) return null;
  const last = exercise.last.filter(({ type, weightKg, reps }) => (type === 'normal' || type === 'failure' || type === null) && weightKg && reps);
  if (!last.length) return null;
  const weight = Math.max(...last.map(({ weightKg }) => weightKg!));
  const reps = last.filter(({ weightKg }) => weightKg === weight).map((set) => set.reps!);
  // Vale a série mais difícil: só a última pode ter ficado sem nota.
  const said = last.flatMap(({ rpe }) => rpe ?? []);
  const effort = said.length ? Math.max(...said) : null;
  // Fechou com back-off e não deu nota às pesadas: a queda da carga pode ter sido por cansaço.
  const unsure = effort === null && exercise.last.some(({ type }) => type === 'backoff');
  const goal = work[0].goal;
  const [from, to] = goal ? [goal[0] ?? goal[1]!, goal[1] ?? goal[0]!] : [null, null];
  const step = stepOf(exercise.title, weight);
  const keep = (text: string, why: string): Advice => ({ move: 'keep', weight, text, why });
  const nearest = (value: number) => Math.max(step, Math.min(weight - step, Math.round(value / step) * step));
  const raise = (why: string, ready = false): Advice => (step / weight > 0.1 && !ready
    // O próximo peso seria um salto grande: antes, mais repetições.
    ? keep(`${kilos(weight)}, com 1 ou 2 repetições a mais`, `${why} O próximo peso seria um salto grande${to === null ? '' : `: chegue a ${to + EXTRA_REPS} repetições em todas as séries e suba`}.`)
    : { move: 'up', weight: weight + step, text: `Suba para ${kilos(weight + step)}`, why });

  const idle = exercise.lastOn ? (now.getTime() - Date.parse(exercise.lastOn)) / DAY_MS : 0;
  if (idle > LONG_BREAK) {
    const back = nearest(weight * RETURN.find(([days]) => idle > days)![1]);
    const why = `Faz ${Math.round(idle)} dias que você não faz este exercício.`;
    return weight - step <= 0 ? keep(`Volte com ${kilos(weight)} ou menos`, `${why} Retome com calma.`)
      : { move: 'down', weight: back, text: `Volte com ${kilos(back)}`, why: `${why} Retome mais leve e suba nos próximos treinos.` };
  }
  if (exercise.light) return keep(`Mesma carga: ${kilos(weight)}`, 'Semana leve: menos séries. Pare quando ainda sobrarem 3 ou 4 repetições.');
  if (from === null || to === null) {
    if (effort === null) return null;
    if (effort <= 7) return raise(`Da última vez ainda sobravam 3 repetições ou mais.`);
    return effort < 9.5 ? keep(`${kilos(weight)}, tente 1 repetição a mais`, 'Da última vez sobrou pouco. Ganhe uma repetição antes de subir a carga.')
      : keep(`Repita ${kilos(weight)}`, 'Da última vez você foi até o limite. Firme esta carga antes de subir.');
  }
  // Sem todas as séries nesta carga, ainda não dá para dizer que ela ficou fácil.
  const backoffs = exercise.last.filter(({ type }) => type === 'backoff').length;
  const missing = last.length + backoffs < work.length;
  const complete = reps.length >= Math.min(work.length, last.length) && !missing;
  const top = reps.every((value) => value >= to);
  if (missing && top) return keep(`Repita ${kilos(weight)} em todas as séries`, `Da última vez foram ${last.length} de ${work.length} séries. Fazendo todas com ${to} repetições, a carga sobe.`);
  // Passou bem do topo em todas: o salto grande já cabe, mesmo no limite do esforço.
  if (complete && step / weight > 0.1 && reps.every((value) => value >= to + EXTRA_REPS)) return raise(`Você fez ${to + EXTRA_REPS} repetições ou mais em todas as séries com ${kilos(weight)}.`, true);
  if (complete && top) {
    // Quem treina até a falha de propósito sempre termina no limite: isso não segura a carga.
    return effort !== null && effort > 9 && !work[0].hint.includes(TO_FAILURE) ? keep(`Repita ${kilos(weight)}`, 'Você chegou à meta, mas no limite. Firme esta carga antes de subir.')
      : unsure ? keep(`Repita ${kilos(weight)}`, 'Você chegou à meta, mas fechou com back-off e não disse o esforço das séries pesadas. Diga hoje, e eu sugiro a próxima carga.')
        : raise(`Você fez ${from === to ? `as ${to} repetições` : `${to} repetições`} em todas as séries com ${kilos(weight)}.`);
  }
  if (reps[0] < from && (effort === null || effort > 8) && weight - step > 0) {
    // Pela carga máxima estimada (Epley), a carga em que a primeira série chega ao começo da meta.
    const lighter = nearest((weight * (1 + reps[0] / 30)) / (1 + from / 30));
    return { move: 'down', weight: lighter, text: `Baixe para ${kilos(lighter)}`, why: `Com ${kilos(weight)}, a primeira série ficou em ${reps[0]}, abaixo da meta de ${from}. Mais leve, você completa e volta a subir.` };
  }
  return keep(`${kilos(weight)}, tente 1 repetição a mais`, `Quando todas as séries chegarem a ${to}, a carga sobe.`);
}

/** Melhor marca antes deste treino: a maior carga ou, sem carga, mais repetições. */
export type Best = { set: SetDetail; date: string; /** O histórico lido não chega até o começo. */ partial?: boolean };
const beats = (set: SetDetail, best: SetDetail) => {
  const [now, before] = [set.weightKg ?? 0, best.weightKg ?? 0];
  return now > before || (now === before && (set.reps ?? 0) > (best.reps ?? 0));
};
const bestReps = (details: SetDetail[]) => details.filter(({ type, reps }) => type !== 'warmup' && reps).reduce<SetDetail | null>((top, set) => (!top || beats(set, top) ? set : top), null);

export function bestOf({ sessions }: Pick<ExerciseHistory, 'sessions'>, partial = false): Best | null {
  let best: Best | null = null;
  // Da mais antiga para a mais nova: em empate, vale a primeira vez.
  for (const { details, startTime } of [...sessions].reverse()) {
    const set = details && (topSet({ title: '', sets: null, details }) ?? bestReps(details));
    if (set && (!best || beats(set, best.set))) best = { set, date: localDateKey(new Date(startTime)), ...(partial ? { partial } : {}) };
  }
  return best;
}

/** A melhor série de hoje, se passou a marca. Sem histórico não há recorde: seria a primeira vez. */
export function recordOf(exercise: LiveExercise): { now: string; before: string; date: string; partial: boolean } | null {
  const { best, care, stretch } = exercise;
  if (!best || care || stretch || exercise.assisted || ASSISTED.test(exercise.title) || !exercise.fields.includes('reps')) return null;
  const done = exercise.sets.filter((set) => set.done && set.type !== 'warmup').map((set) => numbersOf(exercise, set));
  const top = bestReps(done);
  return top && beats(top, best.set) ? { now: describeSet(top)!, before: describeSet(best.set)!, date: best.date, partial: best.partial === true } : null;
}

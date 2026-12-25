/** Cardio por zona e tempo. A zona é a força do esforço; quem escolhe as duas coisas é a pessoa. */
import type { MuscleOf } from './light-week.ts';
import type { PlanSet } from './workout-plan.ts';
import type { Workout } from './workouts.ts';

export type Cardio = { zone: number; minutes: number };
export const CARDIO_MIN = 20;
export const CARDIO_MAX = 60;
export const DEFAULT_CARDIO: Cardio = { zone: 2, minutes: 30 };
/** `share`: faixa do batimento máximo. A conversa é o jeito de saber a zona sem relógio. */
export const ZONES: { zone: number; name: string; share: [number, number]; feel: string }[] = [
  { zone: 1, name: 'muito leve', share: [50, 60], feel: 'Dá para conversar e até cantar. Bom para descansar o corpo em movimento.' },
  { zone: 2, name: 'leve', share: [60, 70], feel: 'Dá para conversar sem parar para respirar. Constrói o fôlego e cansa pouco.' },
  { zone: 3, name: 'moderado', share: [70, 80], feel: 'Só dá para falar frases curtas.' },
  { zone: 4, name: 'forte, alta intensidade', share: [80, 90], feel: 'Só saem poucas palavras. É feito em blocos de 4 minutos, com descanso leve entre eles.' },
  { zone: 5, name: 'máximo, alta intensidade', share: [90, 100], feel: 'Não dá para falar. São tiros de 1 minuto, com 2 minutos leves entre eles.' },
];
export const zoneOf = (zone: number) => ZONES.find((entry) => entry.zone === zone) ?? ZONES[1];
export const HARD_ZONE = 4;
export type CardioWeek = { /** Zonas 4 e 5. */ high: number; /** Zona 3. */ mid: number; /** Zonas 1 e 2. */ low: number; /** Minutos sem zona informada. */ noZone: number; /** Cardios guardados só com a distância. */ noTime: number };
/** Minutos de cardio dos últimos 7 dias. O aquecimento e o fim leve contam como leve; as pausas não são guardadas. */
export function cardioWeek(workouts: Workout[], muscleOf: MuscleOf, now = new Date()): CardioWeek {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
  const seconds = { high: 0, mid: 0, low: 0, noZone: 0 };
  let noTime = 0;
  for (const { startTime, exercises } of workouts) {
    if (Date.parse(startTime) < from) continue;
    for (const exercise of exercises) {
      const muscle = muscleOf(exercise);
      if (muscle !== 'cardio' && (muscle || !exercise.zone)) continue;
      const details = exercise.details ?? [];
      if (!details.some(({ durationSeconds }) => durationSeconds)) noTime += 1;
      for (const { type, durationSeconds } of details) {
        const place = !exercise.zone ? 'noZone' : type === 'warmup' || exercise.zone < 3 ? 'low' : exercise.zone >= HARD_ZONE ? 'high' : 'mid';
        seconds[place] += durationSeconds ?? 0;
      }
    }
  }
  const minutes = (value: number) => Math.round(value / 60);
  return { high: minutes(seconds.high), mid: minutes(seconds.mid), low: minutes(seconds.low), noZone: minutes(seconds.noZone), noTime };
}

/** Batimentos estimados pela idade (208 menos 0,7 × idade). Varia de pessoa para pessoa. */
export function beatsOf(zone: number, age: number | null): [number, number] | null {
  if (!age || age < 12 || age > 100) return null;
  const top = 208 - 0.7 * age;
  const [from, to] = zoneOf(zone).share;
  return [Math.round((top * from) / 100), Math.round((top * to) / 100)];
}

export function checkCardio({ zone, minutes }: Cardio) {
  if (!ZONES.some((entry) => entry.zone === zone)) throw new Error('Escolha a zona do cardio.');
  if (!Number.isInteger(minutes) || minutes < CARDIO_MIN || minutes > CARDIO_MAX) throw new Error(`Escolha de ${CARDIO_MIN} a ${CARDIO_MAX} minutos de cardio.`);
}

/** Zonas 1 a 3 são contínuas. Nas fortes: 5 minutos leves, os blocos e o tempo que sobra bem leve. A soma é o tempo escolhido. */
export function cardioForm({ zone, minutes }: Cardio): { sets: PlanSet[]; rest: number; effort: string } {
  const seconds = minutes * 60;
  const { feel } = zoneOf(zone);
  if (zone < HARD_ZONE) return { sets: [{ warmup: false, reps: null, seconds }], rest: 0, effort: `Zona ${zone}. ${feel}` };
  const [block, rest, most] = zone === 4 ? [240, 120, 5] : [60, 120, 8];
  const warm = 300;
  const rounds = Math.min(most, Math.floor((seconds - warm - rest - 60) / (block + rest)));
  const easy = seconds - warm - rounds * block - (rounds + 1) * rest;
  return {
    sets: [{ warmup: true, reps: null, seconds: warm }, ...Array.from({ length: rounds }, () => ({ warmup: false, reps: null, seconds: block })), { warmup: true, reps: null, seconds: easy }],
    rest, effort: `Zona ${zone}. ${feel}`,
  };
}

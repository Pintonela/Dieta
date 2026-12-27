import { SLICE, type HeartSlice } from '@/domain/heart';
import { healthWindows, nightOf, type HealthDay, type HealthStatus, type Stage, type WatchWorkout } from '@/domain/health';

/** O navegador não alcança o relógio. No teste local, `localStorage['teste-relogio'] = 'ask' | 'ready' | 'sem-sinais' | 'cansado'` mostra dados inventados. */
const fake = () => (typeof __DEV__ !== 'undefined' && __DEV__ ? localStorage.getItem('teste-relogio') : null);
export const healthSupported = fake() !== null;

export const healthStatus = async (): Promise<HealthStatus> => (fake() === 'ask' ? 'ask' : fake() ? 'ready' : 'off');
export const signalsGranted = async () => fake() === 'ready';
export async function askHealth(): Promise<HealthStatus> {
  if (fake()) localStorage.setItem('teste-relogio', 'ready');
  return healthStatus();
}
export const openHealthSettings = () => {};

const CYCLE: [Stage, number][] = [['light', 22], ['deep', 26], ['light', 18], ['rem', 17], ['awake', 4]];
export const healthPartial = () => false;
export async function readHealth(now = new Date()): Promise<HealthDay[]> {
  return healthWindows(now).map(({ date, day, night }, index) => {
    const tired = fake() === 'cansado' && index > 9;
    const wave = Math.round(Math.sin(index * 1.7) * 40);
    const from = night[0].getTime() + (290 + wave) * 60_000;
    const stages: { stage: Stage; from: number; to: number }[] = [];
    let at = from;
    for (let round = 0; round < (tired ? 2 : 5) - (index % 6 === 2 ? 1 : 0); round += 1) for (const [stage, minutes] of CYCLE) {
      const to = at + (stage === 'deep' ? Math.max(6, minutes - round * 5) : stage === 'rem' ? minutes + round * 4 : minutes) * 60_000;
      stages.push({ stage, from: at, to });
      at = to;
    }
    const slept = index % 9 === 4 ? null : nightOf([{ from, to: at, origin: 'teste', stages }], [night[0], new Date(night[0].getTime() + 86_400_000)]);
    return {
      date, vo2: index % 10 === 6 && fake() === 'ready' ? 41.5 + index / 10 : null, steps: index % 11 === 5 ? null : index === 29 ? 5240 : 7600 + wave * 70 + (index % 7) * 260, activeKcal: index % 11 === 5 ? null : 380 + wave * 4 + (day[0].getDay() === 0 ? 150 : 0),
      totalKcal: index % 11 === 5 ? null : 2250 + wave * 6,
      night: slept && fake() === 'ready' ? { ...slept, heart: 56 + (index % 4), rest: 50 + (index % 3), signals: { hrv: 44 + (index % 5) * 2, breath: 14 + (index % 3) * 0.3, oxygen: 96 - (index % 2), skin: index % 4 === 0 ? null : (index % 5) * 0.1 - 0.2 } } : slept,
    };
  });
}

/** Um dia comum, com caminhada ao meio-dia. Em 'cansado', hoje o coração fica mais rápido à tarde. */
export async function readHeart(_count = 30, now = new Date()): Promise<HeartSlice[] | null> {
  if (fake() === 'sem-sinais') return null;
  return healthWindows(now).flatMap(({ day: [start, end] }, index) => Array.from({ length: Math.floor((end.getTime() - start.getTime()) / SLICE) }, (_, at) => {
    const hour = at / 6;
    const walking = hour >= 12 && hour < 12.7;
    const tense = index === 29 && fake() === 'cansado' && hour >= 13 ? 16 : 0;
    const bpm = Math.round((hour < 6 ? 54 : walking ? 105 : 70 + 4 * Math.sin(hour)) + 3 * Math.sin(at * 2.3 + index) + tense);
    return { from: start.getTime() + at * SLICE, bpm, low: bpm - 6, high: bpm + 9, steps: walking ? 900 : 0 };
  }));
}

export const readWorkout = async (from: number, to: number): Promise<WatchWorkout> => (!fake() || fake() === 'ask' ? 'off' : fake() === 'sem-sinais' ? { kcal: null, heart: null, peak: null, beats: [] } : { kcal: Math.round((to - from) / 60_000 * 5.5), heart: 118, peak: 152, beats: Array.from({ length: Math.floor((to - from) / 10_000) }, (_, index) => ({ at: from + index * 10_000, bpm: Math.round(125 + 35 * Math.sin(index / 14)) })) });

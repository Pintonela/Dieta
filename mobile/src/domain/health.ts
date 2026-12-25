/** Dados do relógio, lidos do Health Connect. `null` é ausente: nunca vira zero. */
import { localDateKey } from './orbe-state.ts';

export type HealthDay = { date: string; steps: number | null; sleepMinutes: number | null; activeKcal: number | null };
export type HealthStatus = 'off' | 'install' | 'ask' | 'ready';
export const HEALTH_DAYS = 7;

/** Do dia mais antigo até hoje. O sono conta no dia em que a pessoa acordou: das 18h da véspera às 18h. */
export function healthWindows(now = new Date()) {
  return Array.from({ length: HEALTH_DAYS }, (_, index) => {
    const at = (day: number, hour = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - HEALTH_DAYS + 1 + index + day, hour);
    const until = (end: Date) => (end > now ? now : end);
    return { date: localDateKey(at(0)), day: [at(0), until(at(1))] as const, night: [at(-1, 18), until(at(0, 18))] as const };
  });
}

/** O Health Connect responde 0 também quando ninguém gravou nada: só vale se alguma origem mandou o dado. */
export const measuredTotal = (value: unknown, origins: unknown, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max && Array.isArray(origins) && origins.length ? Math.round(value) : null;

/** Média só dos dias completos com dado. Hoje ainda não acabou e fica de fora. */
export function averageOf(days: HealthDay[], field: 'steps' | 'sleepMinutes' | 'activeKcal') {
  const known = days.slice(0, field === 'sleepMinutes' ? undefined : -1).flatMap((day) => day[field] ?? []);
  return known.length ? { value: Math.round(known.reduce((sum, value) => sum + value, 0) / known.length), days: known.length } : null;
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

export const sleepText = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;

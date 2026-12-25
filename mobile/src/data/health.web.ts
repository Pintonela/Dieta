import { healthWindows, type HealthDay, type HealthStatus } from '@/domain/health';

/** O navegador não alcança o relógio. No teste local, `localStorage['teste-relogio'] = 'ask' | 'ready'` mostra dados inventados. */
const fake = () => (typeof __DEV__ !== 'undefined' && __DEV__ ? (localStorage.getItem('teste-relogio') as HealthStatus | null) : null);
export const healthSupported = fake() !== null;

export const healthStatus = async (): Promise<HealthStatus> => fake() ?? 'off';
export async function askHealth(): Promise<HealthStatus> {
  if (fake()) localStorage.setItem('teste-relogio', 'ready');
  return healthStatus();
}
export const openHealthSettings = () => {};
export async function readHealth(now = new Date()): Promise<HealthDay[]> {
  const steps = [7200, null, 9100, 4300, 11250, 8000, 3100];
  return healthWindows(now).map(({ date }, index) => ({ date, steps: steps[index], sleepMinutes: index === 2 ? null : 400 + index * 9, activeKcal: null }));
}

import { Platform, TurboModuleRegistry } from 'react-native';
import type * as HealthConnect from 'react-native-health-connect';

import { HEALTH_DAYS, healthWindows, measuredTotal, nightOf, stageOf, type HealthDay, type HealthStatus, type Night, type SleepSession } from '@/domain/health';
import { localDateKey } from '@/domain/orbe-state';

const read = <T extends string>(recordType: T) => ({ accessType: 'read' as const, recordType });
const BASIC = [read('Steps'), read('SleepSession'), read('ActiveCaloriesBurned')];
const HEART = [read('HeartRate'), read('HeartRateVariabilityRmssd')];

/** O Expo Go e o iPhone não trazem o módulo. Conferir antes evita que carregar a biblioteca derrube o app. */
export const healthSupported = Platform.OS === 'android' && TurboModuleRegistry.get('HealthConnect') !== null;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const library = () => require('react-native-health-connect') as typeof HealthConnect;

type Granted = { recordType?: string }[];
const has = (granted: Granted, wanted: { recordType: string }[]) => wanted.some(({ recordType }) => granted.some((entry) => entry.recordType === recordType));
const someGranted = (granted: Granted): HealthStatus => (has(granted, BASIC) ? 'ready' : 'ask');

export async function healthStatus(): Promise<HealthStatus> {
  if (!healthSupported) return 'off';
  const { getGrantedPermissions, getSdkStatus, initialize, SdkAvailabilityStatus } = library();
  const sdk = await getSdkStatus();
  if (sdk === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'install';
  if (sdk !== SdkAvailabilityStatus.SDK_AVAILABLE || !(await initialize())) return 'off';
  return someGranted(await getGrantedPermissions());
}

/** Quem ligou o relógio antes dos batimentos precisa autorizar de novo. */
export const heartGranted = async () => has(await library().getGrantedPermissions(), HEART);

/** Só leitura: o Norbi nunca grava no Health Connect. */
export async function askHealth(): Promise<HealthStatus> {
  kept = null;
  await library().requestPermission([...BASIC, ...HEART]);
  return someGranted(await library().getGrantedPermissions());
}

export const openHealthSettings = () => {
  kept = null;
  library().openHealthConnectSettings();
};

type Span = readonly [Date, Date];
const filter = ([start, end]: Span) => ({ operator: 'between' as const, startTime: start.toISOString(), endTime: end.toISOString() });

async function readSessions(range: Span): Promise<SleepSession[]> {
  const { records } = await library().readRecords('SleepSession', { timeRangeFilter: filter(range) });
  return records.map(({ startTime, endTime, stages, metadata }) => ({
    from: Date.parse(startTime), to: Date.parse(endTime), origin: metadata?.dataOrigin ?? '',
    stages: (stages ?? []).map((span) => ({ stage: stageOf(span.stage), from: Date.parse(span.startTime), to: Date.parse(span.endTime) })).sort((a, b) => a.from - b.from),
  }));
}

/** Coração só durante o sono principal: é o momento mais parecido entre um dia e outro. */
async function withHeart(night: Night): Promise<Night> {
  const { aggregateRecord, readRecords } = library();
  const timeRangeFilter = filter([new Date(night.from), new Date(night.to)]);
  const [rate, variation] = await Promise.all([
    aggregateRecord({ recordType: 'HeartRate', timeRangeFilter }).catch(() => null),
    readRecords('HeartRateVariabilityRmssd', { timeRangeFilter }).catch(() => null),
  ]);
  const values = (variation?.records ?? []).map(({ heartRateVariabilityMillis }) => heartRateVariabilityMillis).filter((value) => value > 0 && value < 400);
  return { ...night, heart: measuredTotal(rate?.BPM_AVG, rate?.dataOrigins, 220) || null, hrv: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null };
}

/** A soma do Health Connect já junta celular e relógio sem contar duas vezes. Um tipo negado fica ausente. */
async function readDays(now: Date, count: number, heart: boolean): Promise<HealthDay[]> {
  const { aggregateRecord } = library();
  const windows = healthWindows(now, count);
  // Começa um dia antes para pegar inteiro o sono que atravessa a primeira noite.
  const sessions = await readSessions([new Date(windows[0].night[0].getTime() - 86_400_000), now]).catch(() => []);
  return Promise.all(windows.map(async ({ date, day, night }) => {
    const slept = nightOf(sessions, night);
    const [steps, active, full] = await Promise.all([
      aggregateRecord({ recordType: 'Steps', timeRangeFilter: filter(day) }).catch(() => null),
      aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter: filter(day) }).catch(() => null),
      slept && heart ? withHeart(slept) : slept,
    ]);
    return { date, steps: measuredTotal(steps?.COUNT_TOTAL, steps?.dataOrigins, 200_000), activeKcal: measuredTotal(active?.ACTIVE_CALORIES_TOTAL?.inKilocalories, active?.dataOrigins, 20_000), night: full };
  }));
}

/** Só na memória. O Android limita quantas leituras o app faz: a cada volta, relê apenas os 2 últimos dias. */
let kept: { at: number; days: HealthDay[] } | null = null;
export async function readHealth(heart: boolean, now = new Date()): Promise<HealthDay[]> {
  const fresh = kept && now.getTime() - kept.at < 3_600_000 && kept.days.at(-1)?.date === localDateKey(now) ? kept : null;
  const days = fresh ? [...fresh.days.slice(0, -2), ...(await readDays(now, 2, heart))] : await readDays(now, HEALTH_DAYS, heart);
  kept = { at: fresh?.at ?? now.getTime(), days };
  return days;
}

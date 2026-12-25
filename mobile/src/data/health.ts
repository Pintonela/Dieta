import { Platform, TurboModuleRegistry } from 'react-native';
import type * as HealthConnect from 'react-native-health-connect';

import { HEALTH_DAYS, healthWindows, measuredTotal, nightOf, signalIn, stageOf, type HealthDay, type HealthStatus, type Night, type Reading, type Signals, type SleepSession, type WatchWorkout } from '@/domain/health';
import { localDateKey } from '@/domain/orbe-state';

const read = <T extends string>(recordType: T) => ({ accessType: 'read' as const, recordType });
const BASIC = [read('Steps'), read('SleepSession'), read('ActiveCaloriesBurned')];
const EXTRA = [read('HeartRate'), read('HeartRateVariabilityRmssd'), read('RespiratoryRate'), read('OxygenSaturation')];
/** Nem todo celular tem este tipo. Por isso a falta dele não faz o Norbi pedir de novo. */
const SKIN = read('SkinTemperature');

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

/** Quem ligou o relógio numa versão anterior precisa autorizar os sinais novos. */
export async function signalsGranted() {
  const granted = await library().getGrantedPermissions();
  return EXTRA.every((entry) => has(granted, [entry]));
}

/** Só leitura: o Norbi nunca grava no Health Connect. */
export async function askHealth(): Promise<HealthStatus> {
  kept = null;
  await library().requestPermission([...BASIC, ...EXTRA, SKIN]);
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

/** Um período inteiro de uma vez, em páginas: gasta bem menos da cota do Android do que perguntar noite por noite. */
async function readAll<T extends 'HeartRateVariabilityRmssd' | 'RespiratoryRate' | 'OxygenSaturation' | 'SkinTemperature'>(recordType: T, range: Span) {
  const all: HealthConnect.RecordResult<T>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 8; page += 1) {
    const result: HealthConnect.ReadRecordsResult<T> = await library().readRecords(recordType, { timeRangeFilter: filter(range), ascendingOrder: false, ...(pageToken ? { pageToken } : {}) });
    all.push(...result.records);
    pageToken = result.pageToken;
    if (!pageToken) break;
  }
  return all;
}

async function readSignals(range: Span): Promise<Record<keyof Signals, Reading[]>> {
  const instant = (time: string, value: number) => ({ from: Date.parse(time), to: Date.parse(time), value });
  const [hrv, breath, oxygen, skin] = await Promise.all([
    readAll('HeartRateVariabilityRmssd', range).then((all) => all.map((entry) => instant(entry.time, entry.heartRateVariabilityMillis))).catch(() => []),
    readAll('RespiratoryRate', range).then((all) => all.map((entry) => instant(entry.time, entry.rate))).catch(() => []),
    readAll('OxygenSaturation', range).then((all) => all.map((entry) => instant(entry.time, entry.percentage))).catch(() => []),
    readAll('SkinTemperature', range).then((all) => all.flatMap(({ deltas }) => deltas.map(({ time, delta }) => instant(time, delta.inCelsius)))).catch(() => []),
  ]);
  return { hrv, breath, oxygen, skin };
}

/** Só durante o sono principal: é o momento mais parecido entre um dia e outro. */
async function withSignals(night: Night, readings: Record<keyof Signals, Reading[]>): Promise<Night> {
  const rate = await library().aggregateRecord({ recordType: 'HeartRate', timeRangeFilter: filter([new Date(night.from), new Date(night.to)]) }).catch(() => null);
  const pick = (key: keyof Signals) => signalIn(readings[key], night, key);
  return { ...night, heart: measuredTotal(rate?.BPM_AVG, rate?.dataOrigins, 220) || null, signals: { hrv: pick('hrv'), breath: pick('breath'), oxygen: pick('oxygen'), skin: pick('skin') } };
}

/** A soma do Health Connect já junta celular e relógio sem contar duas vezes. Um tipo negado fica ausente. */
async function readDays(now: Date, count: number): Promise<HealthDay[]> {
  const { aggregateRecord } = library();
  const windows = healthWindows(now, count);
  // Começa um dia antes para pegar inteiro o sono que atravessa a primeira noite.
  const range = [new Date(windows[0].night[0].getTime() - 86_400_000), now] as const;
  const [sessions, readings] = await Promise.all([readSessions(range).catch(() => []), readSignals(range)]);
  return Promise.all(windows.map(async ({ date, day, night }) => {
    const slept = nightOf(sessions, night);
    const [steps, active, full] = await Promise.all([
      aggregateRecord({ recordType: 'Steps', timeRangeFilter: filter(day) }).catch(() => null),
      aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter: filter(day) }).catch(() => null),
      slept && withSignals(slept, readings),
    ]);
    return { date, steps: measuredTotal(steps?.COUNT_TOTAL, steps?.dataOrigins, 200_000), activeKcal: measuredTotal(active?.ACTIVE_CALORIES_TOTAL?.inKilocalories, active?.dataOrigins, 20_000), night: full };
  }));
}

/** Só na memória. O Android limita quantas leituras o app faz: a cada volta, relê apenas os 2 últimos dias. */
let kept: { at: number; days: HealthDay[] } | null = null;
export async function readHealth(now = new Date()): Promise<HealthDay[]> {
  const fresh = kept && now.getTime() - kept.at < 3_600_000 && kept.days.at(-1)?.date === localDateKey(now) ? kept : null;
  const days = fresh ? [...fresh.days.slice(0, -2), ...(await readDays(now, 2))] : await readDays(now, HEALTH_DAYS);
  kept = { at: fresh?.at ?? now.getTime(), days };
  return days;
}

const workouts = new Map<string, WatchWorkout>();
export async function readWorkout(from: number, to: number): Promise<WatchWorkout> {
  const key = `${from}:${to}`;
  const known = workouts.get(key);
  if (known) return known;
  if (!(to > from) || (await healthStatus()) !== 'ready') return 'off';
  const timeRangeFilter = filter([new Date(from), new Date(to)]);
  const [active, rate] = await Promise.all([
    library().aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter }).catch(() => null),
    library().aggregateRecord({ recordType: 'HeartRate', timeRangeFilter }).catch(() => null),
  ]);
  const reading = {
    kcal: measuredTotal(active?.ACTIVE_CALORIES_TOTAL?.inKilocalories, active?.dataOrigins, 5_000) || null,
    heart: measuredTotal(rate?.BPM_AVG, rate?.dataOrigins, 240) || null, peak: measuredTotal(rate?.BPM_MAX, rate?.dataOrigins, 240) || null,
  };
  // O relógio pode mandar o resto mais tarde: só guarda o treino que já tem um dia.
  if (Date.now() - to > 86_400_000) workouts.set(key, reading);
  return reading;
}

import { Platform, TurboModuleRegistry } from 'react-native';
import type * as HealthConnect from 'react-native-health-connect';

import { HEALTH_DAYS, healthWindows, mean, measuredTotal, nightOf, restIn, signalIn, stageOf, type HealthDay, type HealthStatus, type Night, type Reading, type Signals, type SleepSession, type WatchWorkout } from '@/domain/health';
import { localDateKey } from '@/domain/orbe-state';
import { beatsWithin } from '@/domain/readiness';

const read = <T extends string>(recordType: T) => ({ accessType: 'read' as const, recordType });
const BASIC = [read('Steps'), read('SleepSession'), read('ActiveCaloriesBurned')];
/** O dia inteiro, com o corpo parado. Alguns relógios, como os da Samsung, podem mandar só este. */
const TOTAL = read('TotalCaloriesBurned');
const EXTRA = [TOTAL, read('HeartRate'), read('HeartRateVariabilityRmssd'), read('RespiratoryRate'), read('OxygenSaturation')];
/** Nem todo celular tem este tipo. Por isso a falta dele não faz o Norbi pedir de novo. */
const SKIN = read('SkinTemperature');
const BREATH = read('Vo2Max');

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
  return [...BASIC, ...EXTRA].every((entry) => has(granted, [entry]));
}

/** Só leitura: o Norbi nunca grava no Health Connect. */
export async function askHealth(): Promise<HealthStatus> {
  kept = null;
  await library().requestPermission([...BASIC, ...EXTRA, SKIN, BREATH]);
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
async function readAll<T extends 'HeartRateVariabilityRmssd' | 'RespiratoryRate' | 'OxygenSaturation' | 'SkinTemperature' | 'HeartRate' | 'Vo2Max'>(recordType: T, range: Span, access?: Access) {
  const all: HealthConnect.RecordResult<T>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const result: HealthConnect.ReadRecordsResult<T> = await library().readRecords(recordType, { timeRangeFilter: filter(range), ascendingOrder: false, ...(pageToken ? { pageToken } : {}) });
    all.push(...result.records);
    pageToken = result.pageToken;
    if (!pageToken) break;
  }
  // Sobrou página: faltam as noites mais antigas.
  if (pageToken && access) access.partial = true;
  return all;
}

/** O que a pessoa liberou. Tipo negado fica ausente; tipo liberado que falha é falha, e não "sem dados". */
type Access = { may: (type: string) => boolean; /** Um sinal secundário falhou: a leitura vale, mas logo é refeita. */ partial: boolean };
const extra = async <T,>(access: Access, type: string, get: () => Promise<T>, none: T): Promise<T> => {
  if (!access.may(type)) return none;
  try {
    return await get();
  } catch {
    access.partial = true;
    return none;
  }
};

async function readSignals(range: Span, access: Access): Promise<Record<keyof Signals, Reading[]>> {
  const instant = (time: string, value: number) => ({ from: Date.parse(time), to: Date.parse(time), value });
  const [hrv, breath, oxygen, skin] = await Promise.all([
    extra(access, 'HeartRateVariabilityRmssd', () => readAll('HeartRateVariabilityRmssd', range, access).then((all) => all.map((entry) => instant(entry.time, entry.heartRateVariabilityMillis))), []),
    extra(access, 'RespiratoryRate', () => readAll('RespiratoryRate', range, access).then((all) => all.map((entry) => instant(entry.time, entry.rate))), []),
    extra(access, 'OxygenSaturation', () => readAll('OxygenSaturation', range, access).then((all) => all.map((entry) => instant(entry.time, entry.percentage))), []),
    extra(access, 'SkinTemperature', () => readAll('SkinTemperature', range, access).then((all) => all.flatMap(({ deltas }) => deltas.map(({ time, delta }) => instant(time, delta.inCelsius)))), []),
  ]);
  return { hrv, breath, oxygen, skin };
}

/** Só durante o sono principal: é o momento mais parecido entre um dia e outro. */
async function withSignals(night: Night, readings: Record<keyof Signals, Reading[]>, access: Access): Promise<Night> {
  // De 10 em 10 minutos: a média é da noite, e o menor trecho é o coração em repouso, sem o ruído de uma batida só.
  const slices = await extra(access, 'HeartRate', () => library().aggregateGroupByDuration({ recordType: 'HeartRate', timeRangeFilter: filter([new Date(night.from), new Date(night.to)]), timeRangeSlicer: { duration: 'MINUTES', length: 10 } }), []);
  const beats = slices.flatMap(({ result }) => measuredTotal(result.BPM_AVG, result.dataOrigins, 220) || []);
  const pick = (key: keyof Signals) => signalIn(readings[key], night, key);
  return { ...night, heart: beats.length ? Math.round(mean(beats)) : null, rest: restIn(beats), signals: { hrv: pick('hrv'), breath: pick('breath'), oxygen: pick('oxygen'), skin: pick('skin') } };
}

const DAYS_AT_ONCE = 3;
/** A soma do Health Connect já junta celular e relógio sem contar duas vezes. */
async function readDays(now: Date, count: number, access: Access): Promise<HealthDay[]> {
  const { aggregateRecord } = library();
  const windows = healthWindows(now, count);
  // Começa um dia antes para pegar inteiro o sono que atravessa a primeira noite.
  const range = [new Date(windows[0].night[0].getTime() - 86_400_000), now] as const;
  const [sessions, readings, breaths] = await Promise.all([access.may('SleepSession') ? readSessions(range) : [], readSignals(range, access), extra(access, 'Vo2Max', () => readAll('Vo2Max', range, access), [])]);
  const vo2 = new Map(breaths.flatMap(({ time, vo2MillilitersPerMinuteKilogram: value }) => (value >= 10 && value <= 95 ? [[localDateKey(new Date(time)), value] as const] : [])).reverse());
  const readDay = async ({ date, day, night }: (typeof windows)[number]): Promise<HealthDay> => {
    const slept = nightOf(sessions, night);
    const [steps, active, total, full] = await Promise.all([
      access.may('Steps') ? aggregateRecord({ recordType: 'Steps', timeRangeFilter: filter(day) }) : null,
      access.may('ActiveCaloriesBurned') ? aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter: filter(day) }) : null,
      extra(access, 'TotalCaloriesBurned', () => aggregateRecord({ recordType: 'TotalCaloriesBurned', timeRangeFilter: filter(day) }), null),
      slept && withSignals(slept, readings, access),
    ]);
    return { date, vo2: vo2.get(date) ?? null, steps: measuredTotal(steps?.COUNT_TOTAL, steps?.dataOrigins, 200_000), activeKcal: measuredTotal(active?.ACTIVE_CALORIES_TOTAL?.inKilocalories, active?.dataOrigins, 20_000), totalKcal: measuredTotal(total?.ENERGY_TOTAL?.inKilocalories, total?.dataOrigins, 20_000), night: full };
  };
  // Poucos dias por vez: os 30 juntos eram mais de 100 consultas ao mesmo tempo, e o celular engasgava.
  const days: HealthDay[] = [];
  for (let at = 0; at < windows.length; at += DAYS_AT_ONCE) days.push(...(await Promise.all(windows.slice(at, at + DAYS_AT_ONCE).map(readDay))));
  return days;
}

/** Só na memória. O Android limita quantas leituras o app faz: a cada volta, relê apenas os 2 últimos dias. */
let partial = false;
/** Trocar de aba ou voltar ao app logo em seguida não relê o relógio, se o dia já tiver passos e noite. */
const QUIET_MS = 120_000;
/** O relógio quase nunca muda os dias antigos: os 30 são relidos poucas vezes por dia. */
const FULL_MS = 6 * 3_600_000;
let kept: { at: number; read: number; days: HealthDay[]; partial: boolean } | null = null;
let reading: Promise<HealthDay[]> | null = null;
/** Duas telas pedindo juntas usam a mesma leitura. */
export function readHealth(now = new Date()): Promise<HealthDay[]> {
  reading ??= readOnce(now).finally(() => { reading = null; });
  return reading;
}
async function readOnce(now: Date): Promise<HealthDay[]> {
  const fresh = kept && now.getTime() - kept.at < FULL_MS && kept.days.at(-1)?.date === localDateKey(now) ? kept : null;
  const last = fresh?.days.at(-1);
  if (fresh && last?.steps && last.night && now.getTime() - fresh.read < QUIET_MS) return fresh.days;
  const granted = await library().getGrantedPermissions();
  const access: Access = { may: (type) => has(granted, [{ recordType: type }]), partial: false };
  const days = fresh ? [...fresh.days.slice(0, -2), ...(await readDays(now, 2, access))] : await readDays(now, HEALTH_DAYS, access);
  // Reler só dois dias não completa as noites que faltaram antes: o aviso fica até a leitura inteira.
  partial = access.partial || Boolean(fresh?.partial);
  // Leitura incompleta vale só 5 minutos: tempo para o Android liberar mais consultas.
  kept = { at: access.partial ? now.getTime() - FULL_MS + 300_000 : fresh?.at ?? now.getTime(), read: now.getTime(), days, partial };
  return days;
}
/** Algum sinal liberado não pôde ser lido agora: o que falta na tela é falha da leitura, e não do relógio. */
export const healthPartial = () => partial;

/** Dois aparelhos no mesmo treino: vale o que mediu mais, para não misturar os batimentos. */
function oneOrigin<T extends { samples: unknown[]; metadata?: { dataOrigin?: string } }>(records: T[]): T[] {
  const byOrigin = new Map<string, T[]>();
  for (const record of records) byOrigin.set(record.metadata?.dataOrigin ?? '', [...(byOrigin.get(record.metadata?.dataOrigin ?? '') ?? []), record]);
  const size = (list: T[]) => list.reduce((sum, { samples }) => sum + samples.length, 0);
  return [...byOrigin.values()].sort((a, b) => size(b) - size(a))[0] ?? [];
}

const workouts = new Map<string, WatchWorkout>();
export async function readWorkout(from: number, to: number): Promise<WatchWorkout> {
  const key = `${from}:${to}`;
  const known = workouts.get(key);
  if (known) return known;
  if (!(to > from) || (await healthStatus()) !== 'ready') return 'off';
  const timeRangeFilter = filter([new Date(from), new Date(to)]);
  let failed = false;
  const none = () => { failed = true; return null; };
  const [active, rate, records] = await Promise.all([
    library().aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter }).catch(none),
    library().aggregateRecord({ recordType: 'HeartRate', timeRangeFilter }).catch(none),
    readAll('HeartRate', [new Date(from), new Date(to)]).catch(none),
  ]);
  const found = {
    kcal: measuredTotal(active?.ACTIVE_CALORIES_TOTAL?.inKilocalories, active?.dataOrigins, 5_000) || null,
    heart: measuredTotal(rate?.BPM_AVG, rate?.dataOrigins, 240) || null, peak: measuredTotal(rate?.BPM_MAX, rate?.dataOrigins, 240) || null,
    beats: beatsWithin(oneOrigin(records ?? []).flatMap(({ samples }) => samples.map(({ time, beatsPerMinute }) => ({ at: Date.parse(time), bpm: beatsPerMinute }))), from, to),
  };
  // O relógio pode mandar o resto mais tarde: só guarda o treino que já tem um dia.
  if (Date.now() - to > 86_400_000 && !failed) workouts.set(key, found);
  return found;
}

import { Platform, TurboModuleRegistry } from 'react-native';
import type * as HealthConnect from 'react-native-health-connect';

import { groupedTotal, keepRead, largest, HEALTH_DAYS, healthWindows, mean, measuredTotal, nightOf, restIn, signalIn, stageOf, type HealthDay, type HealthStatus, type Night, type Reading, type Signals, type SleepSession, type WatchWorkout } from '@/domain/health';
import { beatSlots, SLICE, lastStep, onlyWorn, withSteps, type Beat, type HeartSlice, type LastStep, type Walk } from '@/domain/heart';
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
  beats = null;
  await library().requestPermission([...BASIC, ...EXTRA, SKIN, BREATH]);
  return someGranted(await library().getGrantedPermissions());
}

export const openHealthSettings = () => {
  kept = null;
  beats = null;
  library().openHealthConnectSettings();
};

type Span = readonly [Date, Date];
const filter = ([start, end]: Span) => ({ operator: 'between' as const, startTime: start.toISOString(), endTime: end.toISOString() });

const zoneOf = (offset?: { totalSeconds: number } | null) => (offset ? Math.round(offset.totalSeconds / 60) : null);
async function readSessions(range: Span): Promise<SleepSession[]> {
  const { records } = await library().readRecords('SleepSession', { timeRangeFilter: filter(range) });
  // O tipo da biblioteca não declara o fuso, mas o Android manda.
  return (records as ((typeof records)[number] & { startZoneOffset?: { totalSeconds: number } | null })[]).map(({ startTime, endTime, stages, metadata, startZoneOffset }) => ({
    from: Date.parse(startTime), to: Date.parse(endTime), origin: metadata?.dataOrigin ?? '', zone: zoneOf(startZoneOffset),
    stages: (stages ?? []).map((span) => ({ stage: stageOf(span.stage), from: Date.parse(span.startTime), to: Date.parse(span.endTime) })).sort((a, b) => a.from - b.from),
  }));
}

/** Um período inteiro de uma vez, em páginas: gasta bem menos da cota do Android do que perguntar noite por noite. */
async function readAll<T extends 'HeartRateVariabilityRmssd' | 'RespiratoryRate' | 'OxygenSaturation' | 'SkinTemperature' | 'HeartRate' | 'Vo2Max' | 'Steps'>(recordType: T, range: Span) {
  const all: HealthConnect.RecordResult<T>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 25; page += 1) {
    const result: HealthConnect.ReadRecordsResult<T> = await library().readRecords(recordType, { timeRangeFilter: filter(range), ascendingOrder: false, pageSize: 2000, ...(pageToken ? { pageToken } : {}) });
    all.push(...result.records);
    pageToken = result.pageToken;
    if (!pageToken) break;
  }
  // Se ainda sobrou página, faltam só as noites mais antigas. Reler logo daria no mesmo: não conta como falha.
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
    extra(access, 'HeartRateVariabilityRmssd', () => readAll('HeartRateVariabilityRmssd', range).then((all) => all.map((entry) => instant(entry.time, entry.heartRateVariabilityMillis))), []),
    extra(access, 'RespiratoryRate', () => readAll('RespiratoryRate', range).then((all) => all.map((entry) => instant(entry.time, entry.rate))), []),
    extra(access, 'OxygenSaturation', () => readAll('OxygenSaturation', range).then((all) => all.map((entry) => instant(entry.time, entry.percentage))), []),
    extra(access, 'SkinTemperature', () => readAll('SkinTemperature', range).then((all) => all.flatMap(({ deltas }) => deltas.map(({ time, delta }) => instant(time, delta.inCelsius)))), []),
  ]);
  return { hrv, breath, oxygen, skin };
}

const ten = { duration: 'MINUTES' as const, length: SLICE / 60_000 };
const HEART_CHUNK = 5;
/** Um período longo em partes de 5 dias, sempre começando na hora cheia: os pedaços de uma leitura casam com os da outra. */
const chunks = ([start, end]: Span): Span[] => {
  const parts: Span[] = [];
  for (let from = start; from < end;) {
    const to = new Date(from);
    to.setDate(to.getDate() + HEART_CHUNK);
    parts.push([from, to < end ? to : end]);
    from = to;
  }
  return parts;
};
/** Um relógio grava blocos de até algumas horas: o que começou antes do período também conta. */
const HEART_BLOCK = 2 * 3_600_000;
/**
 * Batimentos de 10 em 10 minutos, somados aqui. O Android também agrupa, mas põe um bloco longo inteiro nos primeiros 10 minutos.
 * Cada página vira poucos números antes da próxima, para não encher a memória do celular.
 */
async function readBeats(range: Span): Promise<{ beats: Beat[]; origins: string[] }> {
  const [slots, origins] = [beatSlots(range[0].getTime(), range[1].getTime()), new Set<string>()];
  let pageToken: string | undefined;
  for (let page = 0; page < 60; page += 1) {
    const result: HealthConnect.ReadRecordsResult<'HeartRate'> = await library().readRecords('HeartRate', { timeRangeFilter: filter([new Date(range[0].getTime() - HEART_BLOCK), range[1]]), pageSize: 1000, ...(pageToken ? { pageToken } : {}) });
    for (const { samples, metadata } of result.records) {
      if (metadata?.dataOrigin) origins.add(metadata.dataOrigin);
      for (const { time, beatsPerMinute } of samples) slots.add(Date.parse(time), beatsPerMinute);
    }
    pageToken = result.pageToken;
    if (!pageToken) break;
  }
  return { beats: slots.list(), origins: [...origins] };
}
async function readBeatsIn(range: Span) {
  const parts = await Promise.all(chunks(range).map(readBeats));
  return { beats: parts.flatMap((part) => part.beats), origins: [...new Set(parts.flatMap((part) => part.origins))] };
}
/** Com `dataOriginFilter`, só os passos de quem mandou os batimentos. */
async function readWalks(range: Span, dataOriginFilter?: string[]): Promise<Walk[]> {
  const parts = await Promise.all(chunks(range).map((part) => library().aggregateGroupByDuration({ recordType: 'Steps', timeRangeFilter: filter(part), timeRangeSlicer: ten, ...(dataOriginFilter ? { dataOriginFilter } : {}) })));
  return parts.flat().flatMap(({ startTime, result }) => {
    const count = groupedTotal(result.COUNT_TOTAL, 10_000);
    return count ? [{ from: Date.parse(startTime), count }] : [];
  });
}

/** Só durante o sono principal: é o momento mais parecido entre um dia e outro. */
function withSignals(night: Night, readings: Record<keyof Signals, Reading[]>, slices: Beat[]): Night {
  // De 10 em 10 minutos: a média é da noite, e o menor trecho é o coração em repouso, sem o ruído de uma batida só.
  const slept = slices.filter(({ from }) => from >= night.from && from + SLICE <= night.to).map(({ bpm }) => bpm);
  const pick = (key: keyof Signals) => signalIn(readings[key], night, key);
  return { ...night, heart: slept.length ? Math.round(mean(slept)) : null, rest: restIn(slept, night.to - night.from), signals: { hrv: pick('hrv'), breath: pick('breath'), oxygen: pick('oxygen'), skin: pick('skin') } };
}

/** Uma consulta por tipo traz a soma de todos os dias. O Health Connect já junta celular e relógio sem contar duas vezes. */
async function sums<T extends 'Steps' | 'ActiveCaloriesBurned'>(recordType: T, range: Span, dataOriginFilter?: string[]) {
  const groups = await library().aggregateGroupByPeriod({ recordType, timeRangeFilter: filter(range), timeRangeSlicer: { period: 'DAYS', length: 1 }, ...(dataOriginFilter ? { dataOriginFilter } : {}) });
  return new Map(groups.map(({ startTime, result }) => [localDateKey(new Date(startTime)), result]));
}
/** Quem não mede o gasto total recebe do Android uma estimativa só pela idade e pelo peso: ela não é do relógio. Por isso confere quem mediu, dia por dia. */
async function totals(windows: ReturnType<typeof healthWindows>, whole: Span) {
  const read = async (range: Span) => {
    const { ENERGY_TOTAL, dataOrigins } = await library().aggregateRecord({ recordType: 'TotalCaloriesBurned', timeRangeFilter: filter(range) });
    return measuredTotal(ENERGY_TOTAL?.inKilocalories, dataOrigins, 20_000 * windows.length);
  };
  if ((await read(whole)) === null) return null;
  return new Map(await Promise.all(windows.map(async ({ date, day }) => [date, await read(day)] as const)));
}
/** Quem mandou batimentos no mês, de dia ou dormindo. Lembrado entre as releituras: dois dias sem relógio não trocam a fonte dos passos. */
let wrist: string[] = [];
/** Cerca de 40 consultas curtas para os 30 dias. O que demora no Android é o número de pedaços de 10 minutos: por isso, só os das noites. */
async function readDays(now: Date, count: number, access: Access): Promise<HealthDay[]> {
  const windows = healthWindows(now, count);
  // Começa um dia antes para pegar inteiro o sono que atravessa a primeira noite.
  const range = [new Date(windows[0].night[0].getTime() - 86_400_000), now] as const;
  const whole = [windows[0].day[0], now] as const;
  // O sono vem primeiro: os batimentos são pedidos só das horas dormidas, e não do dia inteiro.
  const sessions = access.may('SleepSession') ? await readSessions(range) : [];
  const nights = windows.map(({ night }) => nightOf(sessions, night));
  const found = await extra(access, 'HeartRate', () => library().aggregateRecord({ recordType: 'HeartRate', timeRangeFilter: filter(whole) }).then(({ dataOrigins }) => dataOrigins ?? []), null);
  if (!access.may('HeartRate')) wrist = [];
  else if (found?.length || (found && count === HEALTH_DAYS)) wrist = found;
  const [readings, breaths, heard, steps, active, total] = await Promise.all([
    readSignals(range, access), extra(access, 'Vo2Max', () => readAll('Vo2Max', range), []),
    extra(access, 'HeartRate', () => Promise.all(nights.flatMap((night) => (night ? [readBeats([new Date(night.from), new Date(night.to)])] : []))), []),
    extra(access, 'Steps', () => sums('Steps', whole), null), extra(access, 'ActiveCaloriesBurned', () => sums('ActiveCaloriesBurned', whole), null),
    extra(access, 'TotalCaloriesBurned', () => totals(windows, whole), null),
  ]);
  const slices = heard.flatMap((part) => part.beats);
  // Com dois aparelhos, o Android fica com o preferido dele, que pode ser o celular parado na mesa. Quem mede o coração está no pulso.
  const worn = wrist.length ? await extra(access, 'Steps', () => sums('Steps', whole, wrist), null) : null;
  const vo2 = new Map(breaths.flatMap(({ time, vo2MillilitersPerMinuteKilogram: value }) => (value >= 10 && value <= 95 ? [[localDateKey(new Date(time)), value] as const] : [])).reverse());
  return windows.map(({ date }, index) => {
    const slept = nights[index];
    return {
      date, vo2: vo2.get(date) ?? null, steps: largest(groupedTotal(steps?.get(date)?.COUNT_TOTAL, 200_000), groupedTotal(worn?.get(date)?.COUNT_TOTAL, 200_000)), activeKcal: groupedTotal(active?.get(date)?.ACTIVE_CALORIES_TOTAL?.inKilocalories, 20_000),
      totalKcal: total?.get(date) ?? null, night: slept && withSignals(slept, readings, slices),
    };
  });
}

/** Só na memória. O Android limita quantas leituras o app faz: a cada volta, relê apenas os 2 últimos dias. */
let partial = false;
/** Trocar de aba ou voltar ao app logo em seguida não relê o relógio, se o dia já tiver passos e noite. */
const QUIET_MS = 120_000;
/** O relógio quase nunca muda os dias antigos: os 30 são relidos poucas vezes por dia. */
const FULL_MS = 6 * 3_600_000;
let kept: { at: number; read: number; days: HealthDay[]; partial: boolean; grants: string } | null = null;
/** Permissão ligada ou retirada fora do Norbi muda o que pode aparecer: a cópia na memória deixa de valer. */
const grantsOf = (granted: Granted) => granted.map(({ recordType }) => recordType ?? '').sort().join();
let reading: Promise<HealthDay[]> | null = null;
/** Duas telas pedindo juntas usam a mesma leitura. */
export function readHealth(now = new Date()): Promise<HealthDay[]> {
  reading ??= readOnce(now).finally(() => { reading = null; });
  return reading;
}
async function readOnce(now: Date): Promise<HealthDay[]> {
  const granted = await library().getGrantedPermissions();
  const grants = grantsOf(granted);
  const fresh = kept && kept.grants === grants && now.getTime() - kept.at < FULL_MS && kept.days.at(-1)?.date === localDateKey(now) ? kept : null;
  const last = fresh?.days.at(-1);
  if (fresh && last?.steps && last.night && now.getTime() - fresh.read < QUIET_MS) return fresh.days;
  const access: Access = { may: (type) => has(granted, [{ recordType: type }]), partial: false };
  const days = fresh ? [...fresh.days.slice(0, -2), ...(await readDays(now, 2, access)).map((day, index) => (access.partial ? keepRead(day, fresh.days.at(index - 2)!) : day))] : await readDays(now, HEALTH_DAYS, access);
  // Reler só dois dias não completa as noites que faltaram antes: o aviso fica até a leitura inteira.
  partial = access.partial || Boolean(fresh?.partial);
  // Leitura incompleta vale só 5 minutos: tempo para o Android liberar mais consultas.
  kept = { at: access.partial ? now.getTime() - FULL_MS + 300_000 : fresh?.at ?? now.getTime(), read: now.getTime(), days, partial, grants };
  return days;
}
/** Algum sinal liberado não pôde ser lido agora: o que falta na tela é falha da leitura, e não do relógio. */
export const healthPartial = () => partial;

async function readSlices(range: Span, steps: boolean, known: LastStep | null): Promise<{ slices: HeartSlice[]; last: LastStep }> {
  const [{ beats: all, origins }, walks] = await Promise.all([readBeatsIn(range), steps ? readWalks(range) : []]);
  const sent = walks.length && origins.length ? await readWalks(range, origins) : [];
  // Nos dias antigos o relógio já mandou tudo: só os 2 últimos podem estar atrasados.
  const recent: Span = [new Date(Math.max(range[0].getTime(), range[1].getTime() - 2 * 86_400_000)), range[1]];
  const late = sent.length && !(known && known.at > range[1].getTime());
  const records = late ? await readAll('Steps', recent).catch(() => []) : [];
  const own = onlyWorn(sent, records.filter(({ metadata }) => origins.includes(metadata?.dataOrigin ?? '')).map(({ endTime, metadata }) => ({ to: Date.parse(endTime), device: metadata?.device?.type })));
  return { slices: withSteps(all, walks, own, known), last: lastStep(walks, own, known) };
}

/** A tensão do dia compara com 14 dias: eles vêm primeiro, e o resto do mês chega depois, sem segurar a tela. */
export const HEART_FIRST = 15;
let beats: { at: number; read: number; date: string; count: number; slices: HeartSlice[]; last: LastStep; grants: string } | null = null;
let beating: { count: number; done: Promise<HeartSlice[] | null> } | null = null;
/** Só ao abrir a tela do relógio. Fica na memória, e a cada volta relê apenas ontem e hoje. `null`: batimentos não liberados. */
export function readHeart(count = HEART_FIRST, now = new Date()): Promise<HeartSlice[] | null> {
  // Quem pede o mês inteiro não pode receber como inteira a leitura curta que já estava em curso.
  if (beating && beating.count < count) return beating.done.then(() => readHeart(count, now));
  beating ??= { count, done: readHeartOnce(now, count).finally(() => { beating = null; }) };
  return beating.done;
}
async function readHeartOnce(now: Date, count: number): Promise<HeartSlice[] | null> {
  const granted = await library().getGrantedPermissions();
  if (!has(granted, [{ recordType: 'HeartRate' }])) {
    beats = null;
    return null;
  }
  const grants = grantsOf(granted);
  const date = localDateKey(now);
  const old = beats && beats.grants === grants && beats.date === date && now.getTime() - beats.at < FULL_MS ? beats : null;
  const start = (days: number) => healthWindows(now, days)[0].day[0];
  if (old && old.count < count) {
    const before = await readSlices([start(count), start(old.count)], has(granted, [{ recordType: 'Steps' }]), old.last);
    beats = { ...old, count, slices: [...before.slices, ...old.slices] };
    return beats.slices;
  }
  if (old?.slices.length && now.getTime() - old.read < QUIET_MS) return old.slices;
  const steps = has(granted, [{ recordType: 'Steps' }]);
  const recent = start(2);
  const next = await readSlices([old ? recent : start(count), now], steps, old?.last ?? null);
  const slices = old ? [...old.slices.filter(({ from }) => from < recent.getTime()), ...next.slices] : next.slices;
  beats = { at: old?.at ?? now.getTime(), read: now.getTime(), date, count: old?.count ?? count, slices, last: next.last, grants };
  return slices;
}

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

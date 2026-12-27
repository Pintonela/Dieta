/** Dados do relógio, lidos do Health Connect. `null` é ausente: nunca vira zero. */
import { localDateKey } from './orbe-state.ts';

export type Stage = 'awake' | 'rem' | 'light' | 'deep' | 'asleep';
export type StageSpan = { stage: Stage; from: number; to: number };
/** Médias durante o sono principal. A temperatura é a diferença que o próprio relógio calcula, em graus. */
export type Signals = { hrv: number | null; breath: number | null; oxygen: number | null; skin: number | null };
export type Reading = { from: number; to: number; value: number };
export const NO_SIGNALS: Signals = { hrv: null, breath: null, oxygen: null, skin: null };
export type SleepSession = { from: number; to: number; origin: string; stages: StageSpan[]; /** Fuso do lugar onde a pessoa dormiu, em minutos. */ zone?: number | null };
/** `minutes` soma os cochilos, `core` não; horários, fases e tempo acordado são do sono principal. */
export type Night = { minutes: number; core?: number; from: number; to: number; stages: StageSpan[]; awakeMinutes: number | null; efficiency: number | null; heart: number | null; /** O menor batimento sustentado por 10 minutos dormindo. */ rest?: number | null; signals: Signals; /** Um pedaço que o relógio não viu veio do celular. */ patched?: boolean; /** Fuso do lugar onde a pessoa dormiu, em minutos. Sem ele, vale o do celular agora. */ zone?: number | null; /** Outros sonos do mesmo dia, fora do principal. */ naps?: { from: number; to: number }[] };
export type HealthDay = { date: string; /** Fôlego máximo que o relógio estimou, em ml por kg por minuto. */ vo2?: number | null; steps: number | null; activeKcal: number | null; night: Night | null; /** Gasto do dia inteiro, com o do corpo parado. Nem todo relógio manda. */ totalKcal?: number | null };
export type HealthStatus = 'off' | 'install' | 'ask' | 'ready';
export type Metric = 'steps' | 'sleep' | 'energy' | 'active' | 'heart';
export type Part = { label: string; detail: string; score: number | null };
export type Score = { value: number; parts: Part[]; /** Por que a nota ficou abaixo da soma das partes. */ note?: string };
/** Sem uma permissão extra, o Health Connect só abre os 30 dias anteriores à autorização. */
export const HEALTH_DAYS = 30;
const MINUTE = 60_000;

/** Do dia mais antigo até hoje. O sono conta no dia em que a pessoa acordou: das 18h da véspera às 18h. */
export function healthWindows(now = new Date(), count = HEALTH_DAYS) {
  return Array.from({ length: count }, (_, index) => {
    const at = (day: number, hour = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - count + 1 + index + day, hour);
    const until = (end: Date) => (end > now ? now : end);
    return { date: localDateKey(at(0)), day: [at(0), until(at(1))] as const, night: [at(-1, 18), until(at(0, 18))] as const };
  });
}

/** O Health Connect responde 0 também quando ninguém gravou nada: só vale se alguma origem mandou o dado. */
export const measuredTotal = (value: unknown, origins: unknown, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max && Array.isArray(origins) && origins.length ? Math.round(value) : null;

/**
 * Leitura em grupos, por dia ou de 10 em 10 minutos: o Android manda 0 no pedaço vazio e nunca diz quem mediu.
 * Zero aqui é "sem dado". Visto no Android 14 em 26/12/2026.
 */
export const groupedTotal = (value: unknown, max: number) => (typeof value === 'number' && value > 0 && value <= max ? Math.round(value) : null);

const STAGES: Record<number, Stage> = { 0: 'asleep', 1: 'awake', 2: 'asleep', 3: 'awake', 4: 'light', 5: 'deep', 6: 'rem', 7: 'awake' };
export const stageOf = (code: number): Stage => STAGES[code] ?? 'asleep';

const awakeIn = ({ stages }: SleepSession) => stages.reduce((sum, { stage, from, to }) => sum + (stage === 'awake' ? to - from : 0), 0);
const asleepIn = (session: SleepSession) => Math.max(0, session.to - session.from - awakeIn(session));

/** Acordar e voltar a dormir em até 90 minutos é a mesma noite; o intervalo conta como acordado. */
const SAME_NIGHT = 90 * MINUTE;
/** Longe da noite por mais que isto, é cochilo. */
const NAP = 180 * MINUTE;
/** De madrugada, a pessoa que já dormiu um bom pedaço pode ficar até 4 horas acordada e voltar a dormir: ainda é a mesma noite. Antes da meia-noite, só o sono de 2h30 que passou das 22h é a noite de quem dorme cedo; o resto é cochilo. */
const BROKEN = { gap: 240 * MINUTE, first: 90 * MINUTE, hour: 8, evening: { first: 150 * MINUTE, hour: 22 } };
const sameNight = (last: SleepSession, next: SleepSession) => {
  const gap = next.from - last.to;
  const early = (time: number) => new Date(time).getHours() < BROKEN.hour;
  const begun = early(last.to) ? asleepIn(last) >= BROKEN.first : new Date(last.to).getHours() >= BROKEN.evening.hour && asleepIn(last) >= BROKEN.evening.first;
  return gap <= SAME_NIGHT || (gap <= BROKEN.gap && begun && early(next.from));
};
const spansOf = ({ stages, from, to }: SleepSession): StageSpan[] => (stages.length ? stages : [{ stage: 'asleep', from, to }]);
const join = (list: SleepSession[]) => list.reduce<SleepSession[]>((all, session) => {
  const last = all.at(-1);
  if (!last || !sameNight(last, session)) return [...all, session];
  const gap: StageSpan[] = session.from > last.to ? [{ stage: 'awake', from: last.to, to: session.from }] : [];
  return [...all.slice(0, -1), { ...last, to: session.to, stages: [...spansOf(last), ...gap, ...spansOf(session)] }];
}, []);
/** O pedaço da sessão entre dois horários. */
const clip = (session: SleepSession, from: number, to: number): SleepSession => ({
  ...session, from, to, stages: session.stages.flatMap((span) => (span.to > from && span.from < to ? { ...span, from: Math.max(span.from, from), to: Math.min(span.to, to) } : [])),
});
/** Uma ponta deste tamanho sem registro é relógio tirado ou sem bateria, e não a folga do celular, que conta a cama como sono. */
const FILL = 150 * MINUTE;
/** Com 6 horas medidas, a noite do relógio já é inteira: a cama do celular não acrescenta nada. Acima de 12 horas, o celular errou. */
const WHOLE = 360 * MINUTE;
const LONGEST = 720 * MINUTE;
/** Completa a noite de uma origem com o que só a outra viu: antes, depois ou no meio. */
function fill(list: SleepSession[], others: SleepSession[]) {
  const all = [...list];
  for (const other of others) {
    if (other.to - other.from > LONGEST) continue;
    const touching = all.filter((session) => session.from - other.to <= SAME_NIGHT && other.from - session.to <= SAME_NIGHT);
    if (!touching.length || touching.reduce((sum, session) => sum + asleepIn(session), 0) >= WHOLE) continue;
    const from = Math.min(...touching.map((session) => session.from));
    const to = Math.max(...touching.map((session) => session.to));
    if (Math.max(to, other.to) - Math.min(from, other.from) > LONGEST) continue;
    touching.sort((a, b) => a.from - b.from).slice(1).forEach((next, index) => {
      const last = touching[index];
      // Um buraco menor no meio pode ser insônia, que o celular na cabeceira não percebe: fica como acordado.
      if (next.from - last.to >= BROKEN.gap && other.from <= last.to && other.to >= next.from) all.push(clip(other, last.to, next.from));
    });
    if (Math.min(from, other.to) - other.from >= FILL) all.push(clip(other, other.from, Math.min(from, other.to)));
    if (other.to - Math.max(to, other.from) >= FILL) all.push(clip(other, Math.max(to, other.from), other.to));
  }
  return all.sort((a, b) => a.from - b.from);
}
const staged = (list: SleepSession[]) => list.some(({ stages }) => stages.some(({ stage }) => stage !== 'asleep'));

/** Dois apps podem gravar a mesma noite: vale um só, para não contar em dobro. O que separa as fases é o relógio; o celular só supõe. */
export function nightOf(sessions: SleepSession[], [start, end]: readonly [Date, Date]): Night | null {
  const inside = sessions.filter(({ from, to }) => to > from && to > start.getTime() && to <= end.getTime() && to - from <= 24 * 60 * MINUTE);
  const byOrigin = new Map<string, SleepSession[]>();
  for (const session of inside.sort((a, b) => a.from - b.from)) {
    const list = byOrigin.get(session.origin) ?? [];
    // A mesma origem às vezes regrava o trecho: fica o mais longo. Se só um pedaço se repete, os dois se completam.
    const last = list.at(-1);
    if (last && session.from < last.to && (session.to <= last.to || session.from === last.from)) { if (asleepIn(session) > asleepIn(last)) list[list.length - 1] = session; }
    else if (last && session.from < last.to) list.push(clip(session, last.to, session.to));
    else list.push(session);
    byOrigin.set(session.origin, list);
  }
  const total = (list: SleepSession[]) => list.reduce((sum, session) => sum + asleepIn(session), 0);
  const lists = [...byOrigin.values()].sort((a, b) => total(b) - total(a));
  const found = lists.find((list) => staged(list) && total(list) >= total(lists[0]) / 2) ?? lists[0];
  const filled = found && fill(found, lists.filter((list) => list !== found).flat());
  const best = filled && join(filled);
  if (!best || !total(best)) return null;
  const main = best.reduce((longest, session) => (asleepIn(session) > asleepIn(longest) ? session : longest));
  // Só "dormindo", sem nenhum trecho acordado, não quer dizer noite sem interrupção: o aparelho é que não separou.
  const known = staged([main]);
  // Antes da noite, só o sono curto é cochilo: um longo é a primeira metade dela.
  const naps = best.filter((session) => session !== main && (session.from - main.to >= NAP || (main.from - session.to >= NAP && asleepIn(session) < NAP)));
  return {
    minutes: Math.round(total(best) / MINUTE), core: Math.round((total(best) - total(naps)) / MINUTE), from: main.from, to: main.to, stages: main.stages, heart: null, signals: NO_SIGNALS, ...(filled.length > found.length ? { patched: true } : {}),
    ...(main.zone == null ? {} : { zone: main.zone }),
    ...(best.length > 1 ? { naps: best.filter((session) => session !== main).map(({ from, to }) => ({ from, to })) } : {}),
    awakeMinutes: known ? Math.round(awakeIn(main) / MINUTE) : null, efficiency: known ? asleepIn(main) / (main.to - main.from) : null,
  };
}

/** Fora do que um corpo pode ter, é falha do sensor. */
const LIMITS: Record<keyof Signals, [number, number]> = { hrv: [1, 400], breath: [4, 40], oxygen: [60, 100], skin: [-10, 10] };
export function signalIn(readings: Reading[], { from, to }: { from: number; to: number }, key: keyof Signals): number | null {
  const values = readings.filter((entry) => entry.to >= from && entry.from <= to && entry.value >= LIMITS[key][0] && entry.value <= LIMITS[key][1]).map(({ value }) => value);
  return values.length ? mean(values) : null;
}

/** Abaixo disto, é falha do sensor: nem o coração de um atleta dormindo chega lá. */
export const LEAST_BPM = 25;
/** O menor trecho de 10 minutos da noite. Vale com 3 horas ou metade da noite medida: o coração só desacelera depois de um tempo dormindo. */
export const restIn = (beats: number[], nightMs = 0) => (beats.length >= Math.max(6, Math.min(18, nightMs / (20 * MINUTE))) ? Math.min(...beats) : null);

/** Minutos por fase. O relógio que não separa as fases devolve lista vazia. */
export function stageMinutes(night: Night) {
  const order: Stage[] = ['deep', 'light', 'rem', 'awake'];
  if (!night.stages.some(({ stage }) => stage === 'deep' || stage === 'light' || stage === 'rem')) return [];
  return order.map((stage) => ({ stage, minutes: Math.round(night.stages.reduce((sum, span) => sum + (span.stage === stage ? span.to - span.from : 0), 0) / MINUTE) }));
}

export const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** Quantas vezes o sobe e desce de sempre da pessoa este valor se afastou da média dela. `least` evita que noites quase iguais virem alarme. */
export const distance = (now: number, past: number[], least: number) => {
  const usual = mean(past);
  return (now - usual) / Math.max(least, Math.sqrt(mean(past.map((value) => (value - usual) ** 2))));
};
/** De 0 em `zero` a 100 em `full`, sem passar dos limites. */
export const ramp = (value: number, zero: number, full: number) => Math.min(1, Math.max(0, (value - zero) / (full - zero))) * 100;
/** O que falta sai da conta, em vez de valer zero. */
export const weigh = (entries: { weight: number; part: Part }[]): Score => {
  const known = entries.filter(({ part }) => part.score !== null);
  const weight = known.reduce((sum, entry) => sum + entry.weight, 0);
  return { value: Math.round(known.reduce((sum, entry) => sum + entry.weight * entry.part.score!, 0) / weight), parts: entries.map(({ part }) => ({ ...part, score: part.score === null ? null : Math.round(part.score) })) };
};

/** Horas por idade da National Sleep Foundation, em minutos. Sem idade, usa a de adulto. */
export function sleepRange(age: number | null): [number, number] {
  if (age && age >= 65) return [420, 480];
  if (age && age < 18) return age < 14 ? [540, 660] : [480, 600];
  return [420, 540];
}

/** Diferença entre dois horários do dia, de −720 a 720 minutos: 23h50 e 0h10 ficam a 20 minutos. */
const clockGap = (one: number, other: number) => {
  const minutes = (time: number) => new Date(time).getHours() * 60 + new Date(time).getMinutes();
  return ((minutes(one) - minutes(other) + 2160) % 1440) - 720;
};
const before = (days: HealthDay[], index: number, count: number) => days.slice(Math.max(0, index - count), index);
const nights = (days: HealthDay[]) => days.flatMap(({ night }) => night ?? []);

/** Quanto o sono pode se afastar do horário de sempre, em minutos, e ainda ser regular. */
export const SWING = 40;
export const sleepText = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
export const clock = (time: number) => new Date(time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Quantas noites formam o normal da pessoa, e o mínimo para falar dele. */
const USUAL = { nights: 28, least: 5 };
/** Cada sinal vale pela distância do normal da própria pessoa: não existe aqui um número certo para todos. */
const SIGNALS: { key: keyof Signals; label: string; unit: string; digits: number; score: (now: number, usual: number, past: number[]) => number }[] = [
  { key: 'hrv', label: 'Variação do coração', unit: 'ms', digits: 0, score: (now, _, past) => ramp(distance(Math.log(now), past.map(Math.log), 0.08), -2.5, -0.5) },
  { key: 'breath', label: 'Respiração', unit: 'por minuto', digits: 1, score: (now, usual) => ramp(Math.abs(now - usual), 4, 1) },
  { key: 'oxygen', label: 'Oxigênio no sangue', unit: '%', digits: 0, score: (now, usual) => ramp(usual - now, 5, 1) },
  { key: 'skin', label: 'Temperatura da pele', unit: '°C', digits: 1, score: (now, usual) => ramp(Math.abs(now - usual), 1.5, 0.5) },
];
export type SignalView = { key: keyof Signals; label: string; value: string; usual: string | null; score: number | null };
export function signalsOf(days: HealthDay[], index: number): SignalView[] {
  const night = days[index]?.night;
  if (!night) return [];
  const past = nights(before(days, index, USUAL.nights));
  return SIGNALS.flatMap(({ key, label, unit, digits, score }) => {
    const now = night.signals[key];
    if (now === null) return [];
    const known = past.flatMap(({ signals }) => signals[key] ?? []);
    const usual = known.length >= USUAL.least ? mean(known) : null;
    const show = (value: number) => `${key === 'skin' && value >= 0.05 ? '+' : ''}${(Math.round(value * 10 ** digits) / 10 ** digits || 0).toFixed(digits).replace('.', ',')}${unit === '%' ? '' : ' '}${unit}`;
    return [{ key, label, value: show(now), usual: usual === null ? null : show(usual), score: usual === null ? null : score(now, usual, known) }];
  });
}

/** Nota do Norbi, de 100: tempo (50), regularidade (30) e interrupções (20), a divisão que a Apple publica. As fases aparecem, mas não contam: o relógio erra muito nelas. */
export function sleepScore(days: HealthDay[], index: number, age: number | null): Score | null {
  const night = days[index]?.night;
  if (!night) return null;
  const [low, high] = sleepRange(age);
  const past = nights(before(days, index, 13));
  const off = (key: 'from' | 'to') => mean(past.map((other) => Math.abs(clockGap(night[key], other[key]))));
  const shift = past.length >= 3 ? (off('from') + off('to')) / 2 : null;
  return weigh([
    { weight: 50, part: { label: 'Tempo de sono', detail: `${sleepText(night.minutes)} · referência de ${low / 60} a ${high / 60} h`, score: night.minutes > high ? 60 + ramp(night.minutes, high + 180, high) * 0.4 : ramp(night.minutes, low - 120, low) } },
    { weight: 30, part: { label: 'Horário regular', detail: shift === null ? 'Aparece depois de 3 noites' : shift <= 40 ? 'Dormiu e acordou perto do seu horário de sempre' : `${Math.round(shift)} min fora do seu horário de dormir e acordar`, score: shift === null ? null : ramp(shift, 150, 40) } },
    { weight: 20, part: { label: 'Sono sem interrupção', detail: night.efficiency === null ? 'O relógio não informou' : `${Math.round(night.efficiency * 100)}% do tempo dormindo`, score: night.efficiency === null ? null : ramp(night.efficiency, 0.6, 0.85) } },
  ]);
}

/** Abaixo disto, a média é de um aparelho que quase não mediu: qualquer dia comum pareceria um esforço enorme. */
export const LEAST_MOVE = { activeKcal: 50, steps: 1000 };
/** O movimento de um dia dividido pelo de sempre. Vale o maior entre gasto e passos: um deles pode chegar atrasado do relógio. */
function effortOf(days: HealthDay[], index: number): number | null {
  const ratios = (['activeKcal', 'steps'] as const).flatMap((key) => {
    const now = days[index]?.[key] ?? null;
    const past = before(days, index, 14).flatMap((day) => day[key] ?? []);
    return now !== null && past.length >= USUAL.least && mean(past) >= LEAST_MOVE[key] ? now / mean(past) : [];
  });
  return ratios.length ? Math.max(...ratios) : null;
}

/** Dormiu pouco, a energia tem teto, por melhores que estejam os outros sinais: [minutos abaixo da referência, teto]. */
export const PATCHED = 75;
const CEILING: [number, number][] = [[-300, 15], [-240, 25], [-180, 35], [-120, 45], [-60, 60], [-30, 100]];
export function ceilingOf(minutes: number, low: number) {
  const short = minutes - low;
  const next = CEILING.findIndex(([limit]) => short < limit);
  if (next < 0) return 100;
  if (next === 0) return CEILING[0][1];
  const [[x1, y1], [x2, y2]] = [CEILING[next - 1], CEILING[next]];
  return Math.round(y1 + ((short - x1) / (x2 - x1)) * (y2 - y1));
}

/**
 * Nota do Norbi ao acordar. Junta o que Samsung e Garmin dizem usar: a noite (40), o sono da semana (15), a variação do coração (15),
 * os batimentos dormindo (15), os outros sinais (5) e o esforço de ontem (10). Tudo que é do corpo vale contra o normal da própria pessoa.
 */
export function energyScore(days: HealthDay[], index: number, age: number | null): Score | null {
  const night = days[index]?.night;
  // O cochilo da tarde não muda como a pessoa acordou.
  const core = night?.core ?? night?.minutes ?? 0;
  const slept = night && sleepScore(days.map((day, at) => (at === index ? { ...day, night: { ...night, minutes: core } } : day)), index, age);
  if (!night || !slept) return null;
  const [low] = sleepRange(age);
  const week = nights(before(days, index, 7)).map(({ minutes }) => minutes);
  const debt = week.length >= 3 ? mean(week) : null;
  const hearts = nights(before(days, index, USUAL.nights)).flatMap(({ heart }) => heart ?? []);
  const beat = night.heart !== null && hearts.length >= USUAL.least ? distance(night.heart, hearts, 2) : null;
  const signals = signalsOf(days, index);
  const hrv = signals.find(({ key }) => key === 'hrv');
  const others = signals.flatMap(({ key, score }) => (key === 'hrv' ? [] : score ?? []));
  const load = effortOf(days, index - 1);
  const score = weigh([
    { weight: 40, part: { label: 'Sono desta noite', detail: `Nota ${slept.value}`, score: slept.value } },
    { weight: 15, part: { label: 'Sono da semana', detail: debt === null ? 'Aparece depois de 3 noites' : `Média de ${sleepText(Math.round(debt))} em ${week.length} noites`, score: debt === null ? null : ramp(debt, low - 120, low) } },
    { weight: 15, part: { label: 'Variação do coração', detail: !hrv ? 'O relógio não enviou' : hrv.usual === null ? 'Precisa de 5 noites para saber o seu normal' : `${hrv.value} · o seu normal é ${hrv.usual}`, score: hrv?.score ?? null } },
    { weight: 15, part: { label: 'Coração durante o sono', detail: night.heart === null ? 'Sem batimentos nesta noite' : beat === null ? 'Precisa de 5 noites com batimentos' : `${night.heart} bpm · o seu normal é ${Math.round(mean(hearts))}`, score: beat === null ? null : ramp(beat, 3, 0.5) } },
    { weight: 5, part: { label: 'Outros sinais do corpo', detail: others.length ? `${others.length} ${others.length === 1 ? 'sinal comparado' : 'sinais comparados'} com o seu normal` : 'Sem noites suficientes para comparar', score: others.length ? mean(others) : null } },
    { weight: 10, part: { label: 'Esforço de ontem', detail: load === null ? 'Aparece depois de alguns dias com movimento' : load > 1.25 ? 'Acima do seu normal' : 'Dentro do seu normal', score: load === null ? null : ramp(load, 3, 1.25) } },
  ]);
  const most = ceilingOf(core, low);
  if (night.patched && most > PATCHED && score.value > PATCHED) return { ...score, value: PATCHED, note: `Parte da noite veio do celular, que é menos exato. Por isso, a nota vai até ${PATCHED}.` };
  return score.value > most ? { ...score, value: most, note: `Com ${sleepText(core)} de sono, a nota vai até ${most}, mesmo com os outros sinais bons.` } : score;
}

/** Quanto a energia cai: por hora acordado, já com o movimento de sempre, e pelo movimento a mais. `day`: horas acordado em um dia comum. Escolha do Norbi, para uma boa noite terminar perto de 25. */
const DRAIN = { hour: 4, movement: 25, day: 16, floor: 5 };
/** O que resta da energia da manhã agora. Só faz sentido no dia de hoje; sem o sono da noite, não existe. */
export function energyNow(days: HealthDay[], age: number | null, now = new Date()): number | null {
  const index = days.length - 1;
  const morning = energyScore(days, index, age);
  const woke = days[index]?.night?.to;
  if (!morning || woke === undefined || days[index].date !== localDateKey(now)) return null;
  const hours = Math.min(20, Math.max(0, (now.getTime() - woke) / (60 * MINUTE)));
  const extra = Math.max(0, Math.min(2, effortOf(days, index) ?? 0) - hours / DRAIN.day);
  const spent = hours * DRAIN.hour + extra * DRAIN.movement;
  return Math.round(Math.min(morning.value, Math.max(DRAIN.floor, morning.value - spent)));
}

/** Dois aparelhos medindo os mesmos passos: vale o que viu mais. Somar contaria duas vezes. */
export const largest = (one: number | null, other: number | null) => (one === null ? other : other === null ? one : Math.max(one, other));

/** Releitura com falha: o que não veio agora continua com o número lido antes, em vez de sumir da tela. */
export function keepRead(day: HealthDay, before: HealthDay): HealthDay {
  const [night, old] = [day.night, before.night];
  const same = night && old && night.from === old.from && night.to === old.to;
  const { hrv, breath, oxygen, skin } = night?.signals ?? {};
  return {
    ...day, vo2: day.vo2 ?? before.vo2, steps: largest(day.steps, before.steps), activeKcal: day.activeKcal ?? before.activeKcal, totalKcal: day.totalKcal ?? before.totalKcal,
    night: same ? { ...night, heart: night.heart ?? old.heart, rest: night.rest ?? old.rest, signals: { hrv: hrv ?? old.signals.hrv, breath: breath ?? old.signals.breath, oxygen: oxygen ?? old.signals.oxygen, skin: skin ?? old.signals.skin } } : night,
  };
}

/** Quantas partes da nota tinham dado. */
export const partsIn = ({ parts }: Score) => parts.filter(({ score }) => score !== null).length;
export const scoreWord = (value: number) => (value >= 80 ? 'Ótima' : value >= 60 ? 'Boa' : value >= 40 ? 'Regular' : 'Baixa');
/** Sugestão, nunca ordem: o treino da pessoa não muda sozinho. */
export const energyTip = (value: number) =>
  value >= 80 ? 'Bom dia para treinar com vontade.' : value >= 60 ? 'Dá para seguir o treino planejado.' : value >= 40 ? 'Se pesar, tire um pouco de carga ou de séries.' : 'Vá com calma hoje. Um treino leve ou um descanso também contam.';

export const metricOf = (days: HealthDay[], index: number, metric: Metric, age: number | null): number | null => {
  const day = days[index];
  if (!day) return null;
  return metric === 'steps' ? day.steps : metric === 'active' ? day.activeKcal : metric === 'sleep' ? day.night?.minutes ?? null : metric === 'heart' ? day.night?.rest ?? null : energyScore(days, index, age)?.value ?? null;
};

/** Média só dos dias com dado. Passos e gasto de hoje ainda não acabaram e ficam de fora. */
export function averageOf(days: HealthDay[], metric: Metric, age: number | null, [start, end] = [0, days.length]) {
  const stop = (metric === 'steps' || metric === 'active') && end === days.length ? end - 1 : end;
  const known = Array.from({ length: Math.max(0, stop - start) }, (_, at) => metricOf(days, start + at, metric, age)).filter((value) => value !== null);
  return known.length ? { value: Math.round(mean(known)), days: known.length } : null;
}

/** Faixa em que os estudos veem a maior parte do ganho (Paluch 2022). Sem idade, não escolhe por ela. */
export function stepRange(age: number | null): [number, number] | null {
  if (!age || age < 18) return null;
  return age >= 60 ? [6000, 8000] : [8000, 10000];
}

/** Limites da meta de passos escolhida pela pessoa, e de onde ela começa sem idade informada. */
export const STEP_GOAL = { least: 1000, most: 30_000, step: 500, first: 6000 };
export function parseStepGoal(content: string | null, account: string): number | null {
  try {
    const { account: owner, goal } = JSON.parse(content || 'null') as { account?: unknown; goal?: unknown };
    return owner === account && typeof goal === 'number' && goal >= STEP_GOAL.least && goal <= STEP_GOAL.most ? goal : null;
  } catch {
    return null;
  }
}

export function stepNote(average: number, range: [number, number] | null) {
  if (!range) return 'Diga a sua idade na avaliação para ver a faixa de referência.';
  if (average < range[0]) return `A faixa dos estudos para a sua idade começa em ${range[0].toLocaleString('pt-BR')}. Um pouco mais a cada semana já ajuda.`;
  return average <= range[1] ? 'Dentro da faixa dos estudos para a sua idade.' : 'Acima da faixa dos estudos para a sua idade.';
}

export type WeekBody = { sleep: number; score: number; nights: number; energy: number | null; steps: number | null; change: number | null; tip: string };
/** Sono, energia e passos dos últimos 7 dias. `null` sem nenhuma noite medida. */
export function weekBody(days: HealthDay[], age: number | null): WeekBody | null {
  const scoresIn = (start: number, end: number) => days.slice(Math.max(0, start), end).flatMap((_, at) => sleepScore(days, Math.max(0, start) + at, age) ?? []);
  const scores = scoresIn(days.length - 7, days.length);
  const sleep = averageOf(days, 'sleep', age, [days.length - 7, days.length]);
  if (!scores.length || !sleep) return null;
  const before = scoresIn(days.length - 14, days.length - 7);
  const score = Math.round(mean(scores.map(({ value }) => value)));
  const parts = scores[0].parts.flatMap(({ label }, at) => {
    const known = scores.flatMap(({ parts: list }) => list[at].score ?? []);
    return known.length ? [{ label, score: mean(known) }] : [];
  }).sort((a, b) => a.score - b.score);
  return {
    sleep: sleep.value, score, nights: scores.length,
    energy: averageOf(days, 'energy', age, [days.length - 7, days.length])?.value ?? null,
    steps: averageOf(days, 'steps', age, [days.length - 7, days.length])?.value ?? null,
    // Com menos de 3 noites de um lado, a comparação seria acaso.
    change: scores.length >= 3 && before.length >= 3 ? score - Math.round(mean(before.map(({ value }) => value))) : null,
    tip: parts[0].score >= 80 ? 'O seu sono foi bem em tudo o que consegui medir.' : `O que mais pode melhorar o seu sono: ${parts[0].label.toLowerCase()}.`,
  };
}

/** Medido pelo relógio durante um treino. `off`: relógio não ligado. */
export type WatchWorkout = { kcal: number | null; heart: number | null; peak: number | null; beats: Beat[] } | 'off';
/** Um batimento medido. */
export type Beat = { at: number; bpm: number };

/** Dias de energia baixa por semana, da mais nova para a mais antiga. Com menos de 4 medidos, a semana não diz nada. */
export type Tiredness = { low: number; measured: number; weeks: 1 | 2 };
const LOW_ENERGY = 60;
export function tirednessOf(days: HealthDay[], age: number | null): Tiredness | null {
  const week = (back: number) => {
    const end = days.length - 7 * back;
    const values = days.slice(Math.max(0, end - 7), Math.max(0, end)).flatMap((_, at) => energyScore(days, Math.max(0, end - 7) + at, age)?.value ?? []);
    const low = values.filter((value) => value < LOW_ENERGY).length;
    return { low, measured: values.length, tired: values.length >= 4 && low * 2 > values.length };
  };
  const [now, before] = [week(0), week(1)];
  return now.tired ? { low: now.low, measured: now.measured, weeks: before.tired ? 2 : 1 } : null;
}

/** "Seu coração hoje" e "Tensão do dia". Sempre a pessoa comparada com ela mesma: nenhum número aqui é diagnóstico. */
import { distance, LEAST_BPM, mean, ramp, type HealthDay } from './health.ts';
import { localDateKey } from './orbe-state.ts';

const MINUTE = 60_000;
/** Pedaços de 10 minutos: média, menor e maior batimento, e os passos do mesmo pedaço. `steps` null: passos não liberados. */
export const SLICE = 10 * MINUTE;
export type HeartSlice = { from: number; bpm: number; low: number; high: number; steps: number | null };
export type Span = { from: number; to: number };

const LEAST_NIGHTS = 7;
const REST = { watch: 3, care: 7 };
/** Um sinal sozinho precisa ser mais forte: noites diferentes são comuns. Dois juntos valem mesmo mais fracos. */
const VARIES = { alone: -1.75, together: -1 };
const OXYGEN = 3;
export type HeartState = 'missing' | 'learning' | 'normal' | 'watch' | 'care';
export type HeartToday = { state: HeartState; title: string; text: string; rest: number | null; usualRest: number | null };
const TITLES: Record<HeartState, string> = { missing: 'Sem medição da noite', learning: 'Conhecendo você', normal: 'No seu normal', watch: 'Um pouco diferente', care: 'Diferente do seu normal' };

/** Como o coração passou a noite, contra as noites anteriores da própria pessoa. */
export function heartOf(days: HealthDay[], index: number): HeartToday {
  const night = days[index]?.night ?? null;
  const past = days.slice(Math.max(0, index - 28), Math.max(0, index)).flatMap(({ night: other }) => other ?? []);
  const rests = past.flatMap(({ rest }) => rest ?? []);
  const hrvs = past.flatMap(({ signals }) => (signals.hrv ? [Math.log(signals.hrv)] : []));
  const airs = past.flatMap(({ signals }) => signals.oxygen ?? []);
  const rest = night?.rest ?? null;
  const usualRest = rests.length >= LEAST_NIGHTS ? Math.round(mean(rests)) : null;
  const say = (state: HeartState, text: string): HeartToday => ({ state, title: TITLES[state], text, rest, usualRest });
  const hrv = night?.signals.hrv ?? null;
  if (rest === null && hrv === null) return say('missing', 'Não recebi as medidas do coração desta noite. Elas podem demorar a chegar. Para isso, o relógio precisa ficar no pulso durante o sono, com a leitura dos batimentos permitida.');
  const above = rest !== null && usualRest !== null ? rest - mean(rests) : null;
  const varies = hrv && hrvs.length >= LEAST_NIGHTS ? distance(Math.log(hrv), hrvs, 0.08) : null;
  if (above === null && varies === null) return say('learning', `Preciso de ${LEAST_NIGHTS} noites com o relógio para saber o que é normal para você.`);
  const oxygen = night?.signals.oxygen ?? null;
  const all = [
    { on: above !== null && above >= REST.watch, strong: above !== null && above >= REST.watch && distance(rest!, rests, 2) >= -VARIES.alone, text: 'o coração bateu mais rápido no sono' },
    { on: varies !== null && varies <= VARIES.together, strong: varies !== null && varies <= VARIES.alone, text: 'a variação do coração caiu' },
    { on: oxygen !== null && airs.length >= LEAST_NIGHTS && mean(airs) - oxygen >= OXYGEN, strong: true, text: 'o oxigênio ficou mais baixo' },
  ].filter(({ on }) => on);
  const signs = all.length > 1 || all[0]?.strong ? all.map(({ text }) => text) : [];
  if (!signs.length && above !== null && above <= -REST.care) return say('watch', 'Nesta noite, o seu coração bateu bem mais devagar que o seu normal. Se isso se repetir, ou se você sentir tontura ou fraqueza, converse com um médico.');
  if (!signs.length) return say('normal', 'O seu coração passou a noite como de costume.');
  const found = signs.length === 1 ? signs[0] : `${signs.slice(0, -1).join(', ')} e ${signs.at(-1)}`;
  const care = signs.length > 1 || (above ?? 0) >= REST.care;
  return say(care ? 'care' : 'watch', `Nesta noite, ${found}. ${care ? 'Pode ser cansaço, estresse, álcool, calor ou começo de gripe. Pegue leve hoje. Se continuar assim por vários dias, converse com um médico.' : 'Uma noite diferente é comum. Cansaço, calor e álcool costumam fazer isso.'}`);
}

const startOf = (date: string) => new Date(`${date}T00:00:00`).getTime();
export const slicesOn = (slices: HeartSlice[], date: string) => {
  const from = startOf(date);
  const end = new Date(from);
  end.setDate(end.getDate() + 1);
  return slices.filter((slice) => slice.from >= from && slice.from < end.getTime());
};

/** Menor, maior e média de cada hora, para o gráfico do dia. Hora sem medição fica `null`. */
export function heartByHour(slices: HeartSlice[], date: string) {
  const today = slicesOn(slices, date);
  return Array.from({ length: 24 }, (_, hour) => {
    const list = today.filter(({ from }) => new Date(from).getHours() === hour);
    return list.length ? { low: Math.min(...list.map(({ low }) => low)), high: Math.max(...list.map(({ high }) => high)), bpm: Math.round(mean(list.map(({ bpm }) => bpm))) } : null;
  });
}

export type Beat = Omit<HeartSlice, 'steps'>;
/** Junta batidas soltas em pedaços de 10 minutos. Valor impossível é falha do sensor e fica de fora. */
export function beatSlots(from: number, to: number) {
  const slots = new Map<number, { sum: number; count: number; low: number; high: number }>();
  return {
    add(at: number, bpm: number) {
      if (!(at >= from && at < to && bpm >= LEAST_BPM && bpm <= 240)) return;
      const start = Math.floor(at / SLICE) * SLICE;
      const slot = slots.get(start) ?? { sum: 0, count: 0, low: bpm, high: bpm };
      slots.set(start, { sum: slot.sum + bpm, count: slot.count + 1, low: Math.min(slot.low, bpm), high: Math.max(slot.high, bpm) });
    },
    list: (): Beat[] => [...slots].sort(([one], [other]) => one - other).map(([start, { sum, count, low, high }]) => ({ from: start, bpm: Math.round(sum / count), low, high })),
  };
}
export type Walk = { from: number; count: number };
/** No Health Connect: relógio, anel e pulseira. */
const WORN = [1, 4, 6];
/**
 * Um só aplicativo pode gravar os passos do celular e os do relógio. Depois do último registro do pulso, o que veio foi do celular.
 * Se nenhum registro diz que é do pulso, não dá para separar: fica como está.
 */
export function onlyWorn(walks: Walk[], records: { to: number; device?: number }[]): Walk[] {
  const last = Math.max(...records.filter(({ device }) => device !== undefined && WORN.includes(device)).map(({ to }) => to));
  return last > 0 ? walks.filter(({ from }) => from < last) : walks;
}

/** Último passo conhecido. `own`: veio do aparelho que manda os batimentos, e não do celular. */
export type LastStep = { at: number; own: boolean };
/**
 * Lembra o que outra leitura já mostrou. Se o relógio costuma mandar passos e agora não mandou, os do celular não valem como fim:
 * é atraso, e não uma pessoa parada. E, nos dias antigos, o silêncio depois do último passo é só o fim do dia.
 */
export function lastStep(walks: Walk[], own: Walk[], known: LastStep | null): LastStep {
  const mine = own.length > 0 || Boolean(known?.own);
  const from = known && known.own === mine ? known.at : 0;
  return { own: mine, at: (mine ? own : walks).reduce((latest, walk) => Math.max(latest, walk.from), from) };
}

/**
 * O Health Connect só guarda passo dado: pedaço sem registro é zero apenas em dia que teve passos.
 * Depois do último passo que chegou, o relógio pode ainda não ter enviado o resto: fica `null`, seja hoje ou ontem.
 * O celular envia na hora e esconderia esse atraso. Por isso, o último passo é o de `own`: o aparelho que mandou os batimentos.
 */
export function withSteps(beats: Beat[], walks: Walk[], own: Walk[], known: LastStep | null = null): HeartSlice[] {
  const last = lastStep(walks, own, known).at;
  const counts = new Map(walks.map(({ from, count }) => [from, count]));
  const walked = new Set(walks.map(({ from }) => localDateKey(new Date(from))));
  return beats.map(({ from, bpm, low, high }) => {
    const known = counts.get(from);
    return { from, bpm, low, high, steps: known ?? (from > last || !walked.has(localDateKey(new Date(from))) ? null : 0) };
  });
}

/** Até aqui, a pessoa está parada: alguns passos dentro de casa não mudam o coração. */
const STILL_STEPS = 20;
/** Acima desta parte do máximo, sem passos, pode ser musculação ou bicicleta: o Norbi pergunta, em vez de supor. */
const EFFORT = 0.6;
/** Depois do treino o coração demora a voltar. */
export const AFTER_WORKOUT = 60 * MINUTE;
type Day = { still: HeartSlice[]; /** Sem saber dos passos: o relógio ainda não enviou. */ blind: HeartSlice[]; /** Sem passos conhecidos. Serve só para o aviso, que não pode sumir quando o relógio perde uma medida. */ quiet: HeartSlice[] };
/** Acordado e sem passos, com os 10 minutos anteriores também parados e longe do treino. */
function stillOn(slices: HeartSlice[], known: Map<number, HeartSlice>, days: HealthDay[], index: number, busy: Span[]): Day {
  // Quem dorme antes da meia-noite começa a noite que só entra no dia seguinte.
  const [night, next] = [days[index].night, days[index + 1]?.night];
  const sleeps: Span[] = [night, next].flatMap((sleep) => (sleep ? [sleep, ...(sleep.naps ?? [])] : []));
  const during = (spans: Span[], from: number) => spans.some((span) => from + SLICE > span.from && from < span.to);
  const awake = slicesOn(slices, days[index].date).filter(({ from }) => {
    const hour = new Date(from).getHours();
    // Sem o registro do sono, a madrugada e o fim da noite ficam de fora: não dá para saber se a pessoa dormia.
    return !((!night && hour < 7) || (!next && hour >= 22)) && !during(sleeps, from) && !during(busy, from);
  });
  const before = ({ from }: HeartSlice) => known.get(from - SLICE)?.steps ?? null;
  return {
    still: awake.filter((slice) => slice.steps !== null && slice.steps <= STILL_STEPS && (before(slice) ?? Infinity) <= STILL_STEPS),
    quiet: awake.filter((slice) => (slice.steps ?? 0) <= STILL_STEPS && (before(slice) ?? 0) <= STILL_STEPS),
    blind: awake.filter((slice) => slice.steps === null && (before(slice) ?? 0) <= STILL_STEPS),
  };
}
/** Só trechos seguidos: três picos soltos no dia não são um coração acelerado por meia hora. Até 20 minutos sem medida não cortam o trecho. */
function runsOf(list: HeartSlice[], known: Map<number, HeartSlice>, least: number) {
  const joined = (from: number, to: number) => to - from <= 3 * SLICE && !known.has(from + SLICE) && !(to - from === 3 * SLICE && known.has(from + 2 * SLICE));
  const runs: HeartSlice[][] = [];
  for (const slice of [...list].sort((one, other) => one.from - other.from)) {
    const run = runs.at(-1);
    const last = run?.at(-1)?.from;
    if (run && last !== undefined && (slice.from - last === SLICE || joined(last, slice.from))) run.push(slice);
    else runs.push([slice]);
  }
  return runs.filter((run) => run.length >= least).flat();
}
const medianOf = (values: number[]) => [...values].sort((one, other) => one - other)[Math.floor(values.length / 2)];

const LEAST = { slices: 6, days: 5, back: 14, fast: 3, scattered: 6, worn: 36 };
/** Quem já tem o coração mais rápido parado só recebe o aviso bem acima do próprio normal. */
const FAR_ABOVE = 20;
/** Menos batimentos que isto de diferença não mudam a palavra da nota. */
const LEAST_GAP = 5;
/** Menos que isto é o sobe e desce comum de qualquer dia. */
const SPREAD = 6;
export type Tension = { value: number; label: string; text: string; still: number; usual: number; tense: number; peak: number | null; /** Faltam os passos depois deste horário: a conta parou aqui. */ until: number | null };
export type TensionState = Tension | { waiting: 'steps' | 'today' | 'days' | 'fast' | 'late' | 'spread'; /** Dias medidos ou, em `fast` e `late` (sem os passos ainda), minutos. */ count: number };
const LEVELS = [
  { below: 15, label: 'Mais calmo que o normal', text: 'Parado, o seu coração bateu mais devagar que de costume.' },
  { below: 50, label: 'No seu normal', text: 'Parado, o seu coração bateu como de costume.' },
  { below: 75, label: 'Acima do normal', text: 'Mesmo parado, o seu coração bateu mais rápido que de costume. Uma pausa com respiração lenta pode ajudar.' },
  { below: Infinity, label: 'Bem acima do normal', text: 'Mesmo parado, o seu coração bateu bem mais rápido que de costume. Se puder, descanse um pouco.' },
];

/**
 * De 0 a 100, só com os momentos acordado e parado. O dia de sempre fica perto de 33.
 * O batimento sobe também com café, calor, febre e remédio: por isso é uma estimativa, e não uma medida de estresse.
 */
export function tensionOf(slices: HeartSlice[], days: HealthDay[], index: number, busy: Span[], age: number | null): TensionState | null {
  if (!days[index] || !slices.length) return null;
  if (slices.every(({ steps }) => steps === null)) return { waiting: 'steps', count: 0 };
  const top = 208 - 0.7 * (age ?? 40);
  const known = new Map(slices.map((slice) => [slice.from, slice]));
  const { still, blind, quiet } = stillOn(slices, known, days, index, busy);
  const first = Math.max(0, index - LEAST.back);
  const lists = days.slice(first, index).map((_, at) => stillOn(slices, known, days, first + at, busy).still).filter((list) => list.length >= LEAST.slices);
  // A mediana não se move com alguns dias de bicicleta sem anotar.
  const cut = Math.max(top * EFFORT, lists.length >= LEAST.days ? medianOf(lists.flat().map(({ bpm }) => bpm)) + FAR_ABOVE : 0);
  const calmOf = (list: HeartSlice[]) => list.filter(({ bpm }) => bpm < cut);
  // Coração rápido por muito tempo, sem passos e sem treino anotado: dar uma nota aqui esconderia isso.
  // Picado também conta: 1 hora somada no dia não pode sair como "normal".
  const quick = quiet.filter(({ bpm }) => bpm >= cut);
  const fast = quick.length >= LEAST.scattered ? quick : runsOf(quick, known, LEAST.fast);
  if (fast.length) return { waiting: fast.some(({ steps }) => steps === null) ? 'late' : 'fast', count: fast.length * (SLICE / MINUTE) };
  const now = calmOf(still);
  const past = lists.map(calmOf).filter((list) => list.length >= LEAST.slices);
  // O relógio que manda um total por dia espalha os passos por todas as horas: a pessoa nunca parece parada.
  const wearing = days.slice(first, index + 1).map(({ date }) => slicesOn(slices, date).filter(({ steps }) => steps !== null)).filter((list) => list.length >= LEAST.worn);
  if (wearing.length >= LEAST.days && wearing.every((list) => list.every(({ steps }) => steps! > 0))) return { waiting: 'spread', count: 0 };
  if (past.length < LEAST.days) return { waiting: 'days', count: past.length };
  if (now.length < LEAST.slices) return { waiting: 'today', count: past.length };
  // De manhã o coração costuma ser mais lento que à tarde: compara com as mesmas horas, se houver dias bastantes.
  const hourOf = ({ from }: HeartSlice) => new Date(from).getHours();
  const measured = new Set(now.map(hourOf));
  const same = past.map((list) => list.filter((slice) => measured.has(hourOf(slice)))).filter((list) => list.length >= LEAST.slices / 2);
  const basis = (same.length >= LEAST.days ? same : past).map((list) => list.map(({ bpm }) => bpm));
  // Cada dia vale igual, tenha o relógio medido muito ou pouco.
  const usual = mean(basis.map(mean));
  const spread = Math.max(SPREAD, Math.sqrt(mean(basis.flat().map((bpm) => (bpm - usual) ** 2))));
  const far = now.map((slice) => ({ hour: hourOf(slice), off: (slice.bpm - usual) / spread }));
  const beat = mean(now.map(({ bpm }) => bpm));
  const raw = Math.round(ramp(mean(far.map(({ off }) => off)), -1, 2));
  const value = Math.abs(beat - usual) < LEAST_GAP ? Math.min(LEVELS[1].below - 1, Math.max(LEVELS[0].below, raw)) : raw;
  const hours = [...measured].flatMap((hour) => {
    const list = far.filter((entry) => entry.hour === hour);
    return list.length >= 2 ? [{ hour, off: mean(list.map(({ off }) => off)) }] : [];
  }).sort((one, other) => other.off - one.off);
  const { label, text } = LEVELS.find(({ below }) => value < below)!;
  return {
    value, label, text, still: Math.round(beat), usual: Math.round(usual),
    tense: far.filter(({ off }) => off >= 1.5).length * (SLICE / MINUTE), peak: hours[0] && hours[0].off >= 1 ? hours[0].hour : null,
    until: blind.length >= LEAST.fast ? blind[0].from : null,
  };
}

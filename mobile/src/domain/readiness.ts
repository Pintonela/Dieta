/** Prontidão, balanço de carga e batimentos do treino. Pesos escolhidos pelo dono em 26/12/2026; as notas comparam a pessoa com ela mesma. */
import { ZONES } from './cardio.ts';
import { ceilingOf, distance, energyTip, LEAST_MOVE, mean, PATCHED, ramp, sleepRange, sleepText, weigh, type Beat, type HealthDay, type Night, type Score } from './health.ts';

const MINUTE = 60_000;
/** Os últimos 7 dias contra os anteriores a eles. O Android só abre 30 dias. */
const RECENT = 7;
const LEAST = { recent: 3, usual: 7 };
const nightsIn = (days: HealthDay[], from: number, to: number): Night[] => days.slice(Math.max(0, from), Math.max(0, to)).flatMap(({ night }) => night ?? []);
const show = (value: number, digits = 0) => value.toFixed(digits).replace('.', ',');

/** Batimentos acima do normal que já pedem atenção. */
const REST_ALERT = 3;
const restOf = (night: Night) => night.rest ?? null;

/** De 0 a 100, ao acordar. `null` sem a variação do coração e sem o batimento de repouso: só o sono não diz se o corpo se recuperou. */
export function readinessOf(days: HealthDay[], index: number, age: number | null): Score | null {
  const night = days[index]?.night;
  if (!night) return null;
  const earlier = nightsIn(days, 0, index - RECENT + 1);
  const recent = nightsIn(days, index - RECENT + 1, index + 1);
  const logs = (list: Night[]) => list.flatMap(({ signals }) => (signals.hrv ? Math.log(signals.hrv) : []));
  const [now, usual] = [logs(recent), logs(earlier)];
  const varies = night.signals.hrv !== null && now.length >= LEAST.recent && usual.length >= LEAST.usual;
  const past = nightsIn(days, 0, index);
  const rests = past.flatMap((other) => restOf(other) ?? []);
  const rest = restOf(night);
  const above = rest !== null && rests.length >= LEAST.usual ? rest - mean(rests) : null;
  const skins = past.flatMap(({ signals }) => signals.skin ?? []);
  const warm = night.signals.skin !== null && skins.length >= LEAST.usual ? night.signals.skin - mean(skins) : null;
  if (!varies && above === null) return null;
  const learning = `Precisa de ${LEAST.usual} noites para saber o seu normal`;
  const score = weigh([
    { weight: 50, part: { label: 'Variação do coração', detail: varies ? `Média de ${now.length} noites: ${show(Math.exp(mean(now)))} ms · antes: ${show(Math.exp(mean(usual)))} ms` : night.signals.hrv === null ? 'O relógio não enviou nesta noite' : learning, score: varies ? ramp(distance(mean(now), usual, 0.08), -2, -0.25) : null } },
    { weight: 25, part: { label: 'Coração em repouso', detail: rest === null ? 'O relógio não enviou nesta noite' : above === null ? learning : `${rest} bpm · o seu normal é ${show(mean(rests))}${above >= REST_ALERT ? '. Está acima: pode ser cansaço, estresse ou começo de gripe' : ''}`, score: above === null ? null : ramp(above, 7, 1) } },
    { weight: 15, part: { label: 'Eficiência do sono', detail: night.efficiency === null ? 'O relógio não informou' : `${Math.round(night.efficiency * 100)}% do tempo dormindo · a meta é 85%`, score: night.efficiency === null ? null : ramp(night.efficiency, 0.6, 0.85) } },
    { weight: 10, part: { label: 'Temperatura da pele', detail: warm === null ? (night.signals.skin === null ? 'O relógio não enviou nesta noite' : learning) : `${warm >= 0 ? '+' : '−'}${show(Math.abs(warm), 1)} °C em relação ao seu normal`, score: warm === null ? null : ramp(Math.abs(warm), 1.2, 0.3) } },
  ]);
  // A conta não olha as horas de sono: quem dormiu pouco não está pronto, por melhor que esteja o coração.
  const core = night.core ?? night.minutes;
  const most = Math.min(ceilingOf(core, sleepRange(age)[0]), night.patched ? PATCHED : 100);
  return score.value > most ? { ...score, value: most, note: night.patched && most === PATCHED ? `Parte da noite veio do celular, que é menos exato. Por isso, a nota vai até ${PATCHED}.` : `Com ${sleepText(core)} de sono, a nota vai até ${most}.` } : score;
}

export type LoadBalance = { ratio: number; zone: 'low' | 'good' | 'rising' | 'high'; label: string; tip: string; basis: 'activeKcal' | 'steps' };
const LOAD: { below: number; zone: LoadBalance['zone']; label: string; tip: string }[] = [
  { below: 0.8, zone: 'low', label: 'Abaixo do normal', tip: 'Você se mexeu menos que o seu normal. Se não foi descanso planejado, volte aos poucos.' },
  { below: 1.3, zone: 'good', label: 'No ponto', tip: 'O movimento da semana está perto do que o seu corpo já conhece.' },
  { below: 1.5, zone: 'rising', label: 'Subindo rápido', tip: 'A semana está mais puxada que o seu normal. Não aumente mais por enquanto.' },
  { below: Infinity, zone: 'high', label: 'Muito acima', tip: 'A semana está bem acima do que o seu corpo conhece. Prefira dias mais leves.' },
];
/** Dia com menos que esta parte do mínimo: o relógio ficou na gaveta, e isso não é descanso. */
const WORN = 0.1;
/** Tantos dias quase sem gasto no começo do mês indicam que o aparelho não media antes. */
const NEW_WATCH = 5;
/**
 * Média de 7 dias dividida pela de 28, sem hoje, que ainda não acabou. É um sinal de ritmo, e não previsão de lesão.
 * Vale o maior entre gasto e passos: bicicleta e musculação quase não dão passos.
 * Com relógio novo ou trocado, o gasto antigo é quase zero e enganaria: aí valem só os passos.
 */
export function loadBalance(days: HealthDay[], index = days.length - 1): LoadBalance | null {
  const [burn, steps] = [balanceBy(days, index, 'activeKcal'), balanceBy(days, index, 'steps')];
  // Só conta o começo do período: dias soltos na gaveta não são troca de relógio.
  const known = days.slice(Math.max(0, index - 28), Math.max(0, index)).flatMap(({ activeKcal }) => activeKcal ?? []);
  const start = known.findIndex((value) => value >= LEAST_MOVE.activeKcal);
  const blind = start < 0 ? known.length : start;
  if (!burn || !steps) return burn && blind >= NEW_WATCH ? null : burn ?? steps;
  return blind >= NEW_WATCH || steps.ratio > burn.ratio ? steps : burn;
}
function balanceBy(days: HealthDay[], index: number, basis: LoadBalance['basis']): LoadBalance | null {
    const known = (from: number) => days.slice(Math.max(0, from), Math.max(0, index)).flatMap((day) => day[basis] ?? []).filter((value) => value >= LEAST_MOVE[basis] * WORN);
    const [week, month] = [known(index - 7), known(index - 28)];
    if (week.length < 5 || month.length < 20 || mean(month) < LEAST_MOVE[basis]) return null;
    const ratio = mean(week) / mean(month);
    const { zone, label, tip } = LOAD.find(({ below }) => ratio < below)!;
    return { ratio: Math.round(ratio * 100) / 100, zone, label, tip, basis };
}

/** Uma dica só para o dia: vale o pior sinal, para a tela não dar dois conselhos opostos. `now`: o que resta da energia; à noite, a boa manhã não é mais convite para treinar. */
export function dayTip(energy: number | null, ready: number | null, load: LoadBalance | null, now: number | null = null, hour = new Date().getHours()): string | null {
  const known = [energy, ready].flatMap((value) => value ?? []);
  if (!known.length) return null;
  const least = Math.min(...known);
  if (least >= 40 && now !== null && now < 35 && (hour >= 20 || hour < 4)) return 'Você já gastou boa parte da energia de hoje. Agora é hora de descansar.';
  if (least >= 60 && load?.zone === 'high') return 'O corpo descansou, mas a semana está muito puxada. Prefira um treino mais leve hoje.';
  if (least >= 60 && load?.zone === 'rising') return 'Dá para seguir o treino planejado, sem aumentar a carga.';
  return energyTip(least);
}

const middle = ({ from, to }: Night) => (from + to) / 2;
/** Meio do sono, em minutos a partir das 18h, e quanto ele varia nas últimas 7 noites. */
export function sleepMiddle(days: HealthDay[], index: number): { clock: string; swing: number; nights: number } | null {
  const list = nightsIn(days, index - RECENT + 1, index + 1).map((night) => {
    const date = new Date(middle(night));
    return (date.getHours() * 60 + date.getMinutes() + 360) % 1440;
  });
  if (list.length < LEAST.recent) return null;
  const usual = mean(list);
  const minutes = Math.round(usual + 1080) % 1440;
  return { clock: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`, swing: Math.round(mean(list.map((value) => Math.abs(value - usual)))), nights: list.length };
}

export type WorkoutHeart = { zones: { zone: number; minutes: number }[]; drop: number | null };
/** Entre dois batimentos mais distantes que isto, ninguém sabe o que houve. */
const GAP = 2 * MINUTE;
/** O registro do relógio pode começar antes do treino e acabar depois dele. */
export const beatsWithin = (beats: Beat[], from: number, to: number) => beats.filter(({ at }) => at >= from && at <= to);
/** Minutos em cada zona e a maior queda em 1 minuto depois de um esforço forte. */
export function workoutHeart(beats: Beat[], age: number | null): WorkoutHeart | null {
  if (!age || age < 12 || age > 100 || beats.length < 2) return null;
  const top = 208 - 0.7 * age;
  const list = [...beats].sort((a, b) => a.at - b.at);
  const time = new Map<number, number>();
  list.slice(0, -1).forEach(({ at, bpm }, index) => {
    const gap = list[index + 1].at - at;
    const zone = ZONES.findLast(({ share }) => (bpm / top) * 100 >= share[0])?.zone;
    if (zone && gap <= GAP) time.set(zone, (time.get(zone) ?? 0) + gap);
  });
  let drop: number | null = null;
  for (const { at, bpm: now } of list) {
    // Um pico isolado é erro do sensor: o esforço precisa aparecer também na leitura anterior.
    const before = list.findLast((other) => other.at < at && at - other.at <= 90_000);
    const bpm = Math.min(now, before?.bpm ?? 0);
    if (bpm < top * 0.8) continue;
    const after = list.filter((next) => Math.abs(next.at - at - MINUTE) <= 10_000).sort((a, b) => Math.abs(a.at - at - MINUTE) - Math.abs(b.at - at - MINUTE))[0];
    if (!after) continue;
    // O mesmo vale para uma leitura isolada para baixo.
    const next = list.find((other) => other.at > after.at && other.at - after.at <= 90_000);
    const rested = Math.max(after.bpm, next?.bpm ?? after.bpm);
    if (bpm - rested > (drop ?? 0)) drop = bpm - rested;
  }
  const zones = ZONES.map(({ zone }) => ({ zone, minutes: Math.round((time.get(zone) ?? 0) / MINUTE) })).filter(({ minutes }) => minutes > 0);
  return zones.length || drop !== null ? { zones, drop } : null;
}

/** O bicho do sono: um jeito divertido de contar o padrão das noites. Nomes, regras e desenhos são do Norbi. Não é diagnóstico. */
import { mean, sleepRange, sleepText, stageMinutes, SWING, type HealthDay, type Night } from './health.ts';

export type AnimalId = 'urso' | 'galo' | 'coruja' | 'macaco' | 'gato' | 'beija-flor';
export type Animal = { id: AnimalId; name: string; short: string; about: string; tip: string };
export const ANIMALS: Animal[] = [
  { id: 'urso', name: 'Urso', short: 'Dorme no horário', about: 'O urso é o dorminhoco tranquilo da floresta: tem hora para dormir e hora para acordar. O seu sono também segue um horário parecido toda noite. Esse ritmo costuma ajudar o treino, a fome e o humor.', tip: 'Continue assim, também no fim de semana.' },
  { id: 'galo', name: 'Galo', short: 'Dorme e acorda cedo', about: 'O galo canta antes do sol. Você dorme e acorda cedo, com regularidade. Quem dorme assim costuma render mais de manhã.', tip: 'Proteja a sua noite: evite compromissos que atrasem a hora de deitar.' },
  { id: 'coruja', name: 'Coruja', short: 'Dorme e acorda tarde', about: 'A coruja fica acordada quando os outros já dormem. Você dorme e acorda tarde, com regularidade. Não é preguiça: muita gente tem esse horário. O problema aparece quando a manhã obriga a acordar cedo.', tip: 'Se precisar acordar cedo, adiante a hora de deitar em 15 minutos por vez. Pegue também luz do sol de manhã.' },
  { id: 'macaco', name: 'Macaco', short: 'Pula de um horário para outro', about: 'O macaco pula de galho em galho, e o seu sono pula de um horário para outro. O tamanho das suas noites não é o problema: falta uma hora certa. Isso pode deixar o sono mais leve e a fome mais desorganizada.', tip: 'Escolha uma hora para acordar e siga todos os dias. O resto se ajeita aos poucos.' },
  { id: 'gato', name: 'Gato', short: 'Dorme em pedaços', about: 'O gato cochila com um ouvido aberto. Você passa tempo bastante na cama, mas uma parte boa dele é acordado. O corpo descansa em pedaços, e por isso você pode acordar cansado mesmo depois de muitas horas.', tip: 'Quarto escuro e fresco, menos líquido à noite e nada de café depois do almoço costumam ajudar.' },
  { id: 'beija-flor', name: 'Beija-flor', short: 'Dorme pouco', about: 'O beija-flor não para nunca e gasta muita energia. As suas noites estão curtas para a sua idade. Dormir pouco por muito tempo pode aumentar a fome e atrapalhar o treino e a recuperação.', tip: 'Tente deitar 15 minutos mais cedo nesta semana. Pouco a pouco já faz diferença.' },
];
/** Quem trabalha à noite dorme de dia por necessidade, e não por preferência. */
const DAY_OWL: Animal = { ...ANIMALS[2], short: 'Dorme de dia', about: 'A coruja fica acordada enquanto os outros dormem. Você dorme de dia, como quem trabalha à noite. O seu sono tem um horário regular, e isso conta muito.', tip: 'Quarto bem escuro, celular no silencioso e horário fixo ajudam. Óculos escuros na volta para casa também.' };
export const animalOf = (id: AnimalId) => ANIMALS.find((animal) => animal.id === id)!;

/** As 7 últimas noites medidas, dentro de duas semanas. Uma semana sozinha do histórico aceita 5. */
const WINDOW = { days: 14, least: 7 };
const WEEK = { days: 7, least: 5 };
/** O relógio erra alguns minutos: só bem abaixo da referência é sono curto. */
const LIMITS = { short: 15, broken: 0.85, swing: SWING, day: 8 * 60, early: 2 * 60, late: 4.5 * 60 };
const DAY = 1440;
/** Minutos depois das 18h, para a noite não quebrar à meia-noite. */
export const sinceSix = (time: number, zone?: number | null) => {
  const date = new Date(time);
  // Numa viagem, vale a hora do lugar onde a pessoa dormiu.
  const minutes = zone == null ? date.getHours() * 60 + date.getMinutes() : Math.floor(time / 60_000) + zone;
  return (((minutes + 360) % DAY) + DAY) % DAY;
};
export const clockOf = (minutes: number) => {
  const whole = (Math.round(minutes) + 1080) % DAY;
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
};
const coreOf = (night: Night) => night.core ?? night.minutes;
const middleOf = ({ from, to, zone }: Night) => sinceSix((from + to) / 2, zone);

/** Uma conclusão sobre as noites: `good` null é só informação, sem julgamento. */
export type Finding = { title: string; value: string; text: string; good: boolean | null };
export type Pattern = { animal: Animal; nights: number; minutes: number; bed: string; wake: string; swing: number; efficiency: number | null };
/** O que mais atrapalha vem primeiro: dormir pouco, dormir picado, horário solto. Só depois vale ser cedo ou tarde. */
function patternOf(nights: Night[], least: number, age: number | null): Pattern | null {
  if (nights.length < least) return null;
  const minutes = mean(nights.map(coreOf));
  const middles = nights.map(middleOf);
  const middle = mean(middles);
  const swing = mean(middles.map((value) => Math.abs(value - middle)));
  const known = nights.flatMap(({ efficiency }) => efficiency ?? []);
  const efficiency = known.length >= WEEK.least ? mean(known) : null;
  const clock = (middle + 1080) % DAY;
  // Meio do sono das 2h às 4h30 é o mais comum. À tarde ou de manhã, é quem dorme de dia: fica com a coruja.
  const id: AnimalId = minutes < sleepRange(age)[0] - LIMITS.short ? 'beija-flor'
    : efficiency !== null && efficiency < LIMITS.broken ? 'gato'
      : swing > LIMITS.swing ? 'macaco'
        : clock > LIMITS.late && clock < 18 * 60 ? 'coruja' : clock < LIMITS.early || clock >= 18 * 60 ? 'galo' : 'urso';
  const edge = (key: 'from' | 'to') => clockOf(middle + mean(nights.map((night) => ((night[key] - (night.from + night.to) / 2) / 60_000))));
  const daytime = id === 'coruja' && clock >= LIMITS.day;
  return { animal: daytime ? DAY_OWL : animalOf(id), nights: nights.length, minutes: Math.round(minutes), bed: edge('from'), wake: edge('to'), swing: Math.round(swing), efficiency };
}
const nightsIn = (days: HealthDay[], from: number, to: number) => days.slice(Math.max(0, from), Math.max(0, to)).flatMap(({ night }) => night ?? []);

/** Acordar por menos que isto é comum e a pessoa nem lembra. */
const WAKE = 5 * 60_000;
const wakesOf = (night: Night) => night.stages.filter(({ stage, from, to }) => stage === 'awake' && to - from >= WAKE && from > night.from && to < night.to).length;
const weekend = (night: Night) => [0, 6].includes(new Date(night.to).getDay());
const gap = (minutes: number) => (minutes >= 60 ? sleepText(minutes) : `${minutes} min`);
const one = (value: number) => (Math.round(value * 10) / 10).toString().replace('.', ',');

/** Frases com os números da pessoa: por que este bicho, e por que não os outros. */
function reasonsOf(nights: Night[], { animal: { id }, minutes, swing, efficiency, bed, wake }: Pattern, age: number | null): string[] {
  const low = sleepRange(age)[0];
  const short = nights.filter((night) => coreOf(night) < low).length;
  const middle = mean(nights.map(middleOf));
  const time = clockOf(middle);
  const enough = `Você dormiu ${sleepText(minutes)} por noite. A referência para a sua idade começa em ${low / 60} h${minutes < low ? ', e o seu sono ficou um pouco abaixo' : ''}.`;
  const steady = `O seu sono ficou, em média, a ${swing} min do seu horário de sempre. Até ${LIMITS.swing} min, eu considero regular.`;
  const whole = efficiency === null ? [] : [`Você passou ${Math.round(efficiency * 100)}% do tempo na cama dormindo. A partir de 85% é um sono contínuo.`];
  if (id === 'beija-flor') return [`Você dormiu ${sleepText(minutes)} por noite. A referência para a sua idade começa em ${low / 60} h.`, `Em ${short} das ${nights.length} noites, o sono ficou abaixo da referência.`, `Somando as ${nights.length} noites, faltaram ${sleepText(Math.max(0, Math.round(low * nights.length - nights.reduce((sum, night) => sum + coreOf(night), 0))))} de descanso.`];
  if (id === 'gato') return [`Você passou só ${Math.round(efficiency! * 100)}% do tempo na cama dormindo. Abaixo de 85%, o sono está picado.`, enough];
  if (id === 'macaco') return [`O seu sono ficou, em média, a ${swing} min do seu horário de sempre. Acima de ${LIMITS.swing} min, eu considero irregular.`, enough, ...whole];
  const daytime = (middle + 1080) % DAY >= LIMITS.day && (middle + 1080) % DAY < 18 * 60;
  const hour = daytime ? `O meio do seu sono foi às ${time}. Você dorme de dia.` : id === 'galo' ? `O meio do seu sono foi às ${time}, antes das 2h. É o horário de quem dorme cedo.` : id === 'coruja' ? `O meio do seu sono foi às ${time}, depois das 4h30. É o horário de quem dorme tarde.` : `O meio do seu sono foi às ${time}, entre 2h e 4h30, o horário mais comum.`;
  return [`${hour} Você dormiu perto das ${bed} e acordou perto das ${wake}.`, enough, steady, ...whole];
}

/** O que mais as noites mostram. Só entra o que o relógio mediu. */
function findingsOf(nights: Night[], age: number | null): Finding[] {
  const [low] = sleepRange(age);
  const sorted = [...nights].sort((a, b) => coreOf(a) - coreOf(b));
  const [least, most] = [coreOf(sorted[0]), coreOf(sorted.at(-1)!)];
  const list: Finding[] = [{
    title: 'Da noite mais curta à mais longa', value: `${sleepText(least)} a ${sleepText(most)}`, good: most - least <= 90,
    text: most - least <= 90 ? 'As suas noites têm tamanhos parecidos. Isso ajuda o corpo a se organizar.' : `A diferença foi de ${gap(most - least)}. Dormir muito em uma noite não paga toda a falta das outras.`,
  }];
  const [free, work] = [nights.filter(weekend), nights.filter((night) => !weekend(night))];
  if (free.length >= 2 && work.length >= 3) {
    const later = Math.round(mean(free.map(middleOf)) - mean(work.map(middleOf)));
    const far = Math.abs(later);
    list.push({ title: 'Fim de semana', value: far < 15 ? 'Igual' : `${gap(far)} mais ${later > 0 ? 'tarde' : 'cedo'}`, good: far < 60,
      text: far < 60 ? 'O seu relógio interno quase não muda no fim de semana.' : 'É como trocar de fuso horário toda semana. Por isso a segunda-feira pesa mais.' });
  }
  const staged = nights.filter((night) => stageMinutes(night).length);
  if (staged.length >= WEEK.least) {
    const wakes = mean(staged.map(wakesOf));
    list.push({ title: 'Vezes que acordou', value: `${one(wakes)} por noite`, good: wakes < 3, text: `Conto só as vezes em que ficou 5 minutos ou mais acordado. ${wakes < 3 ? 'Acordar uma ou duas vezes é normal.' : 'Barulho, calor, álcool e ir ao banheiro são motivos comuns.'}` });
    const share = (stage: 'deep' | 'rem') => mean(staged.map((night) => {
      const all = stageMinutes(night);
      const asleep = all.reduce((sum, entry) => sum + (entry.stage === 'awake' ? 0 : entry.minutes), 0);
      return asleep ? all.find((entry) => entry.stage === stage)!.minutes / asleep : 0;
    }));
    const say = (value: number) => `${Math.round(value * 100)}% do sono`;
    list.push({ title: 'Sono profundo', value: say(share('deep')), good: null, text: 'É quando o corpo mais se recupera do treino. Em adultos, costuma ficar entre 10% e 25%, e diminui com a idade.' });
    list.push({ title: 'Sono REM', value: say(share('rem')), good: null, text: 'É a fase dos sonhos, ligada à memória e ao humor. Em adultos, costuma ficar perto de 20% a 25%. Ela vem mais no fim da noite.' });
  }
  const rests = nights.flatMap(({ rest }) => rest ?? []);
  if (rests.length >= WEEK.least) list.push({ title: 'Coração em repouso', value: `${Math.round(mean(rests))} bpm`, good: null, text: `Foi de ${Math.min(...rests)} a ${Math.max(...rests)} bpm nestas noites. Noites piores costumam deixar o coração mais rápido.` });
  const good = nights.filter((night) => coreOf(night) >= low).length;
  list.push({ title: `Noites com ${low / 60} h ou mais`, value: `${good} de ${nights.length}`, good: good >= nights.length - 2, text: 'É onde começa a referência de sono para a sua idade.' });
  return list;
}

export type SleepAnimal = { pattern: Pattern | null; reasons: string[]; findings: Finding[]; /** Noites que ainda faltam. */ missing: number };
export function sleepAnimal(days: HealthDay[], age: number | null): SleepAnimal {
  const nights = nightsIn(days, days.length - WINDOW.days, days.length).slice(-WINDOW.least);
  const pattern = patternOf(nights, WINDOW.least, age);
  return { pattern, reasons: pattern ? reasonsOf(nights, pattern, age) : [], findings: pattern ? findingsOf(nights, age) : [], missing: Math.max(0, WINDOW.least - nights.length) };
}

/** O bicho de cada uma das 4 últimas semanas, da mais nova para a mais antiga. */
export function animalWeeks(days: HealthDay[], age: number | null) {
  return Array.from({ length: 4 }, (_, back) => {
    const end = days.length - back * WEEK.days;
    const start = end - WEEK.days;
    return start < 0 ? null : { from: days[start].date, to: days[end - 1].date, pattern: patternOf(nightsIn(days, start, end), WEEK.least, age) };
  }).filter((week) => week !== null);
}

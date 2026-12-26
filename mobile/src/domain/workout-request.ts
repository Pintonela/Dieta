/** O que a pessoa já disse ao pedir um treino: "treino de peito de 40 minutos em casa". Só o que foi dito; o resto é perguntado. */
import { normalize } from './nutri-foods.ts';
import { FOCUSES, PLACES, PURPOSES, type Focus, type Place, type Purpose } from './workout-plan.ts';

export const MINUTES = [20, 30, 45, 60, 90];
export type WorkoutRequest = { purpose?: Purpose; focus?: Focus; place?: Place; minutes?: number };

const pick = <T,>(text: string, list: [RegExp, T][]) => list.find(([said]) => said.test(text))?.[1];
const FOCUS: [RegExp, Focus][] = [
  [/corpo (todo|inteiro)|full ?body/, 'corpo'], [/parte de cima|superior|\bupper\b/, 'cima'], [/posterior|gluteo|bumbum/, 'posterior'], [/\bpernas?\b|inferior|\blegs?\b|\blower\b|quadriceps/, 'pernas'],
  [/empurrar|\bpush\b/, 'empurrar'], [/puxar|\bpull\b/, 'puxar'], [/\bpeito|peitoral/, 'peito'], [/\bcostas?\b|dorsa(l|is)/, 'costas'], [/\bombros?\b/, 'ombros'], [/\bbracos?\b|biceps|triceps/, 'bracos'],
];
const PURPOSE: [RegExp, Purpose][] = [
  [/hipertrofia|(ganhar|crescer|aumentar)\b.*\b(musculos?|massa)|ganho de massa/, 'hipertrofia'], [/emagrecer|emagrecimento|perder (peso|gordura|barriga)|secar/, 'emagrecimento'], [/\bforca\b/, 'forca'],
  [/cardio|corrida|correr|folego|resistencia|endurance|caminhada/, 'endurance'], [/alongamento|alongar|mobilidade|flexibilidade/, 'flexibilidade'], [/performance|explosao|potencia/, 'performance'], [/manutencao|manter/, 'manutencao'], [/saude|disposicao/, 'saude'],
];
const PLACE: [RegExp, Place][] = [[/sem (equipamento|aparelho|peso)|peso do corpo|parque|\bpraca\b/, 'nada'], [/halter/, 'halteres'], [/elastico|faixa elastica|mini ?band/, 'elastico'], [/academia/, 'academia']];

/** O tempo mais próximo que cabe no que ela disse; menos de 20 minutos fica no menor. */
function minutesIn(typed: string) {
  let text = typed;
  // "às 7h" é o horário do treino, e não a duração.
  text = text.replace(/\b(?:as|das|desde as|la pelas|pelas)\s+(?:\d{1,2}|uma|duas)\s*(?:horas?|hrs?|h|:)?(?:\s*e\s*)?(?:meia|\d{2})?\b/g, ' ');
  // Três horas ou mais, ou com "da manhã", também é relógio: ninguém pede um treino tão longo.
  text = text.replace(/\b\d{1,2}\s*(?:horas?|h)\s*(?:\d{2})?\s+da (?:manha|tarde|noite)/g, ' ').replace(/\b(?:[3-9]|1\d|2[0-3])\s*(?:horas?|h)\s*(?:\d{2})?\b/g, ' ');
  const hours = text.match(/\b(\d|uma|duas)\s*(?:horas?|hr|h)(?![a-z])\s*(?:e\s*)?(meia|\d{1,2})?/);
  const only = text.match(/\b(\d{1,3})\s*(?:min|minutos?|')/);
  const hour = hours ? { uma: 1, duas: 2 }[hours[1]] ?? Number(hours[1]) : 0;
  const said = hours ? hour * 60 + (hours[2] === 'meia' ? 30 : Number(hours[2] ?? 0)) : only ? Number(only[1]) : /\bmeia hora\b/.test(text) ? 30 : null;
  return said ? [...MINUTES].reverse().find((value) => value <= said) ?? MINUTES[0] : undefined;
}

export function readWorkoutRequest(typed: string): WorkoutRequest {
  const text = normalize(typed);
  // Duas partes do corpo ("peito e costas") não cabem em uma escolha só: a pessoa decide na tela.
  const parts = FOCUS.filter(([said]) => said.test(text)).map(([, value]) => value);
  const found: WorkoutRequest = { purpose: pick(text, PURPOSE), focus: parts.length === 1 ? parts[0] : undefined, place: pick(text, PLACE), minutes: minutesIn(text) };
  return Object.fromEntries(Object.entries(found).filter(([, value]) => value !== undefined));
}

const labelIn = (list: { value: string; label: string }[], value: string | undefined) => list.find((entry) => entry.value === value)?.label;
export const describeRequest = ({ purpose, focus, place, minutes }: WorkoutRequest) =>
  [labelIn(FOCUSES, focus)?.replace(/ \(.*/, ''), labelIn(PURPOSES, purpose), minutes ? `${minutes} minutos` : null, labelIn(PLACES, place)].filter(Boolean).join(' · ');
/** Vem pelo endereço da tela: só valores conhecidos passam. */
export function parseRequest(value: string | undefined): WorkoutRequest {
  try {
    const raw = JSON.parse(value ?? '{}') as WorkoutRequest;
    return {
      ...(PURPOSES.some((entry) => entry.value === raw.purpose) ? { purpose: raw.purpose } : {}), ...(FOCUSES.some((entry) => entry.value === raw.focus) ? { focus: raw.focus } : {}),
      ...(PLACES.some((entry) => entry.value === raw.place) ? { place: raw.place } : {}), ...(MINUTES.includes(raw.minutes ?? 0) ? { minutes: raw.minutes } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * Relatório de evolução para levar a um profissional: HTML completo, A4, sem nada externo.
 * Função pura. Ausente aparece como "não informado", nunca zero. Sem diagnóstico nem recomendação.
 */
import { hasUnknownFood, hasUnknownMacros } from './free-meal.ts';
import { goalsOf, GOALS } from './goals.ts';
import { DAYS, formatDate, localDateKey, sumMacros, type Measurement, type OrbeSnapshot } from './orbe-state.ts';
import { HEALTH, readHealth } from './safety.ts';
import { exerciseKey } from './training.ts';
import { summarizeWeek } from './week-summary.ts';
import { describeSet, readUntil, setsOf, topSet, type SetDetail, type Training } from './workouts.ts';

export const REPORT_WEEKS = [4, 8, 12] as const;
export type ReportWeeks = (typeof REPORT_WEEKS)[number];
export const REPORT_SECTIONS = [
  { value: 'assessment', label: 'Última avaliação' },
  { value: 'history', label: 'Evolução das medidas' },
  { value: 'goals', label: 'Objetivos' },
  { value: 'diet', label: 'Dieta' },
  { value: 'training', label: 'Treinos' },
] as const;
export type ReportSection = (typeof REPORT_SECTIONS)[number]['value'];
export type ReportOptions = { weeks: ReportWeeks; sections: ReportSection[]; name?: string };

const MISSING = 'não informado';
const MAX_EXERCISES = 12;

/** Todo texto que vem dos dados passa por aqui antes de entrar no HTML. */
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const textOf = (value: string | null | undefined) => escapeHtml(value?.trim() || MISSING);
const date = (key: string) => escapeHtml(formatDate(key));
/** 1234.5 → "1.234,5". */
function plain(value: number, digits: number) {
  const [integer, decimal] = value.toFixed(digits).split('.');
  return `${integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${decimal ? `,${decimal}` : ''}`;
}
const amount = (value: number | null | undefined, unit: string, digits = 1) => (value == null ? MISSING : `${plain(value, digits)} ${unit}`);

type Row = string[];
/** As células chegam já escapadas. */
const table = (head: string[], rows: Row[]) =>
  `<table><thead><tr>${head.map((cell) => `<th>${cell}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const pairs = (rows: [string, string][]) => `<table class="pairs"><tbody>${rows.map(([label, value]) => `<tr><th>${label}</th><td>${value}</td></tr>`).join('')}</tbody></table>`;
const section = (title: string, ...content: string[]) => `<section><h2>${title}</h2>${content.join('')}</section>`;
const note = (content: string) => `<p class="note">${content}</p>`;

type Metric = { key: 'weight' | 'bodyFat' | 'waist' | 'leanMass' | 'fatMass'; label: string; unit: string; change: string };
const METRICS: Metric[] = [
  { key: 'weight', label: 'Peso', unit: 'kg', change: 'kg' },
  { key: 'bodyFat', label: 'Gordura corporal', unit: '%', change: 'pontos percentuais' },
  { key: 'waist', label: 'Cintura', unit: 'cm', change: 'cm' },
  { key: 'leanMass', label: 'Massa magra', unit: 'kg', change: 'kg' },
  { key: 'fatMass', label: 'Massa gorda', unit: 'kg', change: 'kg' },
];

function assessmentSection(latest: Measurement | undefined, start: string) {
  if (!latest) return section('Última avaliação', note('Nenhuma avaliação registrada: medidas não informadas.'));
  const { body } = latest;
  return section('Última avaliação',
    latest.date < start ? note('Esta avaliação é anterior ao período escolhido.') : '',
    pairs([
      ['Data', date(latest.date)],
      ['Método', textOf(latest.method)],
      ...METRICS.map(({ key, label, unit }): [string, string] => [label, amount(latest[key], unit)]),
      ['Altura', amount(body?.height, 'cm', 0)],
      ['Idade', amount(body?.age, 'anos', 0)],
      ['Sexo usado no cálculo', body?.sex === 'male' ? 'masculino' : body?.sex === 'female' ? 'feminino' : MISSING],
      ['Metabolismo basal (estimativa)', amount(latest.tmb, 'kcal por dia', 0)],
      ['Gasto diário (estimativa)', amount(latest.get, 'kcal por dia', 0)],
    ]));
}

type Point = { date: string; value: number };
const dayNumber = (key: string) => Date.parse(`${key}T12:00:00Z`) / 86_400_000;

/** Linha preta com o valor escrito em cada ponto, para ler sem cor. */
function chart({ label, unit }: Metric, points: Point[]) {
  const values = points.map(({ value }) => value);
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const first = dayNumber(points[0].date);
  const span = dayNumber(points[points.length - 1].date) - first;
  const placed = points.map(({ date: key, value }, index) => ({
    value,
    x: 40 + (span ? (dayNumber(key) - first) / span : index / (points.length - 1)) * 520,
    y: max === min ? 70 : 110 - ((value - min) / (max - min)) * 80,
  }));
  // Com muitos pontos os números se sobrepõem: ficam só os das pontas; a tabela tem todos.
  const labelled = (index: number) => points.length <= 8 || index === 0 || index === points.length - 1;
  return `<figure><figcaption>${label} (${unit})</figcaption><svg viewBox="0 0 600 150" width="100%" role="img" aria-label="Gráfico de ${label}">`
    + '<line x1="30" y1="125" x2="570" y2="125" stroke="#999"/>'
    + `<polyline fill="none" stroke="#000" stroke-width="2" points="${placed.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}"/>`
    + placed.map(({ x, y, value }, index) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="#000"/>`
      + (labelled(index) ? `<text x="${x.toFixed(1)}" y="${(y - 9).toFixed(1)}" text-anchor="middle">${plain(value, 1)}</text>` : '')).join('')
    + `<text x="30" y="142">${date(points[0].date)}</text><text x="570" y="142" text-anchor="end">${date(points[points.length - 1].date)}</text></svg></figure>`;
}

/** `measurements` já são só as do período, da mais nova para a mais antiga. */
function historySection(measurements: Measurement[]) {
  if (!measurements.length) return section('Evolução das medidas', note('Nenhuma avaliação neste período.'));
  const ordered = [...measurements].reverse();
  const series = METRICS.map((metric) => ({
    metric,
    points: ordered.flatMap((entry): Point[] => { const value = entry[metric.key]; return value == null ? [] : [{ date: entry.date, value }]; }),
  }));
  const changes = series.map(({ metric, points }): Row => {
    if (points.length < 2) return [metric.label, points.length ? 'só uma medida no período' : MISSING];
    const [from, to] = [points[0], points[points.length - 1]];
    const difference = to.value - from.value;
    const signed = Math.abs(difference) < 0.05 ? 'sem mudança' : `${difference > 0 ? '+' : '−'}${plain(Math.abs(difference), 1)} ${metric.change}`;
    return [metric.label, `${signed} (de ${amount(from.value, metric.unit)} em ${date(from.date)} para ${amount(to.value, metric.unit)} em ${date(to.date)})`];
  });
  return section('Evolução das medidas',
    table(['Data', 'Método', ...METRICS.map(({ label, unit }) => `${label} (${unit})`)],
      ordered.map((entry) => [date(entry.date), textOf(entry.method), ...METRICS.map(({ key }) => { const value = entry[key]; return value == null ? MISSING : plain(value, 1); })])),
    '<h3>Mudanças no período</h3>',
    table(['Medida', 'Mudança'], changes),
    ...series.filter(({ points }) => points.length >= 2).map(({ metric, points }) => chart(metric, points)));
}

function goalsSection(latest: Measurement | undefined) {
  const focus = latest?.focus;
  const goals = goalsOf(focus).map((value) => GOALS.find((goal) => goal.value === value)!.label);
  const days = DAYS.filter(({ id }) => focus?.trainingDays?.split(',').includes(id)).map(({ name }) => name).join(', ');
  return section('Objetivos',
    latest ? note(`Informados na avaliação de ${date(latest.date)}, em ordem de importância.`) : '',
    goals.length ? `<ol>${goals.map((goal) => `<li>${escapeHtml(goal)}</li>`).join('')}</ol>` : note('Objetivos: não informados.'),
    pairs([
      ['Restrições alimentares', textOf(focus?.foodRestrictions)],
      ['Saúde', textOf(readHealth(focus?.health).map((value) => HEALTH.find((entry) => entry.value === value)!.label).join(', '))],
      ['Preferências alimentares', textOf(focus?.foodPreferences)],
      ['Refeições por dia desejadas', textOf(focus?.mealCount)],
      ['Frequência de treino', textOf(focus?.trainingFrequency)],
      ['Dias de treino', textOf(days)],
      ['Tipo de treino', textOf(focus?.trainingType)],
      ['Experiência', textOf(focus?.trainingLevel)],
    ]));
}

function dietSection(snapshot: OrbeSnapshot, training: Training | null, now: Date) {
  const days = DAYS.flatMap(({ id, name }) => {
    const meals = (snapshot.mealsByDay[id] ?? []).filter(({ items }) => items.length);
    return meals.length ? [{ name, meals, open: hasUnknownFood(meals), partial: hasUnknownMacros(meals), total: sumMacros(meals.flatMap(({ items }) => items)) }] : [];
  });
  const row = (label: string, { kcal, protein, carbs, fat }: ReturnType<typeof sumMacros>, meals: string): Row =>
    [label, meals, plain(kcal, 0), plain(protein, 0), plain(carbs, 0), plain(fat, 0)];
  // Dia com refeição livre não tem macros conhecidos: fica fora da média.
  const closed = days.filter(({ partial }) => !partial);
  const total = sumMacros(closed.map((day) => day.total));
  const count = closed.length || 1;
  const average = { kcal: total.kcal / count, protein: total.protein / count, carbs: total.carbs / count, fat: total.fat / count };
  const meanMeals = closed.reduce((sum, { meals }) => sum + meals.length, 0) / count;

  // Dias com as mesmas refeições aparecem juntos.
  const menus = new Map<string, string[]>();
  for (const { name, meals } of days) {
    const menu = meals.map((meal) => `<li><strong>${escapeHtml(meal.title)}</strong>${meal.time ? ` (${escapeHtml(meal.time)})` : ''}: ${
      meal.items.map((item) => `${escapeHtml(item.name)}, ${textOf(item.quantity)}`).join('; ')}</li>`).join('');
    menus.set(menu, [...(menus.get(menu) ?? []), name]);
  }

  const { diet, start, end } = summarizeWeek(snapshot, training, now);
  const registered = diet.average;
  return section('Dieta',
    '<h3>Dieta planejada (atual)</h3>',
    days.length
      ? table(['Dia', 'Refeições', 'kcal', 'Proteína (g)', 'Carboidratos (g)', 'Gorduras (g)'], [
        ...days.map((day) => (day.open ? [day.name, String(day.meals.length), 'não informado: tem refeição livre', MISSING, MISSING, MISSING] : day.partial ? [day.name, String(day.meals.length), plain(day.total.kcal, 0), MISSING, MISSING, MISSING] : row(day.name, day.total, String(day.meals.length)))),
        ...(closed.length ? [row(`<strong>Média de ${closed.length} ${closed.length === 1 ? 'dia' : 'dias'} ${closed.length < days.length ? 'com calorias e macros conhecidos' : 'com dieta'}</strong>`, average, plain(meanMeals, 1))] : []),
      ]) + [...menus].map(([menu, names]) => `<div class="menu"><h4>${names.join(', ')}</h4><ul>${menu}</ul></div>`).join('')
      : note('Dieta planejada: não informada.'),
    `<h3>Registro de consumo: últimos 7 dias (${date(start)} a ${date(end)})</h3>`,
    pairs([
      ['Dias registrados por inteiro', `${diet.full + diet.open} de 7${diet.open ? ` (${diet.open} com comida sem calorias, fora da média)` : ''}`],
      ['Calorias por dia registradas', registered ? `${plain(registered.eaten, 0)} kcal (plano desses dias: ${plain(registered.planned, 0)} kcal)` : MISSING],
      ['Proteína por dia registrada', registered?.protein ? `${plain(registered.protein.eaten, 0)} g em ${registered.protein.days} ${registered.protein.days === 1 ? 'dia' : 'dias'} (plano desses dias: ${plain(registered.protein.planned, 0)} g)` : MISSING],
    ]),
    note('A média usa só os dias registrados por inteiro, comparados com o plano atual. O Norbi não guarda com segurança o consumo mais antigo: este relatório não informa a adesão à dieta antes desses 7 dias.'));
}

const isAssisted = (title: string) => /assist|gra?vi?tr?on/i.test(title);

function trainingSection(training: Training | null, start: string, end: string) {
  if (!training) return section('Treinos', note('Treinos: não informados. O histórico não estava disponível neste aparelho.'));
  const dayOf = (time: string) => localDateKey(new Date(time));
  const inPeriod = training.workouts.filter((workout) => { const key = dayOf(workout.startTime); return key >= start && key <= end; });
  const covered = training.workouts.some((workout) => dayOf(workout.startTime) < start) || (!training.more && (training.sync?.done ?? true));
  const read = readUntil(training);
  const warnings = [
    covered ? '' : note('<strong>Atenção: o histórico de treinos recebido não cobre todo o período.</strong> Os números abaixo podem estar incompletos.'),
    read < end ? note(`Treinos lidos em ${date(read)}. Os feitos depois dessa data não aparecem.`) : '',
  ];
  if (!inPeriod.length) return section('Treinos', ...warnings, note('Nenhum treino deste período no histórico recebido.'));

  const sets = inPeriod.map(setsOf).filter((value) => value !== null);
  const exercises = new Map<string, { title: string; days: Map<string, SetDetail> }>();
  // Os treinos chegam do mais novo para o mais antigo.
  for (const workout of inPeriod) {
    const key = dayOf(workout.startTime);
    for (const exercise of workout.exercises) {
      const set = topSet(exercise);
      if (!set) continue;
      const id = exerciseKey(exercise);
      const known = exercises.get(id) ?? { title: exercise.title, days: new Map<string, SetDetail>() };
      // Mesmo exercício duas vezes no dia: fica a maior série.
      const other = known.days.get(key);
      if (!other || set.weightKg! > other.weightKg! || (set.weightKg === other.weightKg && (set.reps ?? 0) > (other.reps ?? 0))) known.days.set(key, set);
      exercises.set(id, known);
    }
  }
  const main = [...exercises.values()].sort((a, b) => b.days.size - a.days.size || a.title.localeCompare(b.title)).slice(0, MAX_EXERCISES);
  const load = (key: string, set: SetDetail) => `${escapeHtml(describeSet(set) ?? MISSING)} (${date(key)})`;
  const rows = main.map(({ title, days }): Row => {
    const keys = [...days.keys()].sort();
    const [first, last] = [keys[0], keys[keys.length - 1]];
    return [`${escapeHtml(title)}${isAssisted(title) ? ' (assistido: a carga é a ajuda)' : ''}`, load(first, days.get(first)!), keys.length > 1 ? load(last, days.get(last)!) : 'só um dia no período', String(keys.length)];
  });
  return section('Treinos', ...warnings,
    pairs([
      ['Dias com treino', String(new Set(inPeriod.map((workout) => dayOf(workout.startTime))).size)],
      ['Treinos registrados', String(inPeriod.length)],
      ['Séries registradas', sets.length ? plain(sets.reduce((total, value) => total + value, 0), 0) : MISSING],
    ]),
    rows.length
      ? '<h3>Principais cargas: primeira e última do período</h3>' + table(['Exercício', 'Primeira', 'Última', 'Dias'], rows)
        + note('Maior série de cada dia, sem aquecimento. Aparecem os exercícios feitos em mais dias.')
      : note('Cargas: não informadas neste período.'));
}

const STYLE = `
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #000; font-family: sans-serif; font-size: 10.5pt; line-height: 1.4; }
h1 { font-size: 18pt; margin: 0 0 4pt; }
h2 { font-size: 13pt; margin: 16pt 0 6pt; padding-bottom: 3pt; border-bottom: 1.5pt solid #000; break-after: avoid; }
h3, h4 { font-size: 11pt; margin: 10pt 0 4pt; break-after: avoid; }
p { margin: 3pt 0; }
ul, ol { margin: 4pt 0; padding-left: 18pt; }
table { width: 100%; border-collapse: collapse; margin: 4pt 0; font-size: 9.5pt; }
thead { display: table-header-group; }
tr, li, figure { break-inside: avoid; }
th, td { border: 0.75pt solid #888; padding: 3pt 5pt; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
thead th { background: #eee; }
.pairs th { width: 42%; font-weight: normal; }
.note { color: #333; font-size: 9.5pt; }
figure { margin: 8pt 0; }
figcaption { font-weight: bold; }
svg text { font-size: 12px; fill: #000; }
`;

export function buildReport(snapshot: OrbeSnapshot, training: Training | null, { weeks, sections, name }: ReportOptions, now = new Date()): string {
  const end = localDateKey(now);
  const start = localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - weeks * 7 + 1));
  // A avaliação automática do site é fictícia, mesmo que venha em dados antigos.
  const real = { ...snapshot, measurements: snapshot.measurements.filter(({ id }) => id !== 'm-init') };
  const [latest] = real.measurements;
  const chosen = new Set(sections);
  const origin = [
    `Dieta e avaliações: ${snapshot.source === 'cloud' ? 'nuvem do Norbi' : 'backup importado'}, atualizados em ${date(localDateKey(new Date(snapshot.importedAt)))}.`,
    'Treinos: Norbi e Hevy, como registrados pela pessoa.',
    'Os dados são informados pela própria pessoa e não foram conferidos por um profissional.',
    'Composição corporal, metabolismo basal e gasto diário são estimativas. Métodos diferentes podem dar resultados diferentes.',
    'Calorias e macros vêm da base de alimentos do app e são aproximados.',
    'Dobras, outras circunferências, fotos e exames não entram neste relatório.',
    'Este relatório não é diagnóstico nem recomendação.',
  ];
  return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">'
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">'
    + `<meta name="viewport" content="width=device-width, initial-scale=1"><title>Relatório de evolução</title><style>${STYLE}</style></head><body>`
    + '<header><h1>Relatório de evolução</h1>'
    + `<p>Nome: ${textOf(name?.slice(0, 80))}</p>`
    + `<p>Gerado em ${date(end)} · Período: ${date(start)} a ${date(end)} (${weeks} semanas)</p></header>`
    + (chosen.has('assessment') ? assessmentSection(latest, start) : '')
    + (chosen.has('history') ? historySection(real.measurements.filter((entry) => entry.date >= start && entry.date <= end)) : '')
    + (chosen.has('goals') ? goalsSection(latest) : '')
    + (chosen.has('diet') ? dietSection(real, training, now) : '')
    + (chosen.has('training') ? trainingSection(training, start, end) : '')
    + section('Origem dos dados e limites', `<ul>${origin.map((line) => `<li>${line}</li>`).join('')}</ul>`)
    + '</body></html>';
}

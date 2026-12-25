import { calculateBodyAssessment, calculateEnergyExpenditure, getSkinfoldSites, type AssessmentInput } from './body-assessment-engine.mjs';
import { goalsOf } from './goals.ts';
import { localDateKey, parseMeasurement, type Measurement } from './orbe-state.ts';

type Choice = { value: string; label: string };
export type Field = { id: string; label: string; unit: string; min: number; max: number };

/** Faixas e opções do formulário do site. */
export const METHODS: Choice[] = [
  { value: 'navy', label: 'Circunferências (Navy)' }, { value: 'army', label: 'Cintura e altura (Army)' },
  { value: 'jp3', label: '3 dobras' }, { value: 'jp7', label: '7 dobras' }, { value: 'manual', label: 'Laudo ou DXA' },
];
export const SEXES: Choice[] = [{ value: 'male', label: 'Masculina' }, { value: 'female', label: 'Feminina' }];
export const ACTIVITIES: Choice[] = [
  { value: 'sedentary', label: 'Sedentário' }, { value: 'light', label: 'Leve' }, { value: 'moderate', label: 'Moderado' },
  { value: 'active', label: 'Ativo' }, { value: 'veryActive', label: 'Muito ativo' }, { value: 'extremelyActive', label: 'Extremamente ativo' },
];
export const MANUAL_SOURCES: Choice[] = [
  { value: 'dxa', label: 'Exame DXA' }, { value: 'professional', label: 'Avaliação profissional' }, { value: 'other', label: 'Outro método' },
];
const same = (...values: string[]) => values.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }));
export const FOCUS: { id: string; label: string; options: Choice[] }[] = [
  { id: 'horizon', label: 'Prazo', options: same('8 a 12 semanas', '3 a 6 meses', 'mais de 6 meses') },
  { id: 'trainingFrequency', label: 'Frequência de treino', options: same('não treino atualmente', '1 a 2 dias por semana', '3 a 4 dias por semana', '5 a 6 dias por semana', 'todos os dias') },
  { id: 'trainingType', label: 'Tipo de treino', options: same('musculação', 'cardio', 'treino misto', 'esporte', 'outro') },
  { id: 'mealCount', label: 'Refeições por dia', options: [...same('3', '4', '5'), { value: '6', label: '6 ou mais' }] },
];

export const LEVELS: Choice[] = same('iniciante', 'intermediário', 'avançado');

const cm = (id: string, label: string, min: number, max: number): Field => ({ id, label, unit: 'cm', min, max });
const mm = (id: string, label: string, max = 80): Field => ({ id, label, unit: 'mm', min: 1, max });
export const BASICS: Field[] = [
  { id: 'weight', label: 'Peso', unit: 'kg', min: 1, max: 400 },
  cm('height', 'Altura', 80, 250),
  { id: 'age', label: 'Idade', unit: 'anos', min: 18, max: 100 },
];
export const CIRCUMFERENCES: Field[] = [
  cm('abdomen', 'Abdômen (umbigo)', 20, 250), cm('waist', 'Cintura natural', 20, 250), cm('neck', 'Pescoço', 15, 100), cm('hip', 'Quadril', 30, 250),
  cm('chestCirc', 'Tórax', 30, 200), cm('armRelaxed', 'Braço relaxado', 10, 100), cm('armFlexed', 'Braço contraído', 10, 100),
  cm('forearm', 'Antebraço', 10, 100), cm('calfThigh', 'Coxa', 20, 150), cm('calf', 'Panturrilha', 15, 100),
];
const ARMY = [1, 2, 3].map((turn) => cm(`armyWaist${turn}`, `Cintura no umbigo, medida ${turn}`, 20, 250));
const FOLDS = [
  mm('chest', 'Peitoral'), mm('midaxillary', 'Axilar média'), mm('triceps', 'Tríceps'), mm('subscapular', 'Subescapular'),
  mm('abdomenFold', 'Abdominal', 100), mm('suprailiac', 'Suprailíaca'), mm('thigh', 'Coxa', 100),
];
const MANUAL: Field[] = [{ id: 'manualBf', label: 'Gordura do laudo', unit: '%', min: 1, max: 74.9 }];

/** Campos que só existem no método escolhido. */
export function methodFields(method: string, sex?: string): Field[] {
  if (method === 'army') return ARMY;
  if (method === 'manual') return MANUAL;
  return FOLDS.filter(({ id }) => getSkinfoldSites(method, sex).includes(id));
}

export type AssessmentRecord = { id: string; date: string; weight: number | null; bf: number | null; waist: number | null } & Record<string, unknown>;
export type AssessmentAdd = { kind: 'assessment'; record: AssessmentRecord };

/** Aceita vírgula e recusa texto ambíguo; campo vazio continua ausente. */
function readNumbers(form: AssessmentInput, fields: Field[]) {
  const input: AssessmentInput = {};
  for (const { id, label, unit, min, max } of fields) {
    const typed = form[id]?.trim();
    if (!typed) continue;
    const value = /^\d{1,3}([.,]\d{1,2})?$/.test(typed) ? Number(typed.replace(',', '.')) : NaN;
    if (!(value >= min && value <= max) || (id === 'age' && !Number.isInteger(value))) {
      throw new Error(`${label}: informe um valor entre ${min} e ${String(max).replace('.', ',')} ${unit}.`);
    }
    input[id] = String(value);
  }
  return input;
}

function readInput(form: AssessmentInput) {
  const method = form.method || 'navy';
  return {
    ...readNumbers(form, [...BASICS, ...CIRCUMFERENCES, ...methodFields(method, form.sex)]),
    method, sex: form.sex, activityLevel: form.activityLevel, manualSource: form.manualSource || 'dxa',
  };
}

export function previewAssessment(form: AssessmentInput) {
  const input = readInput(form);
  return { result: calculateBodyAssessment(input), energy: calculateEnergyExpenditure(input) };
}

/** `dd/mm/aaaa` para `aaaa-mm-dd`, sem aceitar data inexistente nem futura. */
export function parseDate(typed: string, now = new Date()) {
  const [, day, month, year] = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typed.trim()) ?? [];
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (!year || date.getDate() !== Number(day) || date.getMonth() !== Number(month) - 1) throw new Error('Informe a data como 23/12/2026.');
  const key = localDateKey(date);
  if (key > localDateKey(now)) throw new Error('A data da avaliação não pode ser futura.');
  return key;
}

/** Mesmo registro que o formulário do site grava. */
export function createAssessment(form: AssessmentInput, now = new Date()): AssessmentAdd {
  const date = parseDate(form.date ?? '', now);
  const { result, energy } = previewAssessment(form);
  const { metrics } = result;
  const informed = Object.entries(metrics).some(([id, value]) => id !== 'age' && Number.isFinite(value) && (value as number) > 0);
  if (!informed && result.bf === null) throw new Error('Informe ao menos uma medida para salvar a avaliação.');
  const source = result.method === 'manual' ? form.manualSource || 'dxa'
    : result.method === 'navy' ? 'circumference-equation'
    : result.method.startsWith('jp') ? 'skinfold-equation' : result.method;
  const [primary = '', secondary = '', tertiary = ''] = goalsOf(form);
  const focus: Record<string, string> = { primary, secondary, ...Object.fromEntries([...FOCUS.map(({ id }) => id), 'foodPreferences', 'foodRestrictions'].map((id) => [id, form[id]?.trim() ?? ''])) };
  // Campos que o site ainda não tem: só entram quando preenchidos.
  for (const [id, value] of Object.entries({ tertiary, trainingDays: form.trainingDays, trainingLevel: form.trainingLevel, health: form.health })) if (value) focus[id] = value;
  return { kind: 'assessment', record: {
    id: `m-${now.getTime()}`, date,
    weight: metrics.weight, bf: result.bf, waist: metrics.armyWaistAverage ?? metrics.abdomen ?? metrics.waist,
    method: result.method, methodLabel: result.methodLabel, sex: result.sex, age: metrics.age, metrics,
    whtr: result.whtr, fatMass: result.fatMass, leanMass: result.leanMass, source, energy, dietaryFocus: focus,
  } };
}

/** Excluir vale para o registro inteiro, inclusive as medidas que o app não mostra. */
export type AssessmentDelete = { kind: 'assessmentDelete'; id: string };

export const toMeasurement = (record: AssessmentRecord): Measurement => parseMeasurement(record);

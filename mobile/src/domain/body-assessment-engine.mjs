const CM_PER_INCH = 2.54;

const finitePositive = value => Number.isFinite(Number(value)) && Number(value) > 0;
const num = value => value === '' || value == null ? null : Number(value);
const log10 = value => Math.log(value) / Math.LN10;

export const ASSESSMENT_METHODS = Object.freeze({
  navy: 'Equação de circunferências Navy/DoD',
  army: 'Army WHtR (cintura/altura)',
  jp3: 'Jackson–Pollock 3 dobras',
  jp7: 'Jackson–Pollock 7 dobras',
  manual: 'Resultado manual / DXA'
});

export function getSkinfoldSites(method, sex) {
  if (method === 'jp7') return ['chest','midaxillary','triceps','subscapular','abdomenFold','suprailiac','thigh'];
  if (method !== 'jp3') return [];
  if (sex === 'male') return ['chest','abdomenFold','thigh'];
  if (sex === 'female') return ['triceps','suprailiac','thigh'];
  return [];
}

export function calculateBodyAssessment(input = {}) {
  const method = input.method || 'navy';
  const sex = input.sex === 'female' ? 'female' : input.sex === 'male' ? 'male' : null;
  const age = num(input.age);
  const height = num(input.height);
  const weight = num(input.weight);
  const abdomen = num(input.abdomen);
  const waist = num(input.waist);
  const neck = num(input.neck);
  const hip = num(input.hip);
  const armyWaist1 = num(input.armyWaist1);
  const armyWaist2 = num(input.armyWaist2);
  const armyWaist3 = num(input.armyWaist3);
  const armyWaistAverage = [armyWaist1, armyWaist2, armyWaist3].every(finitePositive) ? (armyWaist1 + armyWaist2 + armyWaist3) / 3 : null;
  const extraMetrics = Object.fromEntries(['chestCirc','armRelaxed','armFlexed','forearm','calfThigh','calf'].map(key => [key, num(input[key])]));
  const skin = Object.fromEntries(['chest','midaxillary','triceps','subscapular','abdomenFold','suprailiac','thigh'].map(key => [key, num(input[key])]));
  let bf = null;
  let whtr = null;
  let status = 'missing';
  let message = 'Preencha as medidas necessárias para o método selecionado.';

  if (method === 'navy') {
    const circumference = sex === 'male' ? abdomen - neck : waist + hip - neck;
    const ready = sex && finitePositive(height) && finitePositive(neck) &&
      (sex === 'male' ? finitePositive(abdomen) && abdomen > neck : finitePositive(waist) && finitePositive(hip) && waist + hip > neck);
    if (ready) {
      const hIn = height / CM_PER_INCH;
      const cIn = circumference / CM_PER_INCH;
      const estimate = sex === 'male'
        ? 86.010 * log10(cIn) - 70.041 * log10(hIn) + 36.76
        : 163.205 * log10(cIn) - 97.684 * log10(hIn) - 78.387;
      if (estimate > 0 && estimate < 75) {
        bf = estimate;
        status = 'calculated';
        message = 'Estimativa pela equação clássica de circunferências Navy/DoD. Não equivale a uma medição direta nem ao protocolo oficial atual da Marinha.';
      } else {
        status = 'invalid';
        message = 'As medidas informadas produziram um resultado fora da faixa válida da equação.';
      }
    } else {
      message = sex ? (sex === 'male'
        ? 'Para estimar: altura, abdômen na altura do umbigo e pescoço.'
        : 'Para estimar: altura, cintura natural, quadril e pescoço.') : 'Selecione a categoria da equação para calcular.';
    }
  } else if (method === 'army') {
    if (finitePositive(height) && finitePositive(armyWaistAverage)) {
      whtr = armyWaistAverage / height;
      status = 'calculated';
      message = whtr < 0.55
        ? 'WHtR abaixo de 0,55. Indicador de triagem, não percentual de gordura.'
        : 'WHtR igual ou acima de 0,55. Indicador de triagem, não percentual de gordura.';
    } else {
      message = 'Para calcular WHtR pelo protocolo Army: altura e três medidas de cintura na altura do umbigo.';
    }
  } else if (method === 'jp3' || method === 'jp7') {
    const keys = getSkinfoldSites(method, sex);
    const maxAge = sex === 'male' ? 61 : 55;
    const ready = sex && Number.isFinite(age) && age >= 18 && age <= maxAge && keys.every(key => finitePositive(skin[key]));
    if (ready) {
      const sum = keys.reduce((total, key) => total + skin[key], 0);
      const density = method === 'jp3'
        ? (sex === 'male'
          ? 1.10938 - 0.0008267 * sum + 0.0000016 * sum ** 2 - 0.0002574 * age
          : 1.0994921 - 0.0009929 * sum + 0.0000023 * sum ** 2 - 0.0001392 * age)
        : (sex === 'male'
          ? 1.112 - 0.00043499 * sum + 0.00000055 * sum ** 2 - 0.00028826 * age
          : 1.097 - 0.00046971 * sum + 0.00000056 * sum ** 2 - 0.00012828 * age);
      const estimate = (4.95 / density - 4.5) * 100;
      if (density > 0.9 && density < 1.2 && estimate > 0 && estimate < 75) {
        bf = estimate;
        status = 'calculated';
        message = 'Estimativa por Jackson–Pollock + Siri. Depende da técnica e da equação selecionada.';
      } else {
        status = 'invalid';
        message = 'As medidas informadas produziram um resultado fora da faixa válida da equação.';
      }
    } else {
      message = 'Informe categoria da equação, idade dentro da faixa validada (homens: 18–61; mulheres: 18–55) e todas as dobras exigidas pelo protocolo.';
    }
  } else if (method === 'manual') {
    const manualBf = num(input.manualBf);
    if (Number.isFinite(manualBf) && manualBf > 0 && manualBf < 75) {
      bf = manualBf;
      status = 'calculated';
      message = input.manualSource === 'dxa' ? 'Resultado transcrito de exame DXA.' : 'Resultado informado manualmente.';
    } else {
      message = 'Informe o percentual de gordura obtido no exame ou avaliação profissional.';
    }
  } else {
    status = 'invalid';
    message = 'Método de avaliação desconhecido.';
  }

  const fatMass = finitePositive(weight) && Number.isFinite(bf) ? weight * bf / 100 : null;
  const leanMass = finitePositive(weight) && Number.isFinite(bf) ? weight - fatMass : null;
  return {
    method,
    methodLabel: ASSESSMENT_METHODS[method] || 'Método desconhecido',
    sex,
    status,
    message,
    bf: Number.isFinite(bf) ? Math.round(bf * 10) / 10 : null,
    whtr: Number.isFinite(whtr) ? Math.round(whtr * 1000) / 1000 : null,
    fatMass: Number.isFinite(fatMass) ? Math.round(fatMass * 10) / 10 : null,
    leanMass: Number.isFinite(leanMass) ? Math.round(leanMass * 10) / 10 : null,
    metrics: { age, height, weight, abdomen, waist, neck, hip, armyWaist1, armyWaist2, armyWaist3, armyWaistAverage, ...extraMetrics, ...skin }
  };
}


export const ACTIVITY_LEVELS = Object.freeze({
  sedentary: { label: 'Sedentário', factor: 1.2 },
  light: { label: 'Leve', factor: 1.375 },
  moderate: { label: 'Moderado', factor: 1.55 },
  active: { label: 'Ativo', factor: 1.725 },
  veryActive: { label: 'Muito ativo', factor: 1.9 },
  extremelyActive: { label: 'Extremamente ativo', factor: 2.0 }
});

export function calculateEnergyExpenditure(input = {}) {
  const sex = input.sex === 'female' ? 'female' : input.sex === 'male' ? 'male' : null;
  const age = num(input.age);
  const weight = num(input.weight);
  const height = num(input.height);
  const activityLevel = input.activityLevel || '';
  const activity = ACTIVITY_LEVELS[activityLevel];
  const valid = Boolean(sex) && Number.isFinite(age) && age >= 18 && age <= 100 &&
    finitePositive(weight) && weight >= 1 && weight <= 400 &&
    finitePositive(height) && height >= 80 && height <= 250 && Boolean(activity);
  if (!valid) return { status: 'missing', tmb: null, get: null, activityLevel: activity ? activityLevel : null, activityFactor: activity?.factor ?? null, message: 'Para estimar TMB e GET, informe categoria da equação, idade (18–100 anos), peso, altura e nível de atividade.' };
  // Mifflin–St Jeor (1990): estimativa de repouso para adultos.
  const tmb = 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
  const get = tmb * activity.factor;
  if (!Number.isFinite(tmb) || tmb <= 0 || !Number.isFinite(get) || get <= 0) return { status: 'invalid', tmb: null, get: null, activityLevel, activityFactor: activity.factor, message: 'Não foi possível calcular o gasto energético com os dados informados.' };
  return { status: 'calculated', method: 'mifflin-st-jeor', methodLabel: 'Mifflin–St Jeor', tmb: Math.round(tmb), get: Math.round(get), activityLevel, activityLabel: activity.label, activityFactor: activity.factor, message: 'Estimativa para adultos. O GET é a TMB multiplicada pelo fator de atividade selecionado; ajuste conforme a evolução real do peso e da rotina.' };
}

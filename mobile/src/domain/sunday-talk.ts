/** Conversa de domingo: a semana em poucas frases e uma proposta só, por regras do app. Nada muda sem a pessoa aceitar. */
import { goalSource, LIMITS, readGoal, stepCalories, type DietAdjust } from './diet.ts';
import { totalsOf, verifiedMeals } from './engine.ts';
import { goalsOf } from './goals.ts';
import { DAYS, localDateKey, type OrbeSnapshot } from './orbe-state.ts';
import { plannedMean } from './projection.ts';
import { healthOf, needsCare, noDeficit } from './safety.ts';
import { summarizeWeek } from './week-summary.ts';
import { realSpend, SPEND_RULES } from './weight.ts';
import type { Training } from './workouts.ts';

/** Um passo pequeno por vez: o peso leva semanas para mostrar o efeito. */
export const STEP = 150;
/** Dieta planejada e comida das últimas semanas precisam ser quase iguais: sem isso, o peso fala de outra dieta. */
const SAME_DIET = 100;
const MAX_WEEKLY_LOSS = 0.01;

export type Proposal =
  | { kind: 'dieta'; title: string; why: string; before: number; after: number; changes: DietAdjust[] }
  | { kind: 'abrir'; title: string; why: string; label: string; path: '/' | '/planejar' | '/semana' | '/semana-leve' | '/avaliar' | '/evolucao' }
  | { kind: 'manter'; title: string; why: string };
export type SundayTalk = { start: string; end: string; notes: string[]; proposal: Proposal };

/** Aos domingos e segundas, até ser vista. */
export function talkIsDue(seen: string | null, now = new Date()) {
  const back = [0, 1].find((days) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getDay() === 0);
  return back !== undefined && !(seen && seen >= localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back)));
}

/** Para onde mexer nas calorias, pelo objetivo e pelo peso das últimas semanas. */
function direction(goal: string | undefined, weekly: number, weight: number): { step: number; why: string } | null {
  if (weekly < -MAX_WEEKLY_LOSS * weight) return { step: STEP, why: 'Seu peso está caindo rápido, mais de 1% por semana. Comer um pouco mais ajuda a não perder músculo.' };
  if (goal === 'emagrecimento') return weekly > 0.1 ? { step: -STEP, why: 'Você seguiu a dieta, e o peso subiu nas últimas semanas.' } : weekly > -0.1 ? { step: -STEP, why: 'Você seguiu a dieta, e o peso ficou parado nas últimas semanas.' } : null;
  if (goal === 'hipertrofia' || goal === 'ganho de massa muscular') {
    if (weekly <= 0) return { step: STEP, why: 'Você seguiu a dieta, e o peso não subiu nas últimas semanas.' };
    return weekly > 0.005 * weight ? { step: -STEP, why: 'O peso está subindo rápido, e parte disso costuma ser gordura.' } : null;
  }
  if (goal !== 'manutenção') return null;
  return weekly > 0.25 ? { step: -STEP, why: 'Você quer manter o peso, e ele está subindo.' } : weekly < -0.25 ? { step: STEP, why: 'Você quer manter o peso, e ele está caindo.' } : null;
}

/** `null` quando falta dado, quando a saúde pede um profissional ou quando o ajuste não cabe nos limites do app. */
export function dietStep(snapshot: OrbeSnapshot, now = new Date()): Extract<Proposal, { kind: 'dieta' }> | null {
  const { measurements, plan } = snapshot;
  const health = healthOf(measurements);
  const source = goalSource(snapshot);
  const planned = plannedMean(snapshot);
  const spend = realSpend(snapshot, now);
  if (needsCare(health) || !plan || !source?.weight || planned === null || spend.status !== 'ready' || Math.abs(spend.intake - planned) > SAME_DIET) return null;
  const move = direction(goalsOf(measurements[0].focus)[0], spend.weekly, source.weight);
  if (!move) return null;
  try {
    const days = DAYS.map(({ id }) => {
      const total = totalsOf(verifiedMeals(plan.meals[id] ?? []));
      // Parte do que a dieta já é, e não de uma meta antiga: só as calorias mudam, e a divisão continua parecida.
      const between = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, value)).toFixed(2);
      const goal = readGoal({ kcal: String(Math.round(total.kcal + move.step)), protein: between(total.p / source.weight!, LIMITS.protein), fat: between((total.g * 9 * 100) / total.kcal, LIMITS.fat) }, source.weight, source.date, move.step > 0 ? { health } : { tmb: source.tmb, get: source.get, thin: source.thin, health });
      return stepCalories(snapshot, id, goal, move.step);
    });
    const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
    const [before, after] = [mean(days.map((day) => day.before.kcal)), mean(days.map((day) => day.after.kcal))];
    // As porções têm limites: se o resultado não anda para o lado certo, não há o que propor.
    if ((after - before) * Math.sign(move.step) < 50 || Math.abs(after - before) > 1.5 * STEP) return null;
    return { kind: 'dieta', title: move.step > 0 ? 'Comer um pouco mais' : 'Comer um pouco menos', why: move.step > 0 && source.thin ? `${move.why} Você está abaixo do peso: converse também com um médico ou nutricionista.` : move.why, before, after, changes: days.map(({ change }) => change) };
  } catch {
    return null;
  }
}

const kilos = (weekly: number) => `${Math.abs(weekly).toFixed(1).replace('.', ',')} kg por semana`;

/** Doença, gestação ou peso baixo: diz o que o peso fez e indica o profissional, antes de qualquer outra ideia. */
function careFirst(snapshot: OrbeSnapshot, now: Date): Proposal | null {
  const spend = realSpend(snapshot, now);
  const source = goalSource(snapshot);
  if (spend.status !== 'ready' || !source?.weight) return null;
  const health = healthOf(snapshot.measurements);
  const { weekly } = spend;
  const fast = weekly < -MAX_WEEKLY_LOSS * source.weight;
  const losing = weekly < -0.1;
  const title = 'Falar com um profissional';
  if (needsCare(health) && (fast || (noDeficit(health) && losing))) return { kind: 'manter', title, why: `Seu peso está caindo cerca de ${kilos(weekly)}. Pela sua resposta de saúde, mostre isso ao seu médico ou nutricionista nos próximos dias. Eu não mudo a sua dieta sozinho.` };
  if (source.thin && !fast && losing) return { kind: 'manter', title, why: `Você está abaixo do peso para a sua idade e perde cerca de ${kilos(weekly)}. Não é hora de emagrecer: fale com um médico ou nutricionista.` };
  return null;
}

/** Por que nada muda: o motivo de verdade, e nunca um “está tudo bem” sem dado. */
function staying(snapshot: OrbeSnapshot, now: Date): Proposal {
  const keep = (title: string, why: string): Proposal => ({ kind: 'manter', title, why });
  const spend = realSpend(snapshot, now);
  const source = goalSource(snapshot);
  if (needsCare(healthOf(snapshot.measurements))) return keep('Seguir com o seu profissional', 'Pela sua resposta de saúde, quem ajusta a sua dieta é o seu médico ou nutricionista. Leve a ele o resumo desta semana.');
  if (source?.thin) return keep('Falar com um profissional', 'Você está abaixo do peso para a sua idade. Um médico ou nutricionista pode dizer o melhor caminho.');
  if (spend.status === 'collecting') return keep('Continuar registrando', `Ainda faltam dias para eu conferir as calorias: tenho ${spend.fullDays} dias completos e preciso de ${spend.neededDays}, com pesos anotados.`);
  if (spend.status !== 'ready') return keep('Esperar mais uma semana', 'Seu peso está oscilando muito, e ainda não dá para saber se a dieta está certa. Pese-se de manhã, em jejum, mais dias.');
  const planned = plannedMean(snapshot);
  if (planned !== null && Math.abs(spend.intake - planned) > SAME_DIET) return keep('Seguir a dieta de agora', 'O que você comeu nas últimas semanas foi diferente do plano. Siga a dieta por mais uns dias antes de mudar as calorias.');
  const move = source?.weight ? direction(goalsOf(snapshot.measurements[0].focus)[0], spend.weekly, source.weight) : null;
  if (move) return keep('Não mudar sozinho', `${move.why} Mas eu não consigo ajustar mais sem passar dos limites seguros. Fale com um nutricionista.`);
  return keep('Seguir como está', Math.abs(spend.weekly) < 0.1 ? 'Seu peso está estável, e a dieta está sendo seguida.' : `Seu peso está ${spend.weekly < 0 ? 'caindo' : 'subindo'} cerca de ${kilos(spend.weekly)}, em um ritmo tranquilo.`);
}

export function sundayTalk(snapshot: OrbeSnapshot, training: Training | null, now = new Date()): SundayTalk {
  const summary = summarizeWeek(snapshot, training, now);
  const { diet, training: week, loads, measures } = summary;
  const talk = (proposal: Proposal): SundayTalk => ({ start: summary.start, end: summary.end, notes: summary.highlights.slice(0, 3), proposal });
  const open = (title: string, why: string, label: string, path: Extract<Proposal, { kind: 'abrir' }>['path']) => talk({ kind: 'abrir', title, why, label, path });
  const planned = diet.days.some(({ status }) => status !== 'empty');
  if (!snapshot.measurements.length) return open('Fazer a primeira avaliação', 'Sem ela, eu ainda não sei de onde você está partindo.', 'Fazer avaliação', '/avaliar');
  const care = careFirst(snapshot, now);
  if (care) return talk(care);
  const step = dietStep(snapshot, now);
  if (step) return talk(step);
  const [up, down] = ['up', 'down'].map((trend) => loads.filter((load) => load.trend === trend).length);
  if (down > up && down > 1) return open('Ver se o corpo pede descanso', 'As cargas caíram em vários exercícios. Conte o que houve antes de mudar o treino.', 'Contar o que houve', '/semana-leve');
  if (planned && diet.full + diet.open < 3) return open('Registrar três dias inteiros', 'Com três dias completos, eu consigo dizer como a dieta está indo.', 'Abrir Hoje', '/');
  // Com cuidado de saúde, cobrar números não ajuda: quem diz quanto comer é o profissional.
  if (diet.average && diet.full >= 3 && !needsCare(healthOf(snapshot.measurements))) {
    const { eaten, planned: goal, protein } = diet.average;
    if (protein && protein.days >= 3 && protein.planned > 0 && protein.eaten < protein.planned * 0.85) return open('Cuidar da proteína', `Você comeu cerca de ${Math.round(protein.eaten)} g por dia, e o plano pede ${Math.round(protein.planned)} g.`, 'Ver minha dieta', '/planejar');
    if (goal > 0 && eaten < goal * 0.85) return open('Chegar mais perto do plano', 'Você comeu bem abaixo do plano. Se a comida é demais, troque ou mude as porções.', 'Ver minha dieta', '/planejar');
  }
  if (week?.complete && week.planned && week.trainedDays < week.planned) return open('Rever seus dias de treino', `Você treinou ${week.trainedDays} de ${week.planned} dias. Talvez outros dias funcionem melhor.`, 'Ver minha semana', '/semana');
  if (measures && measures.age > 30) return open('Fazer uma nova avaliação', `A última tem ${measures.age} dias.`, 'Fazer avaliação', '/avaliar');
  if (!planned) return open('Ter uma dieta no app', 'Você ainda não tem dieta aqui, por isso não dá para dizer como ela foi.', 'Abrir Dieta', '/planejar');
  // Sem peso anotado não dá para saber se as calorias estão certas: dizer que está tudo bem seria inventar.
  const spend = realSpend(snapshot, now);
  if (spend.status === 'collecting' && spend.weights < SPEND_RULES.weights) return open('Anotar o seu peso', `Faltam ${SPEND_RULES.weights - spend.weights} pesos, em dias diferentes, para eu conferir se as calorias estão certas para você.`, 'Anotar peso', '/evolucao');
  return talk(staying(snapshot, now));
}

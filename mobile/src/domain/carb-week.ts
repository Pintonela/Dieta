/** Carboidratos da semana conforme o treino: mais nos dias pesados, menos no descanso, com o mesmo total planejado. */
import { balance, dietKey, LIMITS, type Adjustment } from './diet.ts';
import { composedFood, copyOf, formatRawQuantity, totalsOf, unitConfig, verifiedMeals, type MacroTotals, type RawFood, type RawMeal } from './engine.ts';
import { hasUnknownMacros } from './free-meal.ts';
import { dayIdOf, DAYS, formatDate, localDateKey, type DayId, type Measurement, type OrbeSnapshot } from './orbe-state.ts';
import { kcalFloor } from './safety.ts';
import { parseDays, planWeek } from './training-week.ts';
import { setsOf, type Training } from './workouts.ts';

export type Load = 'heavy' | 'light' | 'rest';
export type WeekLoads = Record<DayId, Load>;
/** Quanto os carboidratos sobem no dia pesado e descem no descanso, antes de fechar o total. */
const SWING = 0.25;
/** Abaixo desta parte do treino mais longo da semana, o dia conta como leve. */
const LIGHT_BELOW = 0.75;
/** Porções que a conta não passa, a não ser que a pessoa já coma mais do que isso. */
const MAX_GRAMS = 350;
const MAX_OATS = 80;
/** Nenhum alimento some nem dobra de um dia para o outro. */
const SCALE = [0.5, 1.7] as const;
/** Folga, em gramas de carboidrato. */
const CLOSE = 3;
const HALF_BREAD = 15;
const DAY_MS = 86_400_000;

function levelsOf(sets: Partial<Record<DayId, number | null>>): WeekLoads {
  const top = Math.max(0, ...Object.values(sets).map((value) => value ?? 0));
  return Object.fromEntries(DAYS.map(({ id }) => {
    const value = sets[id];
    // Treino sem séries informadas não é treino leve: conta como pesado.
    return [id, value === undefined ? 'rest' : value !== null && value < top * LIGHT_BELOW ? 'light' : 'heavy'];
  })) as WeekLoads;
}

/** Dias da semana em que a pessoa treinou em mais da metade das últimas semanas; null sem duas semanas de histórico ou sem dias fixos. */
function habitOf({ workouts, more }: Training, now: Date): WeekLoads | null {
  if (!workouts.length) return null;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const ageOf = (time: string) => {
    const date = new Date(time);
    return Math.round((today - Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) / DAY_MS);
  };
  const oldest = ageOf(workouts[workouts.length - 1].startTime);
  // Com mais páginas por ler, o dia mais antigo pode estar incompleto.
  const weeks = Math.min(4, Math.floor((more ? oldest : oldest + 1) / 7));
  if (weeks < 2) return null;
  const byDate = new Map<string, { day: DayId; sets: number | null }>();
  for (const workout of workouts) {
    const age = ageOf(workout.startTime);
    if (age < 0 || age >= weeks * 7) continue;
    const date = new Date(workout.startTime);
    const key = localDateKey(date);
    const sets = setsOf(workout);
    const known = byDate.get(key);
    byDate.set(key, { day: dayIdOf(date), sets: known && known.sets !== null && sets !== null ? known.sets + sets : known ? null : sets });
  }
  const usual: Partial<Record<DayId, number | null>> = {};
  for (const { id } of DAYS) {
    const dates = [...byDate.values()].filter(({ day }) => day === id);
    if (dates.length <= weeks / 2) continue;
    const known = dates.flatMap(({ sets }) => (sets === null ? [] : [sets]));
    usual[id] = known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
  }
  return Object.keys(usual).length ? levelsOf(usual) : null;
}

function plannedOf(assessment: Measurement | undefined): WeekLoads | null {
  if (!assessment) return null;
  const result = planWeek(assessment);
  if ('plan' in result) return levelsOf(Object.fromEntries(result.plan.days.flatMap(({ day, session }) => (session ? [[day, session.muscles.reduce((sum, { sets }) => sum + sets, 0)]] : []))));
  const chosen = parseDays(assessment.focus?.trainingDays);
  return chosen.length ? levelsOf(Object.fromEntries(chosen.map((day) => [day, null]))) : null;
}

/** Ponto de partida, que a pessoa pode mudar: o que ela tem feito vale mais que o que planejou. */
export function suggestLoads({ measurements }: OrbeSnapshot, training: Training | null, now = new Date()): { loads: WeekLoads; from: string } | null {
  const habit = training && habitOf(training, now);
  if (habit) return { loads: habit, from: 'Pelos seus treinos das últimas semanas.' };
  const planned = plannedOf(measurements[0]);
  return planned && { loads: planned, from: `Pela avaliação de ${formatDate(measurements[0].date)}. Seus treinos ainda não mostram dias fixos.` };
}

const names = (meals: RawMeal[]) => JSON.stringify(meals.map(({ id, items }) => [id, items.map(({ name }) => name)]));
const between = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, value));
const NOT_STAPLE = /banana|laranja|ma[cç][aã](?!rr)|\bpera|manga|uva|mam[aã]o|mel[aã]o|melancia|morango|goiaba|kiwi|abacaxi|fruta|suco|passa|t[aâ]mara|a[cç][uú]car|\bmel\b|geleia|doce|chocolate|refrigerante|whey|feij|lentilha|gr[aã]o/i;

/** Arroz, pão, aveia, batata, massa: a maior parte da energia vem de carboidrato. Fruta, feijão e açúcar ficam de fora. */
function isStaple(item: RawFood) {
  const [grams, kcal, carbs] = [Number(item.grams), Number(item.kcal), Number(item.c)];
  return grams > 0 && kcal > 0 && (carbs * 4) / kcal >= 0.6 && carbs / grams >= 0.12
    && !NOT_STAPLE.test(`${item.name ?? ''} ${item.key ?? ''}`) && composedFood(item, grams) !== null;
}

function resize(item: RawFood, scale: number): RawFood {
  const now = Number(item.grams);
  const grams = Math.min(now * scale, Math.max(now, /aveia/i.test(`${item.key} ${item.name}`) ? MAX_OATS : MAX_GRAMS));
  const unit = unitConfig(item);
  return composedFood(item, unit ? Math.max(1, Math.round(grams / unit.grams)) * unit.grams : Math.round(grams)) ?? item;
}

/** Muda só os alimentos de carboidrato até chegar a `target` gramas; null quando as porções não permitem. */
function reach(meals: RawMeal[], target: number): RawMeal[] | null {
  const staples = meals.map(({ items }) => items.map(isStaple));
  const search = (at: (scale: number) => RawMeal[]) => {
    const gapAt = (scale: number) => totalsOf(at(scale)).c - target;
    let [low, high] = SCALE as readonly number[];
    for (let step = 0; step < 16; step += 1) {
      const middle = (low + high) / 2;
      if (gapAt(middle) < 0) low = middle;
      else high = middle;
    }
    const scale = Math.abs(gapAt(low)) < Math.abs(gapAt(high)) ? low : high;
    return { meals: at(scale), gap: Math.abs(gapAt(scale)) };
  };
  // Diferença menor que a de uma colher de arroz não vale mudar o prato.
  if (Math.abs(totalsOf(meals).c - target) <= CLOSE) return copyOf(meals);
  const all = search((scale) => meals.map((meal, place) => ({ ...meal, items: meal.items.map((item, position) => (staples[place][position] ? resize(item, scale) : item)) })));
  if (all.gap <= CLOSE) return copyOf(all.meals);
  // Pão é contado por unidade: os alimentos em gramas fecham a diferença do arredondamento.
  const byWeight = meals.some(({ items }, place) => items.some((item, position) => staples[place][position] && !unitConfig(item)));
  if (!byWeight) return all.gap <= HALF_BREAD ? copyOf(all.meals) : null;
  const rest = search((scale) => meals.map((meal, place) => ({ ...meal, items: meal.items.map((item, position) => (!staples[place][position] ? item : unitConfig(item) ? all.meals[place].items[position] : resize(item, scale))) })));
  return rest.gap <= CLOSE ? copyOf(rest.meals) : null;
}

/** Dia com refeição livre fica fora da distribuição: os carboidratos dela são desconhecidos. */
export const canDistribute = (meals: Parameters<typeof hasUnknownMacros>[0]) => Boolean(meals?.some(({ items }) => items.length)) && !hasUnknownMacros(meals);

export type CarbDay = { day: DayId; load: Load } & Omit<Adjustment, 'targets'>;
export type CarbWeek = { days: CarbDay[]; before: number; after: number; swing: number };

/**
 * Calcula a semana sem gravar nada. O alvo de cada dia parte da média de carboidratos da semana,
 * então repetir a conta dá o mesmo resultado. Se as porções não permitem, a diferença entre os dias diminui.
 */
export function planCarbWeek(snapshot: OrbeSnapshot, loads: WeekLoads): CarbWeek {
  const plan = snapshot.plan;
  const planned = DAYS.filter(({ id }) => canDistribute(plan?.meals[id]));
  if (!plan || planned.length < 2) throw new Error('É preciso ter dieta, sem refeição livre, em pelo menos dois dias para distribuir os carboidratos.');
  if (new Set(planned.map(({ id }) => loads[id])).size < 2) throw new Error('Todos os dias com dieta estão iguais. Marque ao menos um dia diferente.');
  const current = planned.map(({ id, name }) => {
    const meals = verifiedMeals(plan.meals[id]!);
    if (!meals.some(({ items }) => items.some(isStaple))) throw new Error(`${name} não tem arroz, pão, aveia, batata ou parecido para mudar.`);
    return { id, meals, total: totalsOf(meals) as MacroTotals };
  });
  const mean = current.reduce((sum, { total }) => sum + total.c, 0) / current.length;
  const [latest] = snapshot.measurements;
  const energyMean = current.reduce((sum, { total }) => sum + total.kcal, 0) / current.length;
  if (latest?.tmb && energyMean < latest.tmb) {
    throw new Error(`Sua dieta tem em média ${Math.round(energyMean)} kcal por dia, abaixo do metabolismo basal de ${Math.round(latest.tmb)} kcal da avaliação de ${formatDate(latest.date)}. Tirar comida do descanso não é seguro: reveja as calorias antes.`);
  }

  for (let percent = SWING * 100; percent >= 10; percent -= 5) {
    const swing = percent / 100;
    const factors = current.map(({ id }) => 1 + { heavy: swing, light: 0, rest: -swing }[loads[id]]);
    const average = factors.reduce((sum, factor) => sum + factor, 0) / factors.length;
    const days = current.map(({ id, meals: old, total }, index): CarbDay | null => {
      const meals = reach(old, (mean * factors[index]) / average);
      if (!meals) return null;
      const after = totalsOf(meals) as MacroTotals;
      // O descanso não desce abaixo do metabolismo basal por causa desta distribuição.
      if (after.kcal < total.kcal && after.kcal < kcalFloor(latest?.tmb)) return null;
      const weight = latest?.weight ?? 0;
      const energy = after.p * 4 + after.c * 4 + after.g * 9;
      // Sem peso na avaliação, não se inventa meta por quilo.
      const { restrictions } = plan.settings[id] ?? {};
      const settings = !weight ? null : balance({ ...(restrictions ? { restrictions } : {}), kcal: Math.round(energy), proteinPerKg: between(after.p / weight, LIMITS.protein), fatPercent: between(((after.g * 9) / energy) * 100, LIMITS.fat), carbsPercent: 0, assessmentWeight: weight, assessmentDate: latest.date });
      const saved = plan.bases[id];
      // Se os alimentos mudaram depois do último ajuste, a base antiga traria de volta os que saíram.
      const base = saved && names(saved) === names(old) ? copyOf(saved) : old;
      const foods = meals.flatMap((meal, place) => meal.items.flatMap((item, position) => {
        const before = old[place].items[position];
        return Number(before.grams) === Number(item.grams) ? [] : [{ name: item.name ?? 'Alimento sem nome', meal: meal.title ?? 'Refeição', from: formatRawQuantity(before), to: formatRawQuantity(item) }];
      }));
      return { day: id, load: loads[id], change: { kind: 'diet', day: id, before: dietKey(plan.meals[id]!), meals, base, settings, priorities: plan.priorities[id] ?? [] }, before: total, after, foods };
    });
    if (!days.every((entry) => entry !== null)) continue;
    const sum = (read: (entry: CarbDay) => number) => days.reduce((total, entry) => total + read(entry), 0);
    return { days, before: sum(({ before }) => before.kcal), after: sum(({ after }) => after.kcal), swing };
  }
  throw new Error('Não dá para distribuir com segurança: algum dia ficaria com porções fora do limite ou abaixo do seu metabolismo basal. Tente marcar menos dias de descanso.');
}

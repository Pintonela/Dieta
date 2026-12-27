/** Resumo dos últimos sete dias: dieta registrada, cargas e medidas. Ausente nunca vira zero. */
import { healthOf, needsCare } from './safety.ts';
import { ASSISTED } from './live-workout.ts';
import { extraItem, extrasOn, isPartial } from './diary.ts';
import { hasUnknownFood, hasUnknownMacros } from './free-meal.ts';
import { dayIdOf, DAYS, localDateKey, sumMacros, type DayId, type Macros, type OrbeSnapshot } from './orbe-state.ts';
import { changeOf, type Metric } from './progress.ts';
import { exerciseKey } from './training.ts';
import { parseDays } from './training-week.ts';
import { lastSevenDays, topSet, type SetDetail, type Training } from './workouts.ts';

export type DietDay = {
  key: string; day: DayId; short: string; name: string; today: boolean;
  /** `full`: tudo foi marcado ou concluído. `part`: falta registrar. `none`: nada registrado. `empty`: sem dieta. */
  status: 'full' | 'part' | 'none' | 'empty';
  planned: Macros; eaten: Macros;
  /** Algo fora do plano sem os macros informados. */
  partial: boolean;
  /** Tem refeição livre, de calorias desconhecidas: não há porcentagem para mostrar. */
  open: boolean;
};
export type LoadChange = { id: string; title: string; now: SetDetail; before: SetDetail; since: string; trend: 'up' | 'same' | 'down' };
const METRICS: Metric[] = ['weight', 'bodyFat', 'waist'];
const DAY_MS = 86_400_000;

function dietOf(snapshot: OrbeSnapshot, now: Date) {
  const days = Array.from({ length: 7 }, (_, index): DietDay => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + index);
    const [key, day] = [localDateKey(date), dayIdOf(date)];
    const items = (snapshot.mealsByDay[day] ?? []).flatMap((meal) => meal.items.map((item, position) => ({ item, id: `${day}:${meal.id}:${position}` })));
    const eaten = items.filter(({ id }) => snapshot.consumedOn[id] === key);
    const logged = items.filter(({ id }) => snapshot.loggedOn?.[id] === key || snapshot.consumedOn[id] === key).length;
    const extras = extrasOn(snapshot, key);
    const { short, name } = DAYS.find(({ id }) => id === day)!;
    return {
      key, day, short, name, today: index === 6,
      status: !items.length ? 'empty' : logged === items.length ? 'full' : logged ? 'part' : 'none',
      open: hasUnknownFood(snapshot.mealsByDay[day]) || extras.some(({ kcal }) => kcal === null), partial: extras.some(isPartial),
      planned: sumMacros(items.map(({ item }) => item)), eaten: sumMacros([...eaten.map(({ item }) => item), ...extras.map(extraItem)]),
    };
  });
  const complete = days.filter(({ status }) => status === 'full');
  // Sem as calorias de algum alimento, o dia fica fora da média.
  const full = complete.filter(({ open }) => !open);
  // A proteína só conta nos dias em que todos os alimentos têm macros: o que falta não vira zero.
  const exact = full.filter(({ day, partial }) => !partial && !hasUnknownMacros(snapshot.mealsByDay[day]));
  const mean = (list: Macros[]): Macros => {
    const total = sumMacros(list);
    return { kcal: total.kcal / list.length, protein: total.protein / list.length, carbs: total.carbs / list.length, fat: total.fat / list.length };
  };
  return { days, full: full.length, open: complete.length - full.length, average: full.length ? { eaten: mean(full.map(({ eaten }) => eaten)).kcal, planned: mean(full.map(({ planned }) => planned)).kcal, protein: exact.length ? { eaten: mean(exact.map(({ eaten }) => eaten)).protein, planned: mean(exact.map(({ planned }) => planned)).protein, days: exact.length } : null } : null };
}

const compare = (now: SetDetail, before: SetDetail) => now.weightKg! - before.weightKg! || (now.reps ?? 0) - (before.reps ?? 0);
const best = (sets: (SetDetail | null)[]) => sets.reduce((top, set) => (set && (!top || compare(set, top) > 0) ? set : top), null);

/** Maior carga da semana contra a da última vez antes dela. Exercício assistido fica fora: nele, mais carga é mais ajuda. */
function loadsOf({ workouts }: Training, start: string): LoadChange[] {
  const dayOf = (time: string) => localDateKey(new Date(time));
  const tops = new Map<string, { title: string; now: SetDetail | null; before: { set: SetDetail; since: string } | null }>();
  // Do mais novo para o mais antigo.
  for (const workout of workouts) {
    const date = dayOf(workout.startTime);
    for (const exercise of workout.exercises) {
      const set = topSet(exercise);
      if (!set || ASSISTED.test(exercise.title)) continue;
      const id = exerciseKey(exercise);
      const known = tops.get(id) ?? { title: exercise.title, now: null, before: null };
      if (date >= start) known.now = best([known.now, set]);
      else if (!known.before) known.before = { set, since: date };
      else if (known.before.since === date) known.before.set = best([known.before.set, set])!;
      tops.set(id, known);
    }
  }
  return [...tops].flatMap(([id, { title, now, before }]): LoadChange[] => {
    if (!now || !before) return [];
    const difference = compare(now, before.set);
    return [{ id, title, now, before: before.set, since: before.since, trend: difference > 0 ? 'up' : difference < 0 ? 'down' : 'same' }];
  });
}

function gather(snapshot: OrbeSnapshot, training: Training | null, now: Date) {
  const diet = dietOf(snapshot, now);
  const start = diet.days[0].key;
  const recent = training ? lastSevenDays(training, now) : null;
  const loads = training ? loadsOf(training, start) : [];
  const [latest] = snapshot.measurements;
  const chosen = parseDays(latest?.focus?.trainingDays).length;
  const age = latest ? Math.max(0, Math.round((Date.parse(`${localDateKey(now)}T12:00:00Z`) - Date.parse(`${latest.date.slice(0, 10)}T12:00:00Z`)) / DAY_MS)) : null;
  const measures = latest ? { date: latest.date, age: age!, inWeek: latest.date.slice(0, 10) >= start, items: METRICS.map((metric) => ({ metric, value: latest[metric], change: changeOf(snapshot.measurements, metric) })) } : null;
  return { start, end: diet.days[6].key, diet, training: recent && { ...recent, planned: chosen || null }, loads, measures };
}
export type WeekSummary = ReturnType<typeof gather> & { highlights: string[] };

export function summarizeWeek(snapshot: OrbeSnapshot, training: Training | null, now = new Date()): WeekSummary {
  const summary = gather(snapshot, training, now);
  return { ...summary, highlights: highlightsOf(summary, needsCare(healthOf(snapshot.measurements))) };
}

/** Frases por regra, da mais importante para a menos. Só falam do que foi registrado. */
function highlightsOf({ diet, training, loads, measures }: ReturnType<typeof gather>, care: boolean) {
  const notes: string[] = [];
  const { open } = diet;
  if (open) notes.push(`${open} ${open === 1 ? 'dia registrado tem' : 'dias registrados têm'} comida sem as calorias e ${open === 1 ? 'fica' : 'ficam'} fora da média.`);
  if (diet.full < 3 && diet.full + open < 3) notes.push(`${diet.full + open ? `Só ${diet.full + open} ${diet.full + open === 1 ? 'dia foi registrado' : 'dias foram registrados'} por inteiro` : 'Nenhum dia foi registrado por inteiro'}. Com três ou mais, dá para avaliar a dieta. Use “Concluir o dia” em Hoje.`);
  else if (diet.full >= 3) {
    const { eaten, planned, protein } = diet.average!;
    const kcal = eaten / planned;
    // Com cuidado de saúde, o app não cobra números: quem diz quanto comer é o profissional.
    if (care) notes.push(`${diet.full} dias registrados por inteiro. Leve este resumo ao seu médico ou nutricionista.`);
    else if (kcal > 1.1) notes.push('Nos dias registrados, você comeu acima do plano.');
    else if (kcal < 0.85) notes.push('Nos dias registrados, você comeu bem abaixo do plano. Se foi sem querer, vale ajustar as porções.');
    if (!care && protein && protein.days >= 3 && protein.eaten < protein.planned * 0.85) notes.push('A proteína ficou abaixo do planejado. É o primeiro ponto a corrigir para manter músculo.');
  }
  if (training?.complete && training.planned && training.trainedDays < training.planned) notes.push(`Você treinou ${training.trainedDays} de ${training.planned} dias que marcou na avaliação.`);
  const [up, down] = ['up', 'down'].map((trend) => loads.filter((load) => load.trend === trend).length);
  if (down > up && down > 1) notes.push('As cargas caíram em mais exercícios do que subiram. Confira sono, descanso e alimentação.');
  else if (up) notes.push(`Você melhorou em ${up} ${up === 1 ? 'exercício' : 'exercícios'}.`);
  if (measures && measures.age > 30) notes.push(`Sua última avaliação tem ${measures.age} dias. Uma nova mostra se o plano está funcionando.`);
  return notes.length ? notes : ['Nos dias registrados, a dieta ficou dentro do plano.'];
}

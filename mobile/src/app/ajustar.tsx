import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Choice, MultiChoice, NumberFields } from '@/components/form';
import { Alert, Button, Card, formatNumber, LinkButton, MacroRow, More, Muted, Row, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { balance, goalSource, initialSettings, planAdjustment, readGoal, type Adjustment } from '@/domain/diet';
import { macroTargets, totalsOf, verifiedMeals } from '@/domain/engine';
import { energyFactor } from '@/domain/goals';
import { DAYS, formatDate, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';
import { healthOf, MIN_KCAL } from '@/domain/safety';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));
const nameOf = (day: DayId) => DAYS.find((entry) => entry.id === day)?.name;
const macrosOf = ({ kcal, p, c, g }: { kcal: number; p: number; c: number; g: number }) => ({ kcal, protein: p, carbs: c, fat: g });
const typed = (value: number, digits = 0) => String(Number(value.toFixed(digits))).replace('.', ',');
/** Aviso antes de aplicar, e não só depois: comer menos que o metabolismo basal pede acompanhamento. */
const lowGoalWarning = (kcal: number, tmb: number | null) => (tmb && kcal < tmb
  ? `${formatNumber(kcal)} kcal ficam abaixo do seu metabolismo basal estimado de ${formatNumber(tmb)} kcal. Aumente as calorias ou converse com um nutricionista ou médico antes de seguir.` : null);
const AIMS = [{ value: 'emagrecimento', label: 'Perder peso' }, { value: 'manutenção', label: 'Manter o peso' }, { value: 'ganho de massa muscular', label: 'Ganhar músculos' }];
const FIELDS = [
  { id: 'protein', label: 'Proteína', unit: 'g por kg', min: 0.8, max: 2.3 },
  { id: 'fat', label: 'Gorduras', unit: '% das kcal', min: 15, max: 30 },
];

export default function AdjustScreen() {
  const { day } = useLocalSearchParams<{ day: DayId }>();
  const { loading, snapshot } = useOrbe();
  if (!loading && snapshot?.source === 'cloud' && snapshot.plan?.meals[day]?.length) return <AdjustForm snapshot={snapshot} day={day} />;
  return (
    <Screen title="Ajustar dieta" subtitle={nameOf(day)} onBack={close}>
      <WithSnapshot>
        {() => <StateCard text="Atualize os dados da nuvem em Mais para ajustar a dieta deste dia." action="Voltar" onPress={close} />}
      </WithSnapshot>
    </Screen>
  );
}

function AdjustForm({ snapshot, day }: { snapshot: OrbeSnapshot; day: DayId }) {
  const styles = useStyles();
  const { applyDiet } = useOrbe();
  const source = goalSource(snapshot);
  const [form, setForm] = useState<Record<string, string>>(() => {
    const current = totalsOf(verifiedMeals(snapshot.plan!.meals[day]!));
    const saved = initialSettings(snapshot.plan!.settings[day], current, source?.weight ?? 0, source?.date ?? null);
    return { kcal: typed(saved.kcal), protein: typed(saved.proteinPerKg, 1), fat: typed(saved.fatPercent, 1) };
  });
  const [priorities, setPriorities] = useState(() => snapshot.plan!.priorities[day] ?? []);
  const [choosing, setChoosing] = useState(false);
  const [preview, setPreview] = useState<Adjustment | null>(null);
  const [error, setError] = useState<string | null>(null);

  const change = (id: string, value: string) => {
    setForm((current) => ({ ...current, [id]: value }));
    setError(null);
  };
  const read = () => readGoal({ kcal: form.kcal, protein: form.protein, fat: form.fat }, source?.weight ?? null, source?.date ?? null, { tmb: source?.tmb, get: source?.get, thin: source?.thin, health: healthOf(snapshot.measurements) });
  let goal = null;
  let problem = null;
  try {
    goal = read();
  } catch (cause) {
    problem = cause instanceof Error ? cause.message : null;
  }
  const attempt = (action: () => void) => {
    try {
      action();
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível ajustar.');
    }
  };
  const kcalFor = (aim: string) => String(Math.round(source!.get! * energyFactor([aim])!));
  const foods = (snapshot.mealsByDay[day] ?? []).flatMap((meal) => meal.items.map((item, index) => ({ value: `${meal.id}:${index}`, label: `${item.name} (${meal.title.toLowerCase()})` })));

  const calories = <NumberFields fields={[{ id: 'kcal', label: 'Calorias por dia', unit: 'kcal', min: MIN_KCAL, max: 10000 }]} form={form} onChange={change} />;

  if (preview) {
    return (
      <Screen key="previa" title="Como fica" subtitle={nameOf(day)} onBack={close}
        footer={
          <>
            <Alert>{error}</Alert>
            <Muted>Depois de aplicar, você pode voltar à dieta anterior na aba Dieta.</Muted>
            <Button label="Aplicar neste dia" onPress={() => attempt(() => { applyDiet(preview.change); close(); })} />
            <LinkButton label="Mudar a meta" onPress={() => { setPreview(null); setError(null); }} />
          </>
        }>
        <Preview preview={preview} tmb={source?.tmb ?? null} />
      </Screen>
    );
  }
  return (
    <Screen key="meta" title="Ajustar dieta" subtitle={nameOf(day)} onBack={close}
      footer={
        <>
          <Alert>{error}</Alert>
          <Muted>Nada muda até você aplicar.</Muted>
          <Button label="Ver como fica" onPress={() => attempt(() => setPreview(planAdjustment(snapshot, day, read(), priorities)))} />
        </>
      }>
      <Card title="O que você quer?">
        {source?.get ? <Choice required label="Toque em uma opção" options={AIMS} value={AIMS.find(({ value }) => kcalFor(value) === form.kcal)?.value ?? ''} onChange={(aim) => change('kcal', kcalFor(aim))} /> : calories}
        {goal ? <Text style={styles.big}>{formatNumber(goal.kcal)} <Text style={styles.unit}>kcal por dia</Text></Text> : <Alert>{problem}</Alert>}
        {source ? (
          <Muted>
            Avaliação de {formatDate(source.date)}: {source.weight ? `${formatNumber(source.weight, 1)} kg` : 'sem peso'} · {source.get ? `você gasta cerca de ${formatNumber(source.get)} kcal por dia` : 'sem gasto diário calculado'}.
          </Muted>
        ) : <Muted>Você ainda não tem avaliação. Registre uma com peso para calcular a proteína.</Muted>}
        {source?.weight ? null : <Button variant="quiet" label="Nova avaliação" onPress={() => router.push('/avaliar')} />}
      </Card>
      <More label="Mais opções">
        <Card title="Calorias e nutrientes" help={goal ? `Proteína: ${form.protein} g para cada kg do seu peso. Gorduras: ${typed(goal.fatPercent, 1)}% das calorias. Os carboidratos completam o resto (${typed(balance(goal).carbsPercent, 1)}%).` : undefined}>
          {source?.get ? calories : null}
          <NumberFields fields={FIELDS} form={form} onChange={change} />
          {goal ? <MacroRow macros={macrosOf(macroTargets(goal))} /> : null}
        </Card>
        <Card title="Alimentos que podem variar mais">
          {choosing
            ? <MultiChoice label="O ajuste mexe primeiro nestes" options={foods} values={priorities} onChange={setPriorities} />
            : <Button variant="quiet" label={priorities.length ? `${priorities.length} ${priorities.length === 1 ? 'escolhido' : 'escolhidos'} · mudar` : 'Escolher (opcional)'} onPress={() => setChoosing(true)} />}
        </Card>
      </More>
    </Screen>
  );
}

function Preview({ preview: { after, before, targets, foods, change }, tmb }: { preview: Adjustment; tmb: number | null }) {
  const styles = useStyles();
  const gap = after.kcal - targets.kcal;
  return (
    <>
    <Card>
      <View>
        <Text style={styles.big}>{formatNumber(after.kcal)} <Text style={styles.unit}>kcal</Text></Text>
        <Muted>Agora a dieta deste dia tem {formatNumber(before.kcal)} kcal. A meta é {formatNumber(targets.kcal)}.</Muted>
      </View>
      <Alert>{lowGoalWarning(after.kcal, tmb)}</Alert>
      <MacroRow macros={macrosOf(after)} />
      {Math.abs(gap) > targets.kcal * 0.05 ? (
        <Muted>
          Fica {formatNumber(Math.abs(gap))} kcal {gap < 0 ? 'abaixo' : 'acima'} da meta: o ajuste respeita limites de porção de cada alimento. Para chegar mais perto, {gap < 0 ? 'inclua ou troque alimentos' : 'reduza ou troque alimentos'} e ajuste de novo.
        </Muted>
      ) : null}
      {foods.length ? null : <Muted>Nenhuma quantidade precisa mudar.</Muted>}
    </Card>
    {change.meals.map((meal) => (
      <Card key={meal.id}>
        <View style={styles.row}>
          <Text accessibilityRole="header" style={[styles.mealTitle, styles.rowLabel]}>{meal.title}</Text>
          <Text style={styles.mealKcal}>{formatNumber(totalsOf([meal]).kcal)} <Text style={styles.unit}>kcal</Text></Text>
        </View>
        {meal.items.filter((item) => Number(item.grams) > 0).map((item, index) => {
          const food = foods.find((entry) => entry.meal === meal.title && entry.name === item.name);
          return <Row key={index} label={item.name ?? ''} detail={food ? `antes ${food.from}` : 'não muda'} value={food?.to ?? item.qty ?? ''} />;
        })}
      </Card>
    ))}
    </>
  );
}

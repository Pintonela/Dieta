import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Choice, MultiChoice, NumberFields } from '@/components/form';
import { Alert, Button, Card, formatNumber, MacroRow, Muted, Row, Screen, styles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { balance, goalSource, initialSettings, planAdjustment, readGoal, type Adjustment } from '@/domain/diet';
import { macroTargets, totalsOf, verifiedMeals } from '@/domain/engine';
import { energyFactor } from '@/domain/goals';
import { DAYS, formatDate, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));
const macrosOf = ({ kcal, p, c, g }: { kcal: number; p: number; c: number; g: number }) => ({ kcal, protein: p, carbs: c, fat: g });
const typed = (value: number, digits = 0) => String(Number(value.toFixed(digits))).replace('.', ',');
const AIMS = [{ value: 'emagrecimento', label: 'Perder peso' }, { value: 'manutenção', label: 'Manter o peso' }, { value: 'ganho de massa muscular', label: 'Ganhar músculos' }];
const FIELDS = [
  { id: 'protein', label: 'Proteína', unit: 'g por kg', min: 0.8, max: 2.2 },
  { id: 'fat', label: 'Gorduras', unit: '% das kcal', min: 15, max: 30 },
];

export default function AdjustScreen() {
  const { day } = useLocalSearchParams<{ day: DayId }>();
  const name = DAYS.find((entry) => entry.id === day)?.name;
  return (
    <Screen title="Ajustar dieta" subtitle={name} onBack={close}>
      <WithSnapshot>
        {(snapshot) => snapshot.source === 'cloud' && snapshot.plan?.meals[day]?.length
          ? <AdjustForm snapshot={snapshot} day={day} />
          : <Card><Muted>Atualize os dados da nuvem em Mais para ajustar a dieta deste dia.</Muted><Button variant="quiet" label="Voltar" onPress={close} /></Card>}
      </WithSnapshot>
    </Screen>
  );
}

function AdjustForm({ snapshot, day }: { snapshot: OrbeSnapshot; day: DayId }) {
  const { applyDiet } = useOrbe();
  const source = goalSource(snapshot.measurements);
  const [form, setForm] = useState<Record<string, string>>(() => {
    const current = totalsOf(verifiedMeals(snapshot.plan!.meals[day]!));
    const saved = initialSettings(snapshot.plan!.settings[day], current, source?.weight ?? 0, source?.date ?? null);
    return { kcal: typed(saved.kcal), protein: typed(saved.proteinPerKg, 1), fat: typed(saved.fatPercent, 1) };
  });
  const [priorities, setPriorities] = useState(() => snapshot.plan!.priorities[day] ?? []);
  const [more, setMore] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [preview, setPreview] = useState<Adjustment | null>(null);
  const [error, setError] = useState<string | null>(null);

  const change = (id: string, value: string) => {
    setForm((current) => ({ ...current, [id]: value }));
    setPreview(null);
    setError(null);
  };
  const read = () => readGoal({ kcal: form.kcal, protein: form.protein, fat: form.fat }, source?.weight ?? null, source?.date ?? null);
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

  return (
    <>
      <Card title="Sua meta">
        {source ? (
          <Muted>
            Avaliação de {formatDate(source.date)}: {source.weight ? `${formatNumber(source.weight, 1)} kg` : 'sem peso'} · {source.get ? `gasto diário de ${formatNumber(source.get)} kcal` : 'sem gasto diário calculado'}.
          </Muted>
        ) : <Muted>Você ainda não tem avaliação. Registre uma com peso para calcular a proteína.</Muted>}
        {source?.weight ? null : <Button label="Nova avaliação" onPress={() => router.push('/avaliar')} />}
        {source?.get ? <Choice required label="O que você quer?" options={AIMS} value={AIMS.find(({ value }) => kcalFor(value) === form.kcal)?.value ?? ''} onChange={(aim) => change('kcal', kcalFor(aim))} /> : null}
        <NumberFields fields={[{ id: 'kcal', label: 'Calorias por dia', unit: 'kcal', min: 1, max: 10000 }]} form={form} onChange={change} />
        {more ? <NumberFields fields={FIELDS} form={form} onChange={change} /> : null}
        {goal ? (
          <>
            <MacroRow macros={macrosOf(macroTargets(goal))} />
            <Muted>
              Proteína: {form.protein} g para cada kg do seu peso. Gorduras: {typed(goal.fatPercent, 1)}% das calorias. Os carboidratos completam o resto ({typed(balance(goal).carbsPercent, 1)}%).
            </Muted>
          </>
        ) : <Muted>{problem}</Muted>}
        <Button variant="quiet" label={more ? 'Menos opções' : 'Mais opções'} onPress={() => setMore(!more)} />
      </Card>
      {more ? <Card title="Alimentos que podem variar mais">
        {choosing
          ? <MultiChoice label="O ajuste mexe primeiro nestes" options={foods} values={priorities} onChange={(values) => { setPriorities(values); setPreview(null); }} />
          : <Button variant="quiet" label={priorities.length ? `${priorities.length} ${priorities.length === 1 ? 'escolhido' : 'escolhidos'} · mudar` : 'Escolher (opcional)'} onPress={() => setChoosing(true)} />}
      </Card> : null}
      {preview ? <Preview preview={preview} /> : null}
      <Card>
        <Alert>{error}</Alert>
        {preview
          ? <Button label="Aplicar neste dia" onPress={() => attempt(() => { applyDiet(preview.change); close(); })} />
          : <Button label="Ver como a dieta fica" onPress={() => attempt(() => setPreview(planAdjustment(snapshot, day, read(), priorities)))} />}
        <Button variant="quiet" label="Cancelar" onPress={close} />
        <Muted>{preview ? 'Depois de aplicar, você pode voltar à dieta anterior em Planejar.' : 'Nada muda até você aplicar.'}</Muted>
      </Card>
    </>
  );
}

function Preview({ preview: { after, before, targets, foods, change } }: { preview: Adjustment }) {
  const gap = after.kcal - targets.kcal;
  return (
    <>
    <Card title="Como fica">
      <View>
        <Text style={styles.big}>{formatNumber(after.kcal)} <Text style={styles.unit}>kcal</Text></Text>
        <Muted>Hoje a dieta tem {formatNumber(before.kcal)} kcal. A meta é {formatNumber(targets.kcal)}.</Muted>
      </View>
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

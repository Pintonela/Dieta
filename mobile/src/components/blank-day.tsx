/** Dia em branco: a pessoa soma cada refeição conforme come. A dieta da semana não muda. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Choice } from '@/components/form';
import { Alert, Button, Card, ConfirmButton, formatNumber, LinkButton, Muted, Row, useStyles } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { inMeal, mealFoods, planExtra, previousMeal, type DiaryFood } from '@/domain/diary';
import { hasUnknownFood } from '@/domain/free-meal';
import { DAYS, dayIdOf, sumMacros, type DayId, type FoodItem, type Meal, type OrbeSnapshot } from '@/domain/orbe-state';

const kcalOf = (kcal: number | null) => (kcal === null ? '— kcal' : `${formatNumber(kcal)} kcal`);

/** Nome do quadro do que foi somado sem dizer a refeição. */
export const LOOSE = 'Outros';

/** `only`: refeições encolhidas; mostra só a que foi aberta, ou nenhuma com `null`. */
export function BlankDay({ snapshot, now, day, date, live, only }: { now: Date; only?: string | null; snapshot: OrbeSnapshot; day: DayId; date: string; /** Falso depois da meia-noite: o toque era para ontem. */ live: () => boolean }) {
  const styles = useStyles();
  const { addExtra, answerNote, deleteExtra, finishDay } = useOrbe();
  const [copying, setCopying] = useState<string | null>(null);
  const [copied, setCopied] = useState<{ title: string; ids: string[]; date: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const meals = snapshot.mealsByDay[day] ?? [];
  const titles = [...new Set(meals.map(({ title }) => title))];
  const loose = mealFoods(snapshot, date, null);
  const any = loose.length > 0 || titles.some((title) => mealFoods(snapshot, date, title).length);
  const open = meals.map((meal) => ({ mealId: meal.id, indexes: meal.items.flatMap((_, index) => (snapshot.loggedOn?.[`${day}:${meal.id}:${index}`] === date ? [] : [index])) })).filter(({ indexes }) => indexes.length);
  const attempt = (action: () => void) => {
    if (!live()) return;
    try {
      action();
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível guardar.');
    }
  };
  const shown = (title: string) => only === undefined || only === title;
  const copy = (items: FoodItem[], title: string) => attempt(() => {
    const foods = items.map((item) => inMeal(planExtra(item), title));
    foods.forEach((food) => addExtra(date, food));
    setCopied({ title, ids: foods.map(({ id }) => id), date });
    setCopying(null);
  });
  return (
    <>
      {only ? <Alert>{error}</Alert> : <Card title="Seu dia em branco"><Muted>Some cada refeição quando comer. A sua dieta da semana continua guardada.</Muted><Alert>{error}</Alert></Card>}
      {titles.filter(shown).map((title) => (
        <MealSlot key={title} title={title} foods={mealFoods(snapshot, date, title)}>
          {mealFoods(snapshot, date, title).length ? null : <CopyYesterday snapshot={snapshot} now={now} title={title} onCopy={(items) => copy(items, title)} />}
          {copied?.title === title && copied.date === date ? <LinkButton label="Desfazer a cópia" spoken={`Desfazer a cópia: ${title}`} onPress={() => attempt(() => { copied.ids.forEach((id) => deleteExtra(date, id)); setCopied(null); })} /> : null}
          <Button variant="quiet" label="Somar o que comi" spoken={`Somar o que comi: ${title}`} onPress={() => router.push({ pathname: '/comi', params: { refeicao: title } })} />
          {copying === title ? <CopyMeal snapshot={snapshot} today={day} title={title} onCopy={(meal) => copy(meal.items, title)} onClose={() => setCopying(null)} />
            : <LinkButton label="Copiar uma refeição da dieta" spoken={`Copiar uma refeição da dieta para ${title}`} onPress={() => setCopying(title)} />}
        </MealSlot>
      ))}
      {shown(LOOSE) ? <MealSlot title={LOOSE} foods={loose}><Button variant="quiet" label="Somar outra coisa" onPress={() => router.push('/comi')} /></MealSlot> : null}
      {!any ? null : open.length ? (
        <ConfirmButton calm label="Terminei de comer hoje" explanation="O dia fica registrado por inteiro e entra na sua média da semana. Você ainda pode somar depois." confirm="Concluir o dia" onConfirm={() => attempt(() => finishDay(day, open))} />
      ) : <Card><Text accessibilityLiveRegion="polite" style={styles.cardTitle}>✓ Dia concluído</Text><Muted>Comeu mais alguma coisa? É só somar.</Muted></Card>}
      <LinkButton label="Mostrar a dieta de hoje de novo" onPress={() => attempt(() => answerNote(date, 'mode', null))} />
    </>
  );
}

function MealSlot({ title, foods, children }: { title: string; foods: DiaryFood[]; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <Card>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={[styles.cardTitle, styles.rowLabel]}>{title}</Text>
        {foods.length ? <Text style={styles.mealKcal}>{foods.every(({ kcal }) => kcal === null) ? '—' : formatNumber(foods.reduce((sum, { kcal }) => sum + (kcal ?? 0), 0))} <Text style={styles.unit}>kcal</Text></Text> : null}
      </View>
      {foods.map((food) => <Row key={food.id} label={food.name} detail={food.qty || undefined} value={kcalOf(food.kcal)} />)}
      {children}
    </Card>
  );
}

/** No alto da refeição ainda vazia: mostra o que vai entrar e só soma com o sim. */
function CopyYesterday({ snapshot, now, title, onCopy }: { snapshot: OrbeSnapshot; now: Date; title: string; onCopy: (items: FoodItem[]) => void }) {
  const before = previousMeal(snapshot, title, now);
  if (!before) return null;
  const when = before.ago === 1 ? 'ontem' : before.ago === 7 ? 'uma semana atrás' : DAYS.find(({ id }) => id === dayIdOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - before.ago, 12)))!.name.toLowerCase();
  const list = before.items.map(({ name, quantity }) => (quantity ? `${name} (${quantity})` : name)).join(', ');
  return <ConfirmButton calm label={`Copiar ${title.toLowerCase()} de ${when}`} explanation={before.eaten ? `${when.charAt(0).toUpperCase()}${when.slice(1)} você comeu: ${list}.` : `Ontem você não marcou esta refeição. A dieta de ontem pedia: ${list}.`} confirm="Sim, copiar" onConfirm={() => onCopy(before.items)} />;
}

/** Refeição de qualquer dia da semana, começando pela de hoje. */
function CopyMeal({ snapshot, today, title, onCopy, onClose }: { snapshot: OrbeSnapshot; today: DayId; title: string; onCopy: (meal: Meal) => void; onClose: () => void }) {
  const [day, setDay] = useState<string>(today);
  const [picked, setPicked] = useState<Meal | null>(null);
  const days = DAYS.filter(({ id }) => snapshot.mealsByDay[id]?.some(({ items }) => items.length));
  const meals = [...(snapshot.mealsByDay[day as DayId] ?? [])].filter(({ items }) => items.length).sort((a, b) => Number(b.title === title) - Number(a.title === title));
  return (
    <>
      <Choice required label="De qual dia?" options={days.map(({ id, short }) => ({ value: id, label: id === today ? 'Hoje' : short }))} value={day} onChange={(value) => { setDay(value); setPicked(null); }} />
      {meals.map((meal) => (
        <Row key={meal.id} strong={picked === meal} label={`${picked === meal ? '✓ ' : ''}${meal.title}`} detail={meal.items.map(({ name }) => name).join(', ')} value={hasUnknownFood([meal]) ? '— kcal' : `+ ${formatNumber(sumMacros(meal.items).kcal)} kcal`} hint="Escolhe esta refeição" onPress={() => setPicked(meal)} />
      ))}
      {picked ? <Button label={`Sim, copiar ${picked.title.toLowerCase()}`} onPress={() => onCopy(picked)} /> : null}
      <LinkButton label="Fechar" onPress={onClose} />
    </>
  );
}

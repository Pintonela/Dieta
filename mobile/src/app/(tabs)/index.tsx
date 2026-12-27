import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { AchievementNews } from '@/components/achievement-news';
import { BlankDay, LOOSE } from '@/components/blank-day';
import { FirstSteps } from '@/components/first-steps';
import { Gauge } from '@/components/health-charts';
import { MealList, useShortMeals, type MealLine } from '@/components/meal-list';
import { Orbit } from '@/components/orbit';
import { TextField } from '@/components/form';
import { SundayTile } from '@/components/sunday-tile';
import { BodyToday } from '@/components/steps-card';
import { Alert, Button, Card, CheckRow, ConfirmButton, formatNumber, LinkButton, MacroStrip, MenuTile, More, Muted, Row, Screen, StateCard, useStyles, SyncStatus, WithSnapshot } from '@/components/ui';
import { UpdateTile } from '@/components/update-notice';
import { WeekStrip } from '@/components/week-strip';
import { useOpenWorkout } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { sawGuide, sawWelcome } from '@/data/snapshot-storage';
import { isBlankDay, NOTE_FIELDS } from '@/domain/day-note';
import { extrasOn, inMeal, isPartial, mealFoods, planExtra, yesterdayMeal, type DiaryFood } from '@/domain/diary';
import { hasUnknownFood, hasUnknownMacros, isFreeMeal, isUnknownFood } from '@/domain/free-meal';
import { answersOf } from '@/domain/marks';
import { consumedForDate, dayIdOf, DAYS, eatenOn, formatDate, isBlank, isConsumed, localDateKey, plannedForDay, sumMacros, type Meal, type OrbeSnapshot } from '@/domain/orbe-state';
import { canEditQuantity } from '@/domain/quantity';
import { nutritionScore } from '@/domain/score';
import { canSwap } from '@/domain/swaps';
import { useNow } from '@/data/use-now';
import { useSaved } from '@/data/use-saved';
import { todaySession } from '@/domain/today-session';
import { waterGoal, waterOf } from '@/domain/water';
import { WeightCard } from '@/components/weight-card';
import { useColors, themed, spacing } from '@/theme';

/** O máximo de uma vez só, para um dedo a mais não virar 25 litros. */
const WATER_ONCE = 2000;

/** Dois toques em menos de 1,5 segundo. */
function isRepeat(last: { current: number }) {
  const now = Date.now();
  if (now - last.current < 1500) return true;
  last.current = now;
  return false;
}

export default function TodayScreen() {
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  const { setConsumed, addExtra, answerNote, deleteExtra, loading, sessionIssue, snapshot: current } = useOrbe();
  // Sem conta, o Norbi se apresenta uma vez. Conta vazia: apresentação e, em seguida, a primeira avaliação, até ela ser salva.
  const welcome = loading ? null : !current && !sessionIssue ? 'visitor' : current?.source === 'cloud' && isBlank(current) ? 'new' : null;
  const greeted = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!welcome || (welcome === 'visitor' && greeted.current)) return;
    let active = true;
    (welcome === 'new' ? sawGuide() : sawWelcome()).then((seen) => {
      if (!active) return;
      if (welcome === 'new') router.push(seen ? '/primeira' : '/bem-vindo');
      else if (!seen) {
        greeted.current = true;
        router.push('/bem-vindo');
      }
    }, () => {});
    return () => { active = false; };
  }, [welcome]));
  const [now, catchUp] = useNow();

  const day = dayIdOf(now);
  const dateKey = localDateKey(now);
  /** Depois da meia-noite, o toque era para a dieta de ontem: mostra a de hoje em vez de marcar o alimento errado. */
  const mark = (mealId: string, indexes: number[], done: boolean) => {
    if (localDateKey() === dateKey) setConsumed(mealId, indexes, done);
    else catchUp();
  };
  const [repeated, setRepeated] = useState<{ title: string; mealId: string; before: (boolean | 'clear')[]; ids: string[]; date: string } | null>(null);
  /** Soma o que foi comido ontem e registra que a refeição planejada para hoje não foi comida. */
  const repeat = (snapshot: OrbeSnapshot, meal: Meal) => {
    if (localDateKey() !== dateKey) return catchUp();
    const foods = yesterdayMeal(snapshot, meal, now).map((item) => inMeal(planExtra(item), meal.title));
    const before = answersOf(snapshot, meal.id, now);
    foods.forEach((food) => addExtra(dateKey, food));
    setConsumed(meal.id, meal.items.map((_, index) => index), false);
    setRepeated({ title: meal.title, mealId: meal.id, before, ids: foods.map(({ id }) => id), date: dateKey });
  };
  const [marked, setMarked] = useState<{ title: string; mealId: string; before: (boolean | 'clear')[]; date: string } | null>(null);
  /** Refeição desfeita volta a ser a próxima. */
  const [reopened, setReopened] = useState<string | null>(null);
  const lastAll = useRef(0);
  /** O botão da próxima refeição aparece no mesmo lugar: o segundo toque seguido é engano, e não outra refeição. */
  const markAll = (snapshot: OrbeSnapshot, meal: Meal) => {
    if (isRepeat(lastAll)) return;
    const before = answersOf(snapshot, meal.id, now);
    mark(meal.id, meal.items.map((_, index) => index), true);
    setReopened(null);
    setMarked(localDateKey() === dateKey ? { title: meal.title, mealId: meal.id, before, date: dateKey } : null);
  };
  /** Cada alimento volta à resposta que tinha antes do toque. */
  const restore = ({ mealId, before }: { mealId: string; before: (boolean | 'clear')[] }) => {
    for (const answer of [true, false, 'clear'] as const) {
      const indexes = before.flatMap((value, index) => (value === answer ? [index] : []));
      if (indexes.length) setConsumed(mealId, indexes, answer);
    }
  };
  const undoMarked = () => {
    lastAll.current = 0;
    if (marked && localDateKey() === marked.date) {
      restore(marked);
      setReopened(marked.mealId);
    }
    setMarked(null);
  };
  const undoRepeat = () => {
    if (repeated) {
      repeated.ids.forEach((id) => deleteExtra(repeated.date, id));
      if (localDateKey() === repeated.date) restore(repeated);
    }
    setRepeated(null);
  };
  const [short, setShort] = useShortMeals();
  const [opened, setOpened] = useState<string | null>(null);
  const [cleared, setCleared] = useState<{ answers: { mealId: string; before: (boolean | 'clear')[] }[]; foods: DiaryFood[]; date: string } | null>(null);
  /** Só o dia de hoje: a dieta da semana, a água e o peso ficam como estão. */
  const clearDay = (snapshot: OrbeSnapshot) => {
    if (localDateKey() !== dateKey) return catchUp();
    const meals = snapshot.mealsByDay[day] ?? [];
    const foods = extrasOn(snapshot, dateKey);
    setCleared({ answers: meals.map(({ id }) => ({ mealId: id, before: answersOf(snapshot, id, now) })), foods, date: dateKey });
    meals.forEach((meal) => setConsumed(meal.id, meal.items.map((_, index) => index), 'clear'));
    foods.forEach(({ id }) => deleteExtra(dateKey, id));
    answerNote(dateKey, 'mode', 'blank');
    setMarked(null);
    setRepeated(null);
    setOpened(null);
  };
  const undoClear = () => {
    if (cleared && localDateKey() === cleared.date) {
      cleared.answers.forEach(restore);
      cleared.foods.forEach((food) => addExtra(cleared.date, food));
      answerNote(cleared.date, 'mode', null);
    }
    setCleared(null);
  };
  const dayName = DAYS.find((entry) => entry.id === day)?.name;

  return (
    <Screen title="Hoje" subtitle={`${dayName}, ${formatDate(dateKey)}`}>
      <UpdateTile />
      <WithSnapshot>
        {(snapshot) => {
          const meals = snapshot.mealsByDay[day] ?? [];
          if (!meals.length) {
            return (
              <>
                <FirstSteps snapshot={snapshot} />
                {isBlank(snapshot) ? null : <StateCard text="Não há dieta planejada para hoje." />}
                <SundayTile snapshot={snapshot} now={now} />
                <AchievementNews />
                <BodyToday />
                <TrainingTile snapshot={snapshot} now={now} />
                {snapshot.source === 'cloud' ? <ExtrasCard snapshot={snapshot} date={dateKey} /> : null}
                {snapshot.source === 'cloud' ? <WaterCard snapshot={snapshot} now={now} /> : null}
                {snapshot.source === 'cloud' ? <WeightTile snapshot={snapshot} date={dateKey} /> : null}
                {snapshot.source === 'cloud' ? <DiaryTile snapshot={snapshot} date={dateKey} /> : null}
                <Shortcuts week />
              </>
            );
          }
          const planned = plannedForDay(snapshot, day);
          const consumed = consumedForDate(snapshot, now);
          const known = planned.kcal > 0;
          const left = Math.max(0, planned.kcal - consumed.kcal);
          const over = consumed.kcal - planned.kcal;
          const complete = meals.every((meal) => meal.items.every((_, index) => isConsumed(snapshot, day, meal.id, index, dateKey)));
          const editable = snapshot.source === 'cloud';
          // Refeição já respondida, mesmo que como "não comi". Uma pulada antes da última respondida não volta a ser a próxima.
          const answered = meals.map((meal) => meal.items.length > 0 && meal.items.every((_, index) => isConsumed(snapshot, day, meal.id, index, dateKey) || snapshot.loggedOn?.[`${day}:${meal.id}:${index}`] === dateKey));
          const back = meals.findIndex((meal) => meal.id === reopened && !meal.items.every((_, index) => isConsumed(snapshot, day, meal.id, index, dateKey)));
          const nextIndex = !editable ? -1 : back >= 0 ? back : meals.findIndex((meal, index) => index > answered.lastIndexOf(true) && meal.items.length > 0);
          const blank = editable && isBlankDay(snapshot.diary, dateKey);
          const touched = consumed.kcal > 0 || answered.some(Boolean) || extrasOn(snapshot, dateKey).length > 0;
          const card = (meal: Meal, next: boolean) => <MealCard key={meal.id} snapshot={snapshot} now={now} meal={meal} next={next} mark={mark} onAll={next ? () => markAll(snapshot, meal) : undefined} onRepeat={next && yesterdayMeal(snapshot, meal, now).length ? () => repeat(snapshot, meal) : undefined} />;
          const blankLine = (title: string, foods: DiaryFood[]): MealLine => ({ id: title, title, done: foods.length > 0, value: foods.length ? (foods.every(({ kcal }) => kcal === null) ? '— kcal' : `${formatNumber(foods.reduce((sum, { kcal }) => sum + (kcal ?? 0), 0))} kcal`) : 'vazio' });
          const titles = [...new Set(meals.map(({ title }) => title))];
          const lines: MealLine[] = blank ? [...titles.map((title) => blankLine(title, mealFoods(snapshot, dateKey, title))), blankLine(LOOSE, mealFoods(snapshot, dateKey, null))]
            : meals.map((meal, index) => ({ id: meal.id, title: meal.title, done: answered[index], value: hasUnknownFood([meal]) ? '— kcal' : `${formatNumber(sumMacros(meal.items).kcal)} kcal` }));
          const list = editable ? <MealList short={short} onShort={setShort} lines={lines} opened={opened} onOpen={setOpened} /> : null;
          const hidden = editable && short;
          return (
            <>
              {blank && cleared?.date === dateKey ? (
                <Card>
                  <Text accessibilityLiveRegion="polite" style={styles.cardTitle}>✓ O dia está em branco</Text>
                  <Button variant="quiet" label="Desfazer" onPress={undoClear} />
                </Card>
              ) : null}
              {!blank && repeated?.date === dateKey ? (
                <Card title={`${repeated.title}: igual a ontem`}>
                  <Muted>Somei o que você comeu ontem. A refeição do plano de hoje ficou como não comida.</Muted>
                  <LinkButton label="Desfazer" onPress={undoRepeat} />
                </Card>
              ) : null}
              {!blank && marked?.date === dateKey && meals.some((meal) => meal.id === marked.mealId && meal.items.every((_, index) => isConsumed(snapshot, day, meal.id, index, dateKey))) ? (
                <Card>
                  <Text accessibilityLiveRegion="polite" style={styles.cardTitle}>✓ {marked.title}: marcado</Text>
                  <Button variant="quiet" label="Desfazer" onPress={undoMarked} />
                </Card>
              ) : null}
              <SundayTile snapshot={snapshot} now={now} />
              {blank ? null : list}
              {blank ? null : hidden ? meals.map((meal, index) => (meal.id === opened ? card(meal, index === nextIndex) : null)) : nextIndex >= 0 ? card(meals[nextIndex], true) : null}
              <Card>
                <View
                  accessible
                  accessibilityLabel={known ? `Consumido: ${formatNumber(consumed.kcal)} de ${formatNumber(planned.kcal)} quilocalorias. Faltam ${formatNumber(left)}.` : 'As calorias do plano de hoje não são conhecidas.'}
                  style={local.hero}>
                  <Gauge share={known ? consumed.kcal / planned.kcal : null} size={168} color={colors.progress}>
                    <Text style={local.kcal} maxFontSizeMultiplier={1.3}>{known ? formatNumber(consumed.kcal) : '—'}</Text>
                    <Text style={styles.small} maxFontSizeMultiplier={1.3}>{known ? `de ${formatNumber(planned.kcal)} kcal` : 'kcal'}</Text>
                  </Gauge>
                  <View style={local.beside}>
                    {known && over >= 1 ? <Left big={formatNumber(over)} text="kcal além do plano" />
                      : complete ? <Left text="Tudo do plano de hoje foi marcado" />
                      : !known ? <Left text="Calorias de hoje desconhecidas" />
                      : left < 0.5 ? <Left text="Calorias do plano completas" />
                      : <Left above="Faltam" big={formatNumber(left)} text="kcal do plano" />}
                  </View>
                </View>
                <MacroStrip items={meals.flatMap(({ items }) => items)} eaten={eatenOn(snapshot, now)} />
                {blank && extrasOn(snapshot, dateKey).some(({ kcal }) => kcal === null) ? <Muted>O que está com “—” não entra na soma: as calorias não são conhecidas.</Muted> : null}
                {hasUnknownMacros(meals) && !hasUnknownFood(meals) ? <Muted>Os macros da refeição livre não entram nesta conta.</Muted> : null}
                {hasUnknownFood(meals) ? <Muted>A refeição livre fica fora desta conta: as calorias e os macros dela não são conhecidos.</Muted> : null}
                {editable ? <SyncStatus /> : <Muted>Dados do backup de {formatDate(localDateKey(new Date(snapshot.importedAt)))}. Para marcar o que comeu, busque os dados da nuvem em Mais.</Muted>}
              </Card>
              {blank ? list : null}
              {blank ? <BlankDay snapshot={snapshot} now={now} only={hidden ? opened : undefined} day={day} date={dateKey} live={() => { const same = localDateKey() === dateKey; if (!same) catchUp(); return same; }} /> : null}
              {editable ? <WaterCard snapshot={snapshot} now={now} /> : null}
              {editable ? <WeightTile snapshot={snapshot} date={dateKey} /> : null}
              <TrainingTile snapshot={snapshot} now={now} />
              <AchievementNews />
              <BodyToday />
              {editable ? <WeekStrip snapshot={snapshot} now={now} /> : null}
              {blank || hidden ? null : meals.map((meal, index) => (index === nextIndex ? null : card(meal, false)))}
              {editable && !blank ? <ExtrasCard snapshot={snapshot} date={dateKey} /> : null}
              {editable && !blank ? (
                <More label="Mudar o dia de hoje">
                  <MenuTile icon={{ ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }} label="Usar a dieta de outro dia" detail={`Copia para ${dayName?.toLowerCase()}`} onPress={() => router.push({ pathname: '/modelos', params: { day, parte: 'bring' } })} />
                  <Muted>Prefere anotar conforme come? Limpe o dia e some cada refeição.</Muted>
                  {touched ? <ConfirmButton label="Limpar o dia" explanation="O que você marcou e somou hoje sai. A água, o peso e a dieta da semana ficam. Dá para desfazer logo depois." confirm="Limpar" onConfirm={() => clearDay(snapshot)} />
                    : <Button variant="quiet" label="Limpar o dia" onPress={() => clearDay(snapshot)} />}
                </More>
              ) : null}
              {editable ? <DiaryTile snapshot={snapshot} date={dateKey} /> : null}
              {editable && !blank ? <More label="Ver a nota do dia"><DayScore snapshot={snapshot} now={now} /></More> : null}
              <Shortcuts week={!editable} />
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

/** A próxima refeição mostra os alimentos; as outras abrem quando a pessoa pede. */
function MealCard({ snapshot, now, meal, next, mark, onAll, onRepeat }: {
  /** Na próxima refeição, marca tudo e deixa desfazer ali mesmo. */
  onAll?: () => void;
  /** Existe quando ontem, nesta refeição, a pessoa comeu outra coisa. */
  onRepeat?: () => void;
  snapshot: OrbeSnapshot; now: Date; meal: Meal; next: boolean; mark: (mealId: string, indexes: number[], done: boolean) => void;
}) {
  const styles = useStyles();
  const local = useLocal();
  const day = dayIdOf(now);
  const editable = snapshot.source === 'cloud';
  const isDone = (index: number) => isConsumed(snapshot, day, meal.id, index, localDateKey(now));
  const total = sumMacros(meal.items).kcal;
  const eaten = sumMacros(meal.items.filter((_, index) => isDone(index))).kcal;
  const here = editable ? extrasOn(snapshot, localDateKey(now)).filter((food) => food.meal === meal.title) : [];
  const allDone = meal.items.length > 0 && meal.items.every((_, index) => isDone(index));
  const foods = (
    <>
      {meal.items.map((item, index) => {
        const row = { label: item.name, detail: item.quantity, value: isUnknownFood(item) ? '— kcal' : `${formatNumber(item.kcal)} kcal` };
        return editable ? (
          <CheckRow
            key={index}
            {...row}
            checked={isDone(index)} onPress={() => mark(meal.id, [index], !isDone(index))}
            onEdit={canEditQuantity(item) || canSwap(item) ? () => router.push({ pathname: '/editar', params: { day, mealId: meal.id, index } }) : undefined}
          />
        ) : (
          <Row key={index} {...row} label={`${isDone(index) ? '✓ ' : ''}${item.name}`} />
        );
      })}
      {editable && meal.items.length ? <LinkButton label={isFreeMeal(meal) ? 'Mudar refeição livre' : 'Tornar refeição livre'} onPress={() => router.push({ pathname: '/livre', params: { day, mealId: meal.id } })} /> : null}
    </>
  );
  return (
    <Card>
      <View style={styles.row}>
        <Orbit progress={allDone ? 1 : eaten / total} size={44} stroke={4} />
        <View style={styles.rowLabel}>
          {next ? <Text style={local.next}>Próxima refeição</Text> : null}
          <Text accessibilityRole="header" style={styles.cardTitle}>{meal.title}</Text>
          <Text style={styles.small}>{meal.time ? `${meal.time} · ` : ''}{hasUnknownFood([meal]) && !total ? 'calorias desconhecidas' : `${formatNumber(eaten)} de ${formatNumber(total)} kcal`}</Text>
        </View>
      </View>
      {editable && meal.items.length ? (
        <Button
          variant={next ? 'primary' : 'quiet'}
          icon={allDone ? undefined : { ios: 'checkmark', android: 'check', web: 'check' }}
          label={allDone ? 'Desmarcar refeição' : 'Comi tudo'}
          onPress={onAll && !allDone ? onAll : () => mark(meal.id, meal.items.map((_, index) => index), !allDone)}
        />
      ) : null}
      {here.length && !allDone ? <Muted>Você já somou aqui: {here.map(({ name }) => name).join(', ')}. Marque no plano só o que comeu além disso.</Muted> : null}
      {onRepeat ? <Button variant="quiet" label="Comi o mesmo de ontem" onPress={onRepeat} /> : null}
      {meal.items.length && !hasUnknownMacros([meal]) ? <MacroStrip items={meal.items} eaten={editable ? meal.items.filter((_, index) => isDone(index)) : undefined} /> : null}
      {next ? foods : meal.items.length ? <More label="Ver alimentos">{foods}</More> : <Muted>Sem alimentos nesta refeição.</Muted>}
    </Card>
  );
}

/** O que não estava no plano também conta no dia, sem julgamento. */
function ExtrasCard({ snapshot, date }: { snapshot: OrbeSnapshot; date: string }) {
  const extras = extrasOn(snapshot, date);
  const add = () => router.push('/comi');
  const icon = { ios: 'camera', android: 'photo_camera', web: 'photo_camera' } as const;
  if (!extras.length) return <MenuTile icon={icon} label="Comi algo fora do plano" detail="Foto do prato, código de barras ou busca" onPress={add} />;
  return (
    <Card title="Fora do plano">
      {extras.map((food) => <Row key={food.id} label={food.name} detail={food.qty || undefined} value={food.kcal === null ? '— kcal' : `${formatNumber(food.kcal)} kcal`} />)}
      {extras.some(({ kcal }) => kcal === null) ? <Muted>O que está com “—” não entra na soma: as calorias não são conhecidas.</Muted>
        : extras.some(isPartial) ? <Muted>Nem tudo tem os macros informados: proteína, carboidratos e gorduras podem ser maiores.</Muted> : null}
      <Button variant="quiet" icon={icon} label="Somar mais ou tirar" onPress={add} />
    </Card>
  );
}

/** Pequeno de propósito: o principal são as refeições e o que falta no dia. */
function WaterCard({ snapshot, now }: { snapshot: OrbeSnapshot; now: Date }) {
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  const { drink } = useOrbe();
  const ml = waterOf(snapshot, now);
  const goal = waterGoal(snapshot);
  const [other, setOther] = useState<string | null>(null);
  const amount = Number(other);
  const valid = Number.isInteger(amount) && amount > 0 && amount <= WATER_ONCE;
  const save = (sign: 1 | -1) => { drink(sign * amount); setOther(null); };
  /** Letra grande do celular: os botões passam para a linha de baixo, em vez de partir as palavras. */
  const large = useWindowDimensions().fontScale > 1.3;
  return (
    <Card>
      <View style={[styles.row, large && { flexWrap: 'wrap' }]}>
        <Text accessibilityRole="header" style={[styles.cardTitle, large ? { flexBasis: '100%' } : styles.rowLabel]}>Água</Text>
        <Text style={styles.body}><Text style={styles.value}>{formatNumber(ml)}</Text>{goal ? ` de ${formatNumber(goal)} ml` : ' ml'}</Text>
      </View>
      {goal ? <View style={styles.barTrack}><View style={[styles.barFill, { backgroundColor: colors.purpleBright, width: `${Math.min(100, (ml / goal) * 100)}%` }]} /></View> : null}
      <View style={[local.pair, large && { flexWrap: 'wrap' }]}>
        <View style={[local.half, large && { flexGrow: 1, flexShrink: 0, flexBasis: '45%' }]}><Button variant="quiet" label="+250 ml" spoken="Somar 250 ml de água" onPress={() => drink(250)} /></View>
        <View style={[local.half, large && { flexGrow: 1, flexShrink: 0, flexBasis: '45%' }]}><Button variant="quiet" label="+500 ml" spoken="Somar 500 ml de água" onPress={() => drink(500)} /></View>
        <View style={[local.half, large && { flexGrow: 1, flexShrink: 0, flexBasis: '45%' }]}><Button variant="quiet" label="Outro" spoken="Somar outra quantidade de água" onPress={() => setOther(other === null ? '' : null)} /></View>
      </View>
      {other !== null ? (
        <>
          <TextField label="Quantos ml?" value={other} onChange={(value) => setOther(value.replace(/\D/g, ''))} numeric maxLength={4} />
          {other && !valid ? <Muted>Digite de 1 a {formatNumber(WATER_ONCE)} ml.</Muted> : null}
          <View style={[local.pair, large && { flexWrap: 'wrap' }]}>
            <View style={[local.half, large && { flexGrow: 1, flexShrink: 0, flexBasis: '45%' }]}><Button label="Somar" disabled={!valid} onPress={() => save(1)} /></View>
            {ml > 0 ? <View style={[local.half, large && { flexGrow: 1, flexShrink: 0, flexBasis: '45%' }]}><Button variant="quiet" label="Tirar" disabled={!valid} onPress={() => save(-1)} /></View> : null}
          </View>
        </>
      ) : null}
    </Card>
  );
}

/** O cartão do peso abre aqui mesmo, sem procurar em Evolução. */
function WeightTile({ snapshot, date }: { snapshot: OrbeSnapshot; date: string }) {
  const [open, setOpen] = useState(false);
  const kg = snapshot.diary?.[date]?.weight ?? null;
  return (
    <>
      <MenuTile icon={{ ios: 'scalemass', android: 'monitor_weight', web: 'monitor_weight' }} label="Peso de hoje" detail={open ? 'Toque para fechar' : kg === null ? 'Anotar em segundos' : `${formatNumber(kg, 1)} kg anotados`} onPress={() => setOpen(!open)} />
      {open ? <WeightCard snapshot={snapshot} /> : null}
    </>
  );
}

function DiaryTile({ snapshot, date }: { snapshot: OrbeSnapshot; date: string }) {
  const note = snapshot.diary?.[date]?.note;
  const done = NOTE_FIELDS.filter(({ id }) => note?.[id]).length;
  return <MenuTile icon={{ ios: 'square.and.pencil', android: 'edit_note', web: 'edit_note' }} label="Diário do dia" detail={done ? `${done} de ${NOTE_FIELDS.length} respostas anotadas` : 'Café, álcool e estresse, em três toques'} onPress={() => router.push('/diario')} />;
}

/** O que o dia pede em treino. A falta de treino na cópia não quer dizer que a pessoa não treinou: por isso só sugere. */
function TrainingTile({ snapshot, now }: { snapshot: OrbeSnapshot; now: Date }) {
  const today = localDateKey(now);
  const { training } = useOrbe();
  const { live } = useOpenWorkout();
  const { plans } = useSaved();
  const icon = { ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' } as const;
  if (live) return <MenuTile icon={icon} label="Continuar treino" detail={live.title} onPress={() => router.push('/treino')} />;
  const done = training?.workouts.filter((workout) => localDateKey(new Date(workout.startTime)) === today) ?? [];
  if (done.length) return <MenuTile icon={icon} label="Treino de hoje feito" detail={done.map(({ title }) => title).join(', ')} onPress={() => router.push('/treinos')} />;
  const session = snapshot.source === 'cloud' && plans ? todaySession(snapshot, now, plans) : null;
  return session && session !== 'descanso' ? <MenuTile icon={icon} label="Treino de hoje" detail={session.name} onPress={() => router.push(plans?.some(({ week }) => week?.day) ? '/rotinas' : '/semana')} /> : null;
}

/** O número que mais importa, grande e ao lado do anel. */
function Left({ above, big, text }: { above?: string; big?: string; text: string }) {
  const styles = useStyles();
  const local = useLocal();
  return (
    <>
      {above ? <Text style={styles.muted}>{above}</Text> : null}
      {big ? <Text style={styles.big} maxFontSizeMultiplier={1.5}>{big}</Text> : null}
      <Text style={big ? styles.muted : local.left}>{text}</Text>
    </>
  );
}

function Shortcuts({ week }: { week?: boolean }) {
  return (
    <>
      <MenuTile icon={{ ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' }} label="Norbi" detail="Monta sua dieta e responde com base em estudos" onPress={() => router.push('/nutri')} />
      {week ? <MenuTile icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} label="Resumo da semana" detail="Dieta, cargas e medidas em uma tela" onPress={() => router.push('/resumo')} /> : null}
    </>
  );
}

/** Só pontua com o dia inteiro registrado: o que falta marcar não conta como "não comi". */
function DayScore({ snapshot, now }: { snapshot: OrbeSnapshot; now: Date }) {
  const styles = useStyles();
  const { finishDay } = useOrbe();
  const [error, setError] = useState<string | null>(null);
  const day = dayIdOf(now);
  const today = localDateKey(now);
  const score = nutritionScore(snapshot, now);
  const finish = () => {
    try {
      finishDay(day, (snapshot.mealsByDay[day] ?? []).map((meal) => ({
        mealId: meal.id, indexes: meal.items.flatMap((_, index) => (snapshot.loggedOn?.[`${day}:${meal.id}:${index}`] === today ? [] : [index])),
      })));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir o dia.');
    }
  };
  return (
    <Card title="Qualidade do dia">
      {score.status === 'scored' ? (
        <>
          <Text style={styles.big}>{score.score} <Text style={styles.unit}>de 100</Text></Text>
          <Row label="Frutas e hortaliças" detail={`${formatNumber(score.fruitVegetableGrams ?? 0)} g de 400 g por dia`} value={`${score.fruitVegetablePoints} de 50`} />
          <Row label="Feijões e outras leguminosas" detail={score.beansObserved ? 'Presentes hoje' : 'Nenhum hoje'} value={`${score.beansPoints} de 50`} />
          <Muted>Olha só esses dois hábitos, pelo que você marcou. Não avalia calorias nem saúde.</Muted>
        </>
      ) : score.status === 'unavailable' ? (
        <Muted>Sem nota hoje: você marcou {score.unknownCount ? 'uma refeição livre, sem lista de alimentos' : 'uma fruta ou hortaliça sem peso'}.</Muted>
      ) : score.logged === score.total ? (
        <Muted>Dia concluído sem nenhum alimento marcado. Não há o que pontuar.</Muted>
      ) : (
        <>
          <Muted>{score.logged} de {score.total} alimentos registrados. Quando terminar de comer, conclua o dia para ver a nota de frutas, hortaliças e feijões.</Muted>
          {score.logged ? <ConfirmButton label="Concluir o dia" explanation="O que não está marcado será registrado como não consumido hoje. Você ainda pode marcar depois." confirm="Concluir" onConfirm={finish} /> : null}
        </>
      )}
      <Alert>{error}</Alert>
    </Card>
  );
}

const useLocal = themed((colors) => ({
  next: { color: colors.goldSoft, fontSize: 15, fontWeight: '700' },
  hero: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  beside: { flexGrow: 1, flexShrink: 1, flexBasis: 90 },
  kcal: { color: colors.text, fontSize: 42, lineHeight: 50, fontWeight: '300', fontVariant: ['tabular-nums'] },
  pair: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  left: { color: colors.goldSoft, fontSize: 17, fontWeight: '700' },
}));

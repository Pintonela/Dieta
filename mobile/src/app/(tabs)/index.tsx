import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { Orbit } from '@/components/orbit';
import { Alert, Button, Card, CheckRow, ConfirmButton, formatNumber, LinkButton, MacroProgress, Muted, Row, Screen, styles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { hasUnknownFood, hasUnknownMacros, isFreeMeal, isUnknownFood } from '@/domain/free-meal';
import { consumedForDate, dayIdOf, DAYS, formatDate, isConsumed, localDateKey, plannedForDay, sumMacros, type OrbeSnapshot } from '@/domain/orbe-state';
import { canEditQuantity } from '@/domain/quantity';
import { nutritionScore } from '@/domain/score';
import { canSwap } from '@/domain/swaps';
import { colors, spacing } from '@/theme';

export default function TodayScreen() {
  const { setConsumed } = useOrbe();
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => setNow(new Date()), []));
  // O app pode voltar do segundo plano em outro dia.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') setNow(new Date()); });
    return () => listener.remove();
  }, []);

  const day = dayIdOf(now);
  const dateKey = localDateKey(now);
  /** Depois da meia-noite, o toque era para a dieta de ontem: mostra a de hoje em vez de marcar o alimento errado. */
  const mark = (mealId: string, indexes: number[], done: boolean) => {
    if (localDateKey() === dateKey) setConsumed(mealId, indexes, done);
    else setNow(new Date());
  };
  const dayName = DAYS.find((entry) => entry.id === day)?.name;

  return (
    <Screen title="Hoje" subtitle={`${dayName}, ${formatDate(dateKey)}`}>
      <WithSnapshot>
        {(snapshot) => {
          const meals = snapshot.mealsByDay[day] ?? [];
          if (!meals.length) return <><Card><Muted>Não há dieta planejada para hoje.</Muted></Card><NutriCard /></>;
          const planned = plannedForDay(snapshot, day);
          const consumed = consumedForDate(snapshot, now);
          const left = Math.max(0, planned.kcal - consumed.kcal);
          const complete = meals.every((meal) => meal.items.every((_, index) => isConsumed(snapshot, day, meal.id, index, dateKey)));
          const editable = snapshot.source === 'cloud';
          return (
            <>
              <Card>
                <View
                  accessible
                  accessibilityLabel={`Consumido: ${formatNumber(consumed.kcal)} de ${formatNumber(planned.kcal)} quilocalorias. Faltam ${formatNumber(left)}.`}
                  style={local.hero}>
                  <Orbit progress={consumed.kcal / planned.kcal} size={224} stroke={12}>
                    <Text style={local.kcal} maxFontSizeMultiplier={1.3}>{formatNumber(consumed.kcal)}</Text>
                    <Text style={styles.muted} maxFontSizeMultiplier={1.3}>de {formatNumber(planned.kcal)} kcal</Text>
                  </Orbit>
                  <Text style={local.left}>{complete ? 'Tudo do plano de hoje foi marcado' : left < 0.5 ? 'Calorias do plano completas' : `Faltam ${formatNumber(left)} kcal do plano`}</Text>
                </View>
                {hasUnknownFood(meals) ? <Muted>A refeição livre fica fora desta conta: as calorias dela não são conhecidas.</Muted> : hasUnknownMacros(meals) ? <Muted>Proteína, carboidratos e gorduras da refeição livre não entram nesta conta.</Muted> : null}
                <MacroProgress consumed={consumed} planned={planned} />
                <Muted>
                  {editable ? 'Dados da nuvem' : 'Dados do backup'} de{' '}
                  {formatDate(localDateKey(new Date(snapshot.importedAt)))}.
                </Muted>
                {editable ? <SyncStatus /> : <Muted>Para marcar o que comeu, busque os dados da nuvem em Mais.</Muted>}
              </Card>
              <NutriCard />
              <Card><Row label="Resumo da semana" detail="Dieta, cargas e medidas em uma tela" value="" onPress={() => router.push('/resumo')} /></Card>
              {editable ? <DayScore snapshot={snapshot} now={now} /> : null}
              {meals.map((meal) => {
                const isDone = (index: number) => isConsumed(snapshot, day, meal.id, index, dateKey);
                const total = sumMacros(meal.items).kcal;
                const eaten = sumMacros(meal.items.filter((_, index) => isDone(index))).kcal;
                const allDone = meal.items.length > 0 && meal.items.every((_, index) => isDone(index));
                return (
                <Card key={meal.id}>
                  <View style={styles.row}>
                    <Orbit progress={allDone ? 1 : eaten / total} size={44} stroke={4} />
                    <View style={styles.rowLabel}>
                      <Text accessibilityRole="header" style={styles.cardTitle}>{meal.title}</Text>
                      <Text style={styles.small}>{meal.time ? `${meal.time} · ` : ''}{hasUnknownFood([meal]) && !total ? 'calorias desconhecidas' : `${formatNumber(eaten)} de ${formatNumber(total)} kcal`}</Text>
                    </View>
                  </View>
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
                  {editable && meal.items.length > 1 ? (
                    <Button
                      variant="quiet"
                      label={allDone ? 'Desmarcar refeição' : 'Marcar refeição inteira'}
                      onPress={() => mark(meal.id, meal.items.map((_, index) => index), !allDone)}
                    />
                  ) : null}
                  {editable && meal.items.length ? <LinkButton label={isFreeMeal(meal) ? 'Mudar refeição livre' : 'Tornar refeição livre'} onPress={() => router.push({ pathname: '/livre', params: { day, mealId: meal.id } })} /> : null}
                </Card>
                );
              })}
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

function NutriCard() {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="ORBE Nutri: monta sua dieta e responde com base em estudos" onPress={() => router.push('/nutri')}
      style={({ pressed }) => [styles.card, styles.row, local.nutri, pressed && styles.pressed]}>
      <Orbit progress={0.7} size={44} stroke={4} />
      <View style={styles.rowLabel}>
        <Text style={styles.cardTitle}>ORBE Nutri</Text>
        <Text style={styles.small}>Monta sua dieta e responde com base em estudos</Text>
      </View>
      <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={colors.goldSoft} size={20} />
    </Pressable>
  );
}

/** Só pontua com o dia inteiro registrado: o que falta marcar não conta como "não comi". */
function DayScore({ snapshot, now }: { snapshot: OrbeSnapshot; now: Date }) {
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

const local = StyleSheet.create({
  nutri: { backgroundColor: colors.cardElevated, borderColor: colors.gold },
  hero: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  kcal: { color: colors.text, fontSize: 48, lineHeight: 54, fontWeight: '800', fontVariant: ['tabular-nums'] },
  left: { color: colors.goldSoft, fontSize: 15, fontWeight: '700', textAlign: 'center' },
});

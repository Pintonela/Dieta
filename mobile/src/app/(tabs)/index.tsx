import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Orbit } from '@/components/orbit';
import { Button, Card, CheckRow, formatNumber, MacroProgress, Muted, Row, Screen, styles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { consumedForDate, dayIdOf, DAYS, formatDate, isConsumed, localDateKey, plannedForDay, sumMacros } from '@/domain/orbe-state';
import { canEditQuantity } from '@/domain/quantity';
import { canSwap } from '@/domain/swaps';
import { colors, spacing } from '@/theme';

export default function TodayScreen() {
  const { setConsumed } = useOrbe();
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => setNow(new Date()), []));

  const day = dayIdOf(now);
  const dateKey = localDateKey(now);
  const dayName = DAYS.find((entry) => entry.id === day)?.name;

  return (
    <Screen title="Hoje" subtitle={`${dayName}, ${formatDate(dateKey)}`}>
      <WithSnapshot>
        {(snapshot) => {
          const meals = snapshot.mealsByDay[day] ?? [];
          if (!meals.length) return <Card><Muted>Não há dieta planejada para hoje.</Muted></Card>;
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
                <MacroProgress consumed={consumed} planned={planned} />
                <Muted>
                  {editable ? 'Dados da nuvem' : 'Dados do backup'} de{' '}
                  {formatDate(localDateKey(new Date(snapshot.importedAt)))}.
                </Muted>
                {editable ? <SyncStatus /> : <Muted>Para marcar o que comeu, busque os dados da nuvem em Mais.</Muted>}
              </Card>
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
                      <Text style={styles.small}>{meal.time ? `${meal.time} · ` : ''}{formatNumber(eaten)} de {formatNumber(total)} kcal</Text>
                    </View>
                  </View>
                  {meal.items.map((item, index) => {
                    const row = { label: item.name, detail: item.quantity, value: `${formatNumber(item.kcal)} kcal` };
                    return editable ? (
                      <CheckRow
                        key={index}
                        {...row}
                        checked={isDone(index)} onPress={() => setConsumed(meal.id, [index], !isDone(index))}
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
                      onPress={() => setConsumed(meal.id, meal.items.map((_, index) => index), !allDone)}
                    />
                  ) : null}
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

const local = StyleSheet.create({
  hero: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  kcal: { color: colors.text, fontSize: 48, lineHeight: 54, fontWeight: '800', fontVariant: ['tabular-nums'] },
  left: { color: colors.goldSoft, fontSize: 15, fontWeight: '700', textAlign: 'center' },
});

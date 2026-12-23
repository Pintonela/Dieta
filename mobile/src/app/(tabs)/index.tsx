import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { Button, Card, CheckRow, formatNumber, MacroRow, Muted, Row, Screen, styles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { consumedForDate, dayIdOf, DAYS, formatDate, isConsumed, localDateKey, plannedForDay, sumMacros } from '@/domain/orbe-state';
import { canEditQuantity } from '@/domain/quantity';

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
          const editable = snapshot.source === 'cloud';
          return (
            <>
              <Card title="Planejado para hoje">
                <Text style={styles.title}>{formatNumber(planned.kcal)} kcal</Text>
                <MacroRow macros={planned} />
                <Muted>
                  Marcado como consumido: {formatNumber(consumedForDate(snapshot, now).kcal)} kcal. {editable ? 'Dados da nuvem' : 'Dados do backup'} de{' '}
                  {formatDate(localDateKey(new Date(snapshot.importedAt)))}.
                </Muted>
                {editable ? <SyncStatus /> : <Muted>Para marcar o que comeu, busque os dados da nuvem em Mais.</Muted>}
              </Card>
              {meals.map((meal) => {
                const isDone = (index: number) => isConsumed(snapshot, day, meal.id, index, dateKey);
                const allDone = meal.items.length > 0 && meal.items.every((_, index) => isDone(index));
                return (
                <Card key={meal.id} title={`${meal.title}${meal.time ? ` · ${meal.time}` : ''}`}>
                  <Muted>{formatNumber(sumMacros(meal.items).kcal)} kcal</Muted>
                  {meal.items.map((item, index) => {
                    const row = { label: item.name, detail: item.quantity, value: `${formatNumber(item.kcal)} kcal` };
                    return editable ? (
                      <CheckRow
                        key={index}
                        {...row}
                        checked={isDone(index)} onPress={() => setConsumed(meal.id, [index], !isDone(index))}
                        onEdit={canEditQuantity(item) ? () => router.push({ pathname: '/editar', params: { day, mealId: meal.id, index } }) : undefined}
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

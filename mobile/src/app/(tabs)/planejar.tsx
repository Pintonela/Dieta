import { useState } from 'react';
import { Text, View } from 'react-native';

import { Card, formatNumber, MacroRow, Muted, Row, Screen, styles, WithSnapshot } from '@/components/ui';
import { WeekBars } from '@/components/week-bars';
import { dayIdOf, DAYS, plannedForDay, sumMacros, type DayId } from '@/domain/orbe-state';

export default function PlanScreen() {
  const today = dayIdOf(new Date());
  const [selected, setSelected] = useState<DayId>(today);
  return (
    <Screen title="Planejar" subtitle="Sua semana de alimentação">
      <WithSnapshot>
        {(snapshot) => {
          const values: Partial<Record<DayId, number>> = {};
          for (const { id } of DAYS) {
            if (snapshot.mealsByDay[id]?.length) values[id] = plannedForDay(snapshot, id).kcal;
          }
          const totals = Object.values(values);
          const meals = snapshot.mealsByDay[selected] ?? [];
          const macros = plannedForDay(snapshot, selected);
          return (
            <>
              <Card>
                {totals.length ? (
                  <View>
                    <Text style={styles.big}>{formatNumber(totals.reduce((sum, value) => sum + value, 0) / totals.length)} <Text style={styles.unit}>kcal por dia</Text></Text>
                    <Muted>Média de {totals.length} {totals.length === 1 ? 'dia planejado' : 'dias planejados'}</Muted>
                  </View>
                ) : null}
                <WeekBars values={values} selected={selected} today={today} onSelect={setSelected} />
              </Card>
              <Card title={DAYS.find((day) => day.id === selected)?.name}>
                {meals.length ? (
                  <>
                    <Text style={styles.big}>{formatNumber(macros.kcal)} <Text style={styles.unit}>kcal</Text></Text>
                    <MacroRow macros={macros} />
                  </>
                ) : <Muted>Não há dieta planejada para este dia.</Muted>}
                {meals.map((meal) => (
                  <View key={meal.id} style={styles.section}>
                    <Row strong label={meal.title} detail={meal.time} value={`${formatNumber(sumMacros(meal.items).kcal)} kcal`} />
                    {meal.items.map((item, index) => <Row key={index} label={item.name} detail={item.quantity} value={`${formatNumber(item.kcal)} kcal`} />)}
                  </View>
                ))}
              </Card>
              <Muted>Para montar ou trocar a dieta, use o ORBE no navegador.</Muted>
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

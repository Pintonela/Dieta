import { Card, formatNumber, Row, Screen, WithSnapshot } from '@/components/ui';
import { DAYS, plannedForDay } from '@/domain/orbe-state';

export default function PlanScreen() {
  return (
    <Screen title="Planejar" subtitle="Sua semana de alimentação">
      <WithSnapshot>
        {(snapshot) => (
          <Card title="Resumo da semana">
            {DAYS.map((day) => {
              if (!snapshot.mealsByDay[day.id]) return <Row key={day.id} label={day.name} value="—" />;
              const macros = plannedForDay(snapshot, day.id);
              return (
                <Row
                  key={day.id}
                  label={day.name}
                  detail={`P ${formatNumber(macros.protein)} g · C ${formatNumber(macros.carbs)} g · G ${formatNumber(macros.fat)} g`}
                  value={`${formatNumber(macros.kcal)} kcal`}
                />
              );
            })}
          </Card>
        )}
      </WithSnapshot>
    </Screen>
  );
}

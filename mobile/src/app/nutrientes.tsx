import { router, useLocalSearchParams } from 'expo-router';

import { Button, Card, formatNumber, Muted, Row, Screen, WithSnapshot } from '@/components/ui';
import { nutrientsOf } from '@/domain/diet';
import { DAYS, type DayId } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));

export default function NutrientsScreen() {
  const { day } = useLocalSearchParams<{ day: DayId }>();
  return (
    <Screen title="Nutrientes" subtitle={`Dieta de ${DAYS.find((entry) => entry.id === day)?.name.toLowerCase()}`}>
      <WithSnapshot>
        {(snapshot) => {
          const meals = snapshot.plan?.meals[day];
          if (!meals?.length) return <Card><Muted>Atualize os dados em Mais para ver os nutrientes deste dia.</Muted><Button variant="quiet" label="Voltar" onPress={close} /></Card>;
          const { rows, sources } = nutrientsOf(meals);
          return (
            <>
              <Card>
                <Muted>Soma do plano do dia. Quando nem todos os alimentos têm o dado, o total real pode ser maior.</Muted>
                {rows.map((row) => (
                  <Row key={row.field} label={row.label} detail={row.known ? `${row.known} de ${row.total} alimentos com esse dado` : 'nenhum alimento com esse dado'} value={row.value === null ? '—' : `${formatNumber(row.value, 1)} ${row.unit}`} />
                ))}
              </Card>
              <Card title="De onde vêm os números">{sources.map((source) => <Muted key={source}>{source}</Muted>)}</Card>
              <Button variant="quiet" label="Voltar" onPress={close} />
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

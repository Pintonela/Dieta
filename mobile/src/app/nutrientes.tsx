import { router, useLocalSearchParams } from 'expo-router';

import { Card, formatNumber, More, Muted, Row, Screen, StateCard, WithSnapshot } from '@/components/ui';
import { nutrientsOf } from '@/domain/diet';
import { dayIdOf, DAYS } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));

/** Os que mais ajudam no dia a dia vêm primeiro. */
const MAIN = ['fiber', 'sugarsTotal', 'fatSaturated', 'sodium', 'calcium', 'iron'];

export default function NutrientsScreen() {
  const params = useLocalSearchParams<{ day?: string }>();
  // Endereço aberto sem o dia, ou com um que não existe: vale o de hoje.
  const { id: day, name } = DAYS.find(({ id }) => id === params.day) ?? DAYS.find(({ id }) => id === dayIdOf(new Date()))!;
  return (
    <Screen title="Nutrientes" subtitle={`Dieta de ${name.toLowerCase()}`} onBack={close}>
      <WithSnapshot>
        {(snapshot) => {
          const meals = snapshot.plan?.meals[day];
          if (!meals?.length) return <StateCard text="Atualize os dados em Mais para ver os nutrientes deste dia." action="Voltar" onPress={close} />;
          const { rows, sources } = nutrientsOf(meals);
          const show = (list: typeof rows) => list.map((row) => (
            <Row key={row.field} label={row.label} detail={row.known ? `${row.known} de ${row.total} alimentos com esse dado` : 'nenhum alimento com esse dado'} value={row.value === null ? '—' : `${formatNumber(row.value, 1)} ${row.unit}`} />
          ));
          return (
            <>
              <Card title="Os principais">
                <Muted>Quando falta o dado de algum alimento, o total real pode ser maior.</Muted>
                {show(rows.filter(({ field }) => MAIN.includes(field)))}
              </Card>
              <More label="Ver todos os outros"><Card>{show(rows.filter(({ field }) => !MAIN.includes(field)))}</Card></More>
              <More label="De onde vêm os números"><Card>{sources.map((source) => <Muted key={source}>{source}</Muted>)}</Card></More>
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

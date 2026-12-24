import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { TextField } from '@/components/form';
import { Alert, Button, Card, formatNumber, Muted, Row, Screen, StateCard, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { foodsToRestore, isFreeMeal, readFreeKcal } from '@/domain/free-meal';
import { DAYS, type DayId } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));

export default function FreeMealScreen() {
  const { day, mealId } = useLocalSearchParams<{ day: DayId; mealId: string }>();
  const { freeMeal, undoFreeMeal } = useOrbe();
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dayName = DAYS.find((entry) => entry.id === day)?.name.toLowerCase() ?? '';
  const attempt = (action: (day: DayId, mealId: string) => void) => {
    try {
      action(day, mealId);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível mudar a refeição.');
    }
  };
  return (
    <Screen title="Refeição livre" subtitle={dayName} onBack={close}>
      <WithSnapshot>
        {(snapshot) => {
          const meal = snapshot.mealsByDay[day]?.find(({ id }) => id === mealId);
          if (snapshot.source !== 'cloud' || !snapshot.plan || !meal?.items.length) {
            return <StateCard text="Esta refeição não pode ser mudada aqui. Atualize os dados da nuvem em Mais e tente de novo." action="Voltar" onPress={close} />;
          }
          const free = isFreeMeal(meal);
          const previous = foodsToRestore(snapshot, day, mealId);
          const known = free ? meal.items[0].kcal : 0;
          const kcal = typed ?? (known ? String(Math.round(known)) : '');
          const save = () => attempt((onDay, id) => freeMeal(onDay, id, readFreeKcal(kcal)));
          const field = (
            <>
              <TextField numeric label="Quantas calorias você imagina? (opcional)" maxLength={4} value={kcal} onChange={(value) => { setTyped(value); setError(null); }} />
              <Muted>Se deixar vazio, a refeição fica fora das somas do dia.</Muted>
            </>
          );
          const tip = 'Um lanche completo costuma passar de 1.000 kcal.';
          if (!free) {
            return (
              <>
                <Card title={meal.title} help={`Você come o que quiser nesta refeição. ${tip} Os alimentos de hoje ficam guardados para voltar depois. O dia não recebe nota se você marcar a refeição livre como consumida.`}>
                  {field}
                  <Muted>Vale para toda {dayName}, até você desfazer. As marcações desta refeição são retiradas e a “dieta anterior” guardada para este dia é substituída.</Muted>
                  <Alert>{error}</Alert>
                  <Button label="Tornar refeição livre" onPress={save} />
                  <SyncStatus />
                </Card>
                <Card title="Saem do plano">
                  {meal.items.map((item, index) => <Row key={index} label={item.name} detail={item.quantity} value="" />)}
                </Card>
              </>
            );
          }
          if (!previous) {
            return (
              <Card title={meal.title} help="Se a mudança já chegou à nuvem, a dieta deste dia foi mudada depois e os alimentos não estão mais guardados. Na aba Dieta, copie outro dia ou use um modelo salvo.">
                <Muted>Os alimentos de antes não estão disponíveis agora. Eles aparecem aqui quando a mudança chegar à nuvem, se ainda estiverem guardados.</Muted>
                <SyncStatus />
              </Card>
            );
          }
          return (
            <>
              <Card title={meal.title} help={tip}>
                <Muted>{known ? `Hoje conta como ${formatNumber(known)} kcal.` : 'Hoje as calorias dela não são conhecidas.'}</Muted>
                {field}
                <Alert>{error}</Alert>
                {typed !== null ? <Button label="Salvar calorias" onPress={save} /> : null}
                <SyncStatus />
              </Card>
              <Card title="Voltar ao que era" help="Os alimentos voltam com as marcações que tinham antes. As outras refeições não mudam.">
                {previous.map((name, index) => <Row key={index} label={name} value="" />)}
                <Muted>A marcação feita na refeição livre é retirada.</Muted>
                <Button variant="quiet" label="Trazer estes alimentos de volta" onPress={() => attempt(undoFreeMeal)} />
              </Card>
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

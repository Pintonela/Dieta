import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Alert, Button, Card, Muted, Row, Screen, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { foodsToRestore, isFreeMeal } from '@/domain/free-meal';
import { DAYS, type DayId } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));

export default function FreeMealScreen() {
  const { day, mealId } = useLocalSearchParams<{ day: DayId; mealId: string }>();
  const { freeMeal, undoFreeMeal } = useOrbe();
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
            return (
              <Card>
                <Muted>Esta refeição não pode ser mudada aqui. Atualize os dados da nuvem em Mais e tente de novo.</Muted>
                <Button variant="quiet" label="Voltar" onPress={close} />
              </Card>
            );
          }
          const free = isFreeMeal(meal);
          const previous = foodsToRestore(snapshot, day, mealId);
          return (
            <Card title={meal.title}>
              {!free ? (
                <>
                  <Muted>Você come o que quiser nesta refeição. Estes alimentos saem do plano e ficam guardados para voltar depois:</Muted>
                  {meal.items.map((item, index) => <Row key={index} label={item.name} detail={item.quantity} value="" />)}
                  <Muted>As calorias da refeição livre não são conhecidas. Por isso ela fica fora das somas, e o dia não recebe nota se você a marcar como consumida.</Muted>
                  <Muted>As marcações desta refeição são retiradas. A mudança vale para toda {dayName}, até você desfazer, e substitui a “dieta anterior” guardada para este dia.</Muted>
                  <Button label="Tornar refeição livre" onPress={() => attempt(freeMeal)} />
                </>
              ) : previous ? (
                <>
                  <Muted>Estes alimentos voltam, com as marcações que tinham antes:</Muted>
                  {previous.map((name, index) => <Row key={index} label={name} value="" />)}
                  <Muted>A marcação feita na refeição livre é retirada. As outras refeições não mudam.</Muted>
                  <Button label="Voltar ao que era" onPress={() => attempt(undoFreeMeal)} />
                </>
              ) : (
                <Muted>Os alimentos de antes aparecem aqui quando a mudança chegar à nuvem. Se ela já chegou, a dieta deste dia foi mudada depois e eles não estão mais guardados: em Planejar, copie outro dia ou use um modelo salvo.</Muted>
              )}
              <Alert>{error}</Alert>
              <SyncStatus />
              <Button variant="quiet" label="Cancelar" onPress={close} />
            </Card>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

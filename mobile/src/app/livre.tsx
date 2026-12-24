import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { TextField } from '@/components/form';
import { Alert, Button, Card, formatNumber, Muted, Row, Screen, SyncStatus, WithSnapshot } from '@/components/ui';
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
            return (
              <Card>
                <Muted>Esta refeição não pode ser mudada aqui. Atualize os dados da nuvem em Mais e tente de novo.</Muted>
                <Button variant="quiet" label="Voltar" onPress={close} />
              </Card>
            );
          }
          const free = isFreeMeal(meal);
          const previous = foodsToRestore(snapshot, day, mealId);
          const known = free ? meal.items[0].kcal : 0;
          const kcal = typed ?? (known ? String(Math.round(known)) : '');
          const save = () => attempt((onDay, id) => freeMeal(onDay, id, readFreeKcal(kcal)));
          const field = (
            <>
              <TextField numeric label="Quantas calorias você imagina? (opcional)" maxLength={4} value={kcal} onChange={(value) => { setTyped(value); setError(null); }} />
              <Muted>Um lanche completo costuma passar de 1.000 kcal. Se deixar vazio, a refeição fica fora das somas do dia.</Muted>
            </>
          );
          return (
            <Card title={meal.title}>
              {!free ? (
                <>
                  <Muted>Você come o que quiser nesta refeição. Estes alimentos saem do plano e ficam guardados para voltar depois:</Muted>
                  {meal.items.map((item, index) => <Row key={index} label={item.name} detail={item.quantity} value="" />)}
                  {field}
                  <Muted>O dia não recebe nota se você marcar a refeição livre como consumida.</Muted>
                  <Muted>As marcações desta refeição são retiradas. A mudança vale para toda {dayName}, até você desfazer, e substitui a “dieta anterior” guardada para este dia.</Muted>
                  <Button label="Tornar refeição livre" onPress={save} />
                </>
              ) : previous ? (
                <>
                  <Muted>{known ? `Hoje conta como ${formatNumber(known)} kcal.` : 'Hoje as calorias dela não são conhecidas.'}</Muted>
                  {field}
                  {typed !== null ? <Button label="Salvar calorias" onPress={save} /> : null}
                  <Muted>Estes alimentos voltam, com as marcações que tinham antes:</Muted>
                  {previous.map((name, index) => <Row key={index} label={name} value="" />)}
                  <Muted>A marcação feita na refeição livre é retirada. As outras refeições não mudam.</Muted>
                  <Button variant="quiet" label="Voltar ao que era" onPress={() => attempt(undoFreeMeal)} />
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

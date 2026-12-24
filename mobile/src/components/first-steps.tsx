import { router } from 'expo-router';

import { Card, MenuTile, Muted } from '@/components/ui';
import { DAYS, type OrbeSnapshot } from '@/domain/orbe-state';

/** Conta nova: três passos, na ordem em que um ajuda o outro. Some quando há avaliação e dieta. */
export function FirstSteps({ snapshot }: { snapshot: OrbeSnapshot }) {
  const assessed = snapshot.measurements.length > 0;
  const hasDiet = DAYS.some(({ id }) => snapshot.mealsByDay[id]?.length);
  if (snapshot.source !== 'cloud' || (assessed && hasDiet)) return null;
  return (
    <>
      <Card title="Vamos começar">
        <Muted>Faça no seu tempo. Nada aqui é obrigatório.</Muted>
      </Card>
      {assessed ? null : <MenuTile highlight icon={{ ios: 'ruler', android: 'straighten', web: 'straighten' }} label="1. Conte como você está" detail="Peso, medidas e objetivo" onPress={() => router.push('/primeira')} />}
      {hasDiet ? null : <MenuTile highlight={assessed} icon={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }} label={assessed ? 'Monte a sua dieta' : '2. Monte a sua dieta'} detail="O Norbi sugere e você muda o que quiser" onPress={() => router.push({ pathname: '/nutri', params: { aba: 'diet' } })} />}
      {assessed ? null : <MenuTile icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} label="3. Monte o seu treino" detail="Responda e receba pronto" onPress={() => router.push('/novo-treino')} />}
    </>
  );
}

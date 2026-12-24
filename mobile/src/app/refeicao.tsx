import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Stepper } from '@/components/stepper';
import { Alert, Button, Card, formatNumber, LinkButton, MacroRow, More, Muted, Screen, StateCard, useStyles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { DAYS, sumMacros, type DayId, type Meal } from '@/domain/orbe-state';
import { canEditQuantity, gramsOf, stepGrams, withGrams } from '@/domain/quantity';
import { canSwap } from '@/domain/swaps';
import { spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));

/** Uma refeição por vez: mais e menos em cada alimento, com o total mudando na hora. */
export default function MealScreen() {
  const { day, mealId } = useLocalSearchParams<{ day: DayId; mealId: string }>();
  const { loading, snapshot } = useOrbe();
  const meal = snapshot?.mealsByDay[day]?.find(({ id }) => id === mealId);
  if (!loading && snapshot?.source === 'cloud' && meal?.items.length) return <MealForm day={day} meal={meal} />;
  return (
    <Screen title="Editar refeição" subtitle={DAYS.find(({ id }) => id === day)?.name} onBack={close}>
      <WithSnapshot>
        {() => <StateCard text="Esta refeição não pode ser editada aqui. Atualize os dados da nuvem em Mais e tente de novo." action="Voltar" onPress={close} />}
      </WithSnapshot>
    </Screen>
  );
}

function MealForm({ day, meal }: { day: DayId; meal: Meal }) {
  const styles = useStyles();
  const { setGrams } = useOrbe();
  // O nome vai junto: se o alimento for trocado, a quantidade escolhida para o anterior não vale mais.
  const [chosen, setChosen] = useState<Record<number, { name: string; grams: number }>>({});
  const [error, setError] = useState<string | null>(null);
  const items = meal.items.map((item, index) => (chosen[index]?.name === item.name ? withGrams(item, chosen[index].grams) : item));
  const changed = items.flatMap((item, index) => (item === meal.items[index] || gramsOf(item) === gramsOf(meal.items[index]) ? [] : [{ target: { day, mealId: meal.id, index }, grams: gramsOf(item) }]));
  const total = sumMacros(items);
  const dayName = DAYS.find(({ id }) => id === day)?.name;
  const move = (index: number, direction: 1 | -1) => {
    setChosen((current) => ({ ...current, [index]: { name: meal.items[index].name, grams: stepGrams(items[index], direction) } }));
    setError(null);
  };
  const save = () => {
    try {
      setGrams(changed);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };
  return (
    <Screen
      title={meal.title} subtitle={dayName} onBack={close}
      footer={
        <>
          <View style={styles.row}>
            <Text style={[styles.muted, styles.rowLabel]}>{changed.length ? `Antes: ${formatNumber(sumMacros(meal.items).kcal)} kcal` : 'Total da refeição'}</Text>
            <Text accessibilityLiveRegion="polite" style={styles.mealKcal}>{formatNumber(total.kcal)} <Text style={styles.unit}>kcal</Text></Text>
          </View>
          <Alert>{error}</Alert>
          <Button label="Salvar" disabled={!changed.length} onPress={save} />
        </>
      }>
      <Muted>Toque em + ou − para mudar. Vale para toda {dayName?.toLowerCase()}, e não só para hoje.</Muted>
      <SyncStatus />
      {items.map((item, index) => (
        <Card key={index}>
          <View style={styles.row}>
            <Text style={[styles.cardTitle, styles.rowLabel]}>{item.name}</Text>
            <Text style={styles.value}>{item.kcal > 0 || gramsOf(item) === 0 ? `${formatNumber(item.kcal)} kcal` : '— kcal'}</Text>
          </View>
          {canEditQuantity(item) ? (
            <Stepper label={item.name} value={gramsOf(item) === 0 ? 'Não comer' : item.quantity} canLess={stepGrams(item, -1) !== gramsOf(item)} onLess={() => move(index, -1)} onMore={() => move(index, 1)} />
          ) : <Muted>{item.quantity}</Muted>}
          {canEditQuantity(item) || canSwap(item) ? (
            <View style={local.links}><LinkButton label="Trocar ou digitar a quantidade" onPress={() => router.push({ pathname: '/editar', params: { day, mealId: meal.id, index } })} /></View>
          ) : null}
        </Card>
      ))}
      <More label="Ver proteína, carboidratos e gorduras"><MacroRow macros={total} /></More>
      {changed.length ? <LinkButton label="Sair sem salvar" onPress={close} /> : null}
    </Screen>
  );
}

const local = StyleSheet.create({ links: { marginTop: -spacing.sm } });

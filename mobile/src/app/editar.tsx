import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useState, type ReactNode } from 'react';
import { Text, TextInput, View } from 'react-native';

import { Choice } from '@/components/form';
import { Stepper } from '@/components/stepper';
import { Alert, Button, Card, ConfirmButton, formatNumber, MacroRow, More, Muted, Row, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { dayLabel } from '@/domain/food-remove';
import { isFreeMeal } from '@/domain/free-meal';
import { DAYS, everyDay, type DayId, type FoodItem } from '@/domain/orbe-state';
import { amountOf, canEditQuantity, findFood, gramsOf, inputFor, parseAmount, stepGrams, unitOf, withGrams, type FoodTarget } from '@/domain/quantity';
import type { SwapOption } from '@/domain/swap-table';
import { canSwap, redMeatAfter, safeSwaps, swapNotice } from '@/domain/swaps';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function EditScreen() {
  const { day, mealId, index } = useLocalSearchParams<{ day: DayId; mealId: string; index: string }>();
  const target = { day, mealId, index: Number(index) };
  const { loading, snapshot } = useOrbe();
  const item = !loading && snapshot?.source === 'cloud' ? findFood(snapshot, target) : undefined;
  const meal = snapshot?.mealsByDay[day]?.find(({ id }) => id === mealId);
  if (item && meal && !isFreeMeal(meal)) {
    const swaps = <>
      <RemoveFood key={`tirar-${item.name}`} item={item} target={target} />
      {canSwap(item) ? <SwapList key={item.name} item={item} target={target} /> : null}
    </>;
    return canEditQuantity(item)
      ? <QuantityForm key={item.name} item={item} target={target}>{swaps}</QuantityForm>
      : <Screen title={canSwap(item) ? 'Trocar ou tirar' : 'Tirar alimento'} subtitle={item.name} onBack={close}>{swaps}</Screen>;
  }
  return (
    <Screen title="Editar alimento" onBack={close}>
      <WithSnapshot>
        {() => <StateCard text="Este alimento não pode ser editado aqui. Atualize os dados da nuvem em Mais e tente de novo." action="Voltar" onPress={close} />}
      </WithSnapshot>
    </Screen>
  );
}

function RemoveFood({ item, target }: { item: FoodItem; target: FoodTarget }) {
  const { removeFood } = useOrbe();
  const [error, setError] = useState<string | null>(null);
  const day = dayLabel(target.day);
  const remove = () => {
    try {
      removeFood(target);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível tirar.');
    }
  };
  return (
    <View>
      <ConfirmButton label="Tirar da dieta" explanation={`${item.name} sai desta refeição em toda ${day}. Se você já marcou que comeu hoje, ele também sai da conta de hoje. Dá para voltar na aba Dieta.`} confirm="Tirar alimento" onConfirm={remove} />
      <Alert>{error}</Alert>
    </View>
  );
}

function SwapList({ item, target }: { item: FoodItem; target: FoodTarget }) {
  const styles = useStyles();
  const { snapshot, swapFood } = useOrbe();
  const notice = snapshot && swapNotice(snapshot, item);
  const [scope, setScope] = useState('day');
  /** Troca da semana toda à espera de confirmação; `null` é a volta ao alimento original. */
  const [asking, setAsking] = useState<SwapOption | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const dayName = DAYS.find((entry) => entry.id === target.day)?.name.toLowerCase();
  const apply = (option: SwapOption | null) => {
    try {
      swapFood(target, option, scope === 'all');
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível trocar.');
    }
  };
  const choose = (option: SwapOption | null) => (scope === 'all' || (snapshot && option && redMeatAfter(snapshot, target, option, false)) ? setAsking(option) : apply(option));
  const red = snapshot && asking ? redMeatAfter(snapshot, target, asking, scope === 'all') : null;
  const confirmation = (
    <View style={styles.section}>
      <Muted>Trocar por {asking?.name ?? item.original?.name}{scope === 'all' ? ' em todos os dias da semana que têm este alimento?' : ' nesta refeição?'}</Muted>
      {red ? <Muted>A semana ficaria com {red} g de carne vermelha. A recomendação é não passar de 500 g.</Muted> : null}
      <Button label={scope === 'all' ? 'Trocar na semana toda' : 'Trocar mesmo assim'} onPress={() => apply(asking ?? null)} />
      <Button variant="quiet" label="Cancelar" onPress={() => setAsking(undefined)} />
    </View>
  );
  return (
    <Card title="Trocar por outro">
      <Choice required label="Onde trocar" options={[{ value: 'day', label: `Só esta refeição (${dayName})` }, { value: 'all', label: 'Semana toda' }]} value={scope} onChange={(value) => { setScope(value); setAsking(undefined); }} />
      <Alert>{error}</Alert>
      {item.original ? <Button variant="quiet" label={`Voltar para ${item.original.name}`} onPress={() => choose(null)} /> : null}
      {asking === null ? confirmation : null}
      <Muted>Ajustei as porções para chegar perto das mesmas calorias. Nas opções contadas por unidade, confira o número.</Muted>
      {notice ? <Muted>{notice}</Muted> : null}
      {(snapshot ? safeSwaps(snapshot, item, target.mealId) : []).filter((option) => option.name !== item.name).map((option) => (
        <Fragment key={option.name}>
          <Row
            label={option.name}
            detail={`${option.qty} · proteína ${formatNumber(option.p, 1)} g · carboidratos ${formatNumber(option.c, 1)} g · gorduras ${formatNumber(option.g, 1)} g`}
            value={`${formatNumber(option.kcal)} kcal`}
            hint={scope === 'all' ? 'Pede confirmação antes de trocar' : 'Troca o alimento'}
            onPress={() => choose(option)}
          />
          {asking?.name === option.name ? confirmation : null}
        </Fragment>
      ))}
    </Card>
  );
}

function QuantityForm({ item, target, children }: { item: FoodItem; target: FoodTarget; children: ReactNode }) {
  const styles = useStyles();
  const { setQuantity } = useOrbe();
  const [input, setInput] = useState(() => amountOf(item));
  const [error, setError] = useState<string | null>(null);
  const unit = unitOf(item);
  const dayName = DAYS.find((entry) => entry.id === target.day)?.name.toLowerCase();

  let preview = item;
  try {
    preview = withGrams(item, parseAmount(item, input));
  } catch {
    // Enquanto o número está incompleto, a prévia mostra a quantidade atual.
  }

  const change = (value: string) => {
    setInput(value);
    setError(null);
  };
  const move = (direction: 1 | -1) => change(inputFor(item, stepGrams(preview, direction)));

  const save = () => {
    try {
      setQuantity(target, input);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };

  return (
    <Screen
      title={item.name} subtitle={`Agora: ${item.quantity} · ${formatNumber(item.kcal)} kcal`} onBack={close}
      footer={<><Alert>{error}</Alert><Button label="Salvar quantidade" onPress={save} /></>}>
      <Card title="Quanto você come?">
        <Stepper label={item.name} value={gramsOf(preview) === 0 ? 'Não comer' : preview.quantity} canLess={stepGrams(preview, -1) !== gramsOf(preview)} onLess={() => move(-1)} onMore={() => move(1)} />
        <Text accessibilityLiveRegion="polite" style={[styles.big, styles.centered]}>{formatNumber(preview.kcal)} <Text style={styles.unit}>kcal</Text></Text>
        <Muted>{unit ? `Ou digite as unidades (cada uma conta como ${unit.grams} g)` : 'Ou digite os gramas'}</Muted>
        <TextInput
          accessibilityLabel={unit ? `Unidades de ${unit.label}` : 'Quantidade em gramas'}
          inputMode={unit ? 'numeric' : 'decimal'}
          maxLength={6}
          onChangeText={change}
          onSubmitEditing={save}
          selectTextOnFocus
          style={styles.input}
          value={input}
        />
        <Muted>Vale para {everyDay(dayName)}, e não só para hoje.</Muted>
        <More label="Ver proteína, carboidratos e gorduras"><MacroRow macros={preview} /></More>
      </Card>
      {children}
    </Screen>
  );
}

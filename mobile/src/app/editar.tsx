import { Choice } from '@/components/form';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Button, Card, formatNumber, MacroRow, Muted, Row, Screen, styles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { DAYS, type DayId, type FoodItem } from '@/domain/orbe-state';
import { amountOf, canEditQuantity, findFood, parseAmount, unitOf, withGrams, type FoodTarget } from '@/domain/quantity';
import type { SwapOption } from '@/domain/swap-table';
import { canSwap, swapOptionsOf } from '@/domain/swaps';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function EditScreen() {
  const { day, mealId, index } = useLocalSearchParams<{ day: DayId; mealId: string; index: string }>();
  const target = { day, mealId, index: Number(index) };
  return (
    <Screen title="Editar alimento" onBack={close}>
      <WithSnapshot>
        {(snapshot) => {
          const item = findFood(snapshot, target);
          if (snapshot.source === 'cloud' && item && (canEditQuantity(item) || canSwap(item))) {
            return (
              <>
                {canEditQuantity(item) ? <QuantityForm key={item.name} item={item} target={target} /> : null}
                {canSwap(item) ? <SwapList item={item} target={target} /> : null}
              </>
            );
          }
          return (
            <Card>
              <Muted>Este alimento não pode ser editado aqui. Atualize os dados da nuvem em Mais e tente de novo.</Muted>
              <Button variant="quiet" label="Voltar" onPress={close} />
            </Card>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

function SwapList({ item, target }: { item: FoodItem; target: FoodTarget }) {
  const { swapFood } = useOrbe();
  const [scope, setScope] = useState('day');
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
  return (
    <Card title="Trocar por">
      <Choice required label="Onde trocar" options={[{ value: 'day', label: `Só esta refeição (${dayName})` }, { value: 'all', label: 'Semana toda' }]} value={scope} onChange={setScope} />
      {swapOptionsOf(item).filter((option) => option.name !== item.name).map((option) => (
        <Pressable
          key={option.name}
          accessibilityRole="button"
          accessibilityLabel={`Trocar por ${option.name}, ${option.qty}, ${formatNumber(option.kcal)} quilocalorias`}
          onPress={() => apply(option)}
          style={({ pressed }) => [styles.section, pressed && styles.pressed]}>
          <Row
            label={option.name}
            detail={`${option.qty} · P ${formatNumber(option.p, 1)} · C ${formatNumber(option.c, 1)} · G ${formatNumber(option.g, 1)}`}
            value={`${formatNumber(option.kcal)} kcal`}
          />
        </Pressable>
      ))}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {item.original ? <Button variant="quiet" label={`Voltar para ${item.original.name}`} onPress={() => apply(null)} /> : null}
    </Card>
  );
}

function QuantityForm({ item, target }: { item: FoodItem; target: FoodTarget }) {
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

  const save = () => {
    try {
      setQuantity(target, input);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };

  return (
    <Card title={item.name}>
      <Muted>Agora: {item.quantity} · {formatNumber(item.kcal)} kcal</Muted>
      <TextInput
        accessibilityLabel={unit ? `Unidades de ${unit.label}` : 'Quantidade em gramas'}
        inputMode={unit ? 'numeric' : 'decimal'}
        maxLength={6}
        onChangeText={(value) => {
          setInput(value);
          setError(null);
        }}
        onSubmitEditing={save}
        selectTextOnFocus
        style={styles.input}
        value={input}
      />
      <Muted>{unit ? `Unidades (cada uma conta como ${unit.grams} g)` : 'Gramas'}</Muted>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <View>
        <Text style={styles.big}>{formatNumber(preview.kcal)} <Text style={styles.unit}>kcal</Text></Text>
        <Muted>com {preview.quantity}</Muted>
      </View>
      <MacroRow macros={preview} />
      <Muted>A mudança vale para a dieta de toda {dayName}, como no site, e não só para hoje.</Muted>
      <Button label="Salvar" onPress={save} />
      <Button variant="quiet" label="Cancelar" onPress={close} />
    </Card>
  );
}

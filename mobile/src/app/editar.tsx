import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { Button, Card, formatNumber, MacroRow, Muted, Screen, styles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { DAYS, type DayId, type FoodItem } from '@/domain/orbe-state';
import { amountOf, canEditQuantity, findFood, parseAmount, unitOf, withGrams, type FoodTarget } from '@/domain/quantity';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function EditScreen() {
  const { day, mealId, index } = useLocalSearchParams<{ day: DayId; mealId: string; index: string }>();
  const target = { day, mealId, index: Number(index) };
  return (
    <Screen title="Editar quantidade">
      <WithSnapshot>
        {(snapshot) => {
          const item = findFood(snapshot, target);
          if (snapshot.source === 'cloud' && item && canEditQuantity(item)) return <QuantityForm key={item.name} item={item} target={target} />;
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
        autoFocus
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

import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { MultiChoice } from '@/components/form';
import { Alert, Button, Card, ConfirmButton, More, Muted, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { readShopping, writeShopping } from '@/data/snapshot-storage';
import { DAYS, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';
import { freeMealsNotice, markOf, shoppingList, shoppingText, type ShoppingItem } from '@/domain/shopping';
import { useColors } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));

async function readMarks(): Promise<string[]> {
  const content = await readShopping();
  const saved: unknown = content ? JSON.parse(content) : [];
  return Array.isArray(saved) ? saved.filter((mark) => typeof mark === 'string') : [];
}

export default function ShoppingScreen() {
  const { loading, snapshot } = useOrbe();
  if (!loading && snapshot) return <Shopping snapshot={snapshot} />;
  return (
    <Screen title="Lista de compras" subtitle="O que a dieta da semana pede" onBack={close}>
      <WithSnapshot>{() => null}</WithSnapshot>
    </Screen>
  );
}

function Shopping({ snapshot }: { snapshot: OrbeSnapshot }) {
  const colors = useColors();
  const styles = useStyles();
  const [days, setDays] = useState<string[]>(() => DAYS.map(({ id }) => id));
  const [bought, setBought] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copy, setCopy] = useState<string | null>(null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    readMarks()
      .catch(() => [] as string[])
      .then((marks) => active && setBought(new Set(marks)));
    return () => {
      active = false;
    };
  }, []);

  const chosen = days as DayId[];
  const list = shoppingList(snapshot, chosen);
  const items = list.sections.flatMap((section) => section.items);
  const done = items.filter((item) => bought?.has(markOf(item))).length;

  function save(next: Set<string>) {
    setBought(next);
    // Em ordem, para um toque rápido não ser gravado por cima do seguinte.
    writes.current = writes.current
      .then(() => writeShopping(JSON.stringify([...next])))
      .catch(() => setError('Não foi possível guardar as marcações neste aparelho.'));
  }

  function toggle(item: ShoppingItem) {
    // Antes de ler o que estava guardado, um toque apagaria as marcações anteriores.
    if (!bought) return;
    const next = new Set(bought);
    if (!next.delete(markOf(item))) next.add(markOf(item));
    setCopy(null);
    save(next);
  }

  async function share() {
    const message = shoppingText(list, chosen, bought ?? new Set());
    setError(null);
    setCopy(null);
    try {
      await Share.share({ message });
    } catch (cause) {
      // Fechar a janela de compartilhar no navegador não é erro.
      if (cause instanceof Error && cause.name === 'AbortError') return;
      setError('Não dá para compartilhar por aqui. Selecione e copie o texto abaixo.');
      setCopy(message);
    }
  }

  const missing = [
    list.freeMeals ? freeMealsNotice(list.freeMeals) : null,
    list.emptyDays.length ? `Sem dieta: ${DAYS.filter(({ id }) => list.emptyDays.includes(id)).map(({ name }) => name).join(', ')}.` : null,
    items.some((item) => item.unknown) && snapshot.source !== 'cloud' ? 'Para completar as quantidades, busque os dados da nuvem em Mais.' : null,
  ].filter((notice) => notice !== null);

  return (
    <Screen
      title="Lista de compras"
      subtitle={days.length === DAYS.length ? 'Para a semana toda' : DAYS.filter(({ id }) => days.includes(id)).map(({ short }) => short).join(', ') || 'Nenhum dia escolhido'}
      onBack={close}
      footer={items.length ? (
        <>
          <Text style={styles.body}>{done === items.length ? 'Tudo comprado' : `${done} de ${items.length} já comprados`}</Text>
          <View style={styles.barTrack}><View style={[styles.barFill, { backgroundColor: colors.progress, width: `${(done / items.length) * 100}%` }]} /></View>
          <Alert>{error}</Alert>
          {items.length > done ? <Button icon={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }} label="Compartilhar o que falta" onPress={share} /> : null}
        </>
      ) : null}>
      {copy ? <Card title="Copie o texto"><Text selectable style={styles.body}>{copy}</Text></Card> : null}
      {items.length ? <Muted>Os pesos são do alimento pronto. Ao lado, quanto comprar cru: é aproximado, porque muda com o preparo.</Muted>
        : <StateCard text={days.length ? 'Não há alimentos nos dias escolhidos.' : 'Escolha ao menos um dia.'} />}
      {list.sections.map((section) => (
        <Card key={section.id} title={section.title}>
          {section.items.map((item) => <Item key={item.id} item={item} checked={bought?.has(markOf(item)) ?? false} onPress={() => toggle(item)} />)}
        </Card>
      ))}
      {missing.length ? <Card title="Fora da lista">{missing.map((notice) => <Muted key={notice}>{notice}</Muted>)}</Card> : null}
      <More label="Escolher os dias da compra">
        <MultiChoice label="Dias" options={DAYS.map(({ id, short }) => ({ value: id, label: short }))} values={days}
          onChange={(values) => { setDays(values); setCopy(null); }} />
      </More>
      {bought?.size ? (
        <ConfirmButton label="Limpar marcações" explanation="Tudo volta a aparecer como não comprado. As marcações ficam só neste aparelho." confirm="Limpar" onConfirm={() => { setCopy(null); save(new Set()); }} />
      ) : null}
    </Screen>
  );
}

function Item({ item, checked, onPress }: { item: ShoppingItem; checked: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${item.name}, ${item.amount}${item.raw ? `, comprar ${item.raw}` : ''}`}
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={onPress}
      style={({ pressed }) => [styles.row, styles.checkRow, pressed && styles.pressed]}>
      <View style={[styles.check, checked && styles.checkOn]}>{checked ? <Text style={styles.checkMark}>✓</Text> : null}</View>
      <View style={styles.rowLabel}>
        <Text style={[styles.body, checked && local.struck]}>{item.name}</Text>
        <Text style={[styles.small, checked && local.struck]}>{item.amount}{item.raw ? ` pronto · compre ${item.raw}` : ''}</Text>
      </View>
    </Pressable>
  );
}

const local = StyleSheet.create({
  struck: { textDecorationLine: 'line-through', opacity: 0.55 },
});

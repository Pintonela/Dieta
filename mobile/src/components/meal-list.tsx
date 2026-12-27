/** Refeições de hoje em poucas linhas. A escolha de encolher fica guardada no aparelho. */
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { SymbolView } from '@/components/symbol';
import { Card, Row, useStyles } from '@/components/ui';
import { keepShortMeals, readShortMeals } from '@/data/snapshot-storage';
import { useColors } from '@/theme';

export function useShortMeals() {
  const [short, setShort] = useState(false);
  useEffect(() => {
    let active = true;
    readShortMeals().then((value) => { if (active) setShort(value); }, () => {});
    return () => { active = false; };
  }, []);
  const change = (value: boolean) => {
    setShort(value);
    keepShortMeals(value).catch(() => {});
  };
  return [short, change] as const;
}

export type MealLine = { id: string; title: string; value: string; done: boolean };
export function MealList({ short, onShort, lines, opened, onOpen }: { short: boolean; onShort: (value: boolean) => void; lines: MealLine[]; opened: string | null; onOpen: (id: string | null) => void }) {
  const styles = useStyles();
  const colors = useColors();
  const done = lines.filter((line) => line.done).length;
  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityLabel={short ? 'Abrir todas as refeições de hoje' : 'Encolher as refeições de hoje'} accessibilityState={{ expanded: !short }} aria-expanded={!short}
        onPress={() => { onShort(!short); onOpen(null); }} style={({ pressed }) => [styles.checkRow, styles.pressRow, pressed && styles.pressed]}>
        <View style={styles.rowLabel}>
          <Text style={styles.cardTitle}>Refeições de hoje</Text>
          <Text style={styles.small}>{done} de {lines.length} com registro</Text>
        </View>
        <Text style={styles.linkLabel}>{short ? 'Abrir' : 'Encolher'}</Text>
        <SymbolView name={short ? { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' } : { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }} tintColor={colors.purpleBright} size={28} />
      </Pressable>
      {short ? lines.map((line) => (
        <Row key={line.id} strong={opened === line.id} label={`${line.done ? '✓ ' : ''}${line.title}`} value={line.value} hint={opened === line.id ? 'Fecha esta refeição' : 'Abre só esta refeição'} onPress={() => onOpen(opened === line.id ? null : line.id)} />
      )) : null}
    </Card>
  );
}

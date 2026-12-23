import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TrendChart } from '@/components/trend-chart';
import { Button, Card, formatNumber, Muted, Row, Screen, styles, SyncStatus, WithSnapshot } from '@/components/ui';
import { formatDate } from '@/domain/orbe-state';
import { changeOf, seriesOf, type Metric } from '@/domain/progress';
import { colors, radius, spacing } from '@/theme';

const METRICS: { id: Metric; label: string; unit: string }[] = [
  { id: 'weight', label: 'Peso', unit: 'kg' },
  { id: 'bodyFat', label: 'Gordura', unit: '%' },
  { id: 'waist', label: 'Cintura', unit: 'cm' },
];

const show = (value: number | null, unit: string) => (value === null ? '—' : `${formatNumber(value, 1)} ${unit}`);

export default function ProgressScreen() {
  const [selected, setSelected] = useState<Metric>('weight');
  const metric = METRICS.find((entry) => entry.id === selected) ?? METRICS[0];
  return (
    <Screen title="Evolução" subtitle="Avaliações e medidas">
      <WithSnapshot>
        {({ measurements, source }) => {
          const add = source === 'cloud' ? <Button label="Nova avaliação" onPress={() => router.push('/avaliar')} /> : null;
          if (!measurements.length) return <Card><Muted>Nenhuma avaliação registrada ainda.</Muted>{add}</Card>;
          const [latest] = measurements;
          const points = seriesOf(measurements, selected);
          const change = changeOf(measurements, selected);
          return (
            <>
              <Card>
                <Muted>Última avaliação · {formatDate(latest.date)}</Muted>
                <View style={local.tabs}>
                  {METRICS.map((entry) => (
                    <Pressable
                      key={entry.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${entry.label}: ${latest[entry.id] === null ? 'não medido' : show(latest[entry.id], entry.unit)}`}
                      accessibilityState={{ selected: entry.id === selected }}
                      onPress={() => setSelected(entry.id)}
                      style={({ pressed }) => [local.tab, entry.id === selected && local.tabOn, pressed && styles.pressed]}>
                      <Text style={styles.small}>{entry.label}</Text>
                      <Text style={local.number}>{latest[entry.id] === null ? '—' : formatNumber(latest[entry.id] as number, 1)}</Text>
                      <Text style={styles.small}>{entry.unit}</Text>
                    </Pressable>
                  ))}
                </View>
                {change ? (
                  <Text style={styles.body}>
                    {Math.abs(change.difference) < 0.05 ? 'Igual a' : `${change.difference > 0 ? '+' : '−'}${show(Math.abs(change.difference), selected === 'bodyFat' ? 'pontos' : metric.unit)} desde`} {formatDate(change.since)}
                  </Text>
                ) : null}
                {add}
                {add ? <SyncStatus /> : null}
              </Card>
              <Card title={metric.label}>
                {points.length > 1
                  ? <TrendChart key={selected} points={points} unit={metric.unit} label={metric.label} />
                  : <Muted>{points.length ? 'O gráfico aparece a partir da segunda avaliação com esta medida.' : 'Nenhuma avaliação tem esta medida.'}</Muted>}
              </Card>
              <Card title="Histórico">
                {measurements.map((entry, index) => (
                  <Row
                    key={`${entry.id}-${index}`}
                    label={formatDate(entry.date)}
                    detail={`Gordura ${show(entry.bodyFat, '%')} · Cintura ${show(entry.waist, 'cm')}`}
                    value={show(entry.weight, 'kg')}
                  />
                ))}
              </Card>
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

const local = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: spacing.sm },
  tab: { flex: 1, minHeight: 88, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.surface, padding: spacing.sm },
  tabOn: { borderColor: colors.goldSoft },
  number: { color: colors.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
});

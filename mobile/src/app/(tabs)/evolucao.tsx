import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TrendChart } from '@/components/trend-chart';
import { Alert, Button, Card, ConfirmButton, formatNumber, Muted, Row, Screen, styles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate, type Measurement, type OrbeSnapshot } from '@/domain/orbe-state';
import { lowDietWarning, missingBasis, missingReason, project } from '@/domain/projection';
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
        {(snapshot) => {
          const { measurements, source } = snapshot;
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
              <Card><Row label="Resumo da semana" detail="Dieta, cargas e medidas em uma tela" value="" onPress={() => router.push('/resumo')} />
              <Row label="Relatório em PDF" detail="Para levar ao nutricionista ou médico" value="" onPress={() => router.push('/relatorio')} /></Card>
              <GoalCard snapshot={snapshot} />
              <Card title={metric.label}>
                {points.length > 1
                  ? <TrendChart key={selected} points={points} unit={metric.unit} label={metric.label} />
                  : <Muted>{points.length ? 'O gráfico aparece a partir da segunda avaliação com esta medida.' : 'Nenhuma avaliação tem esta medida.'}</Muted>}
              </Card>
              <Card title="Histórico">
                {measurements.map((entry, index) => <HistoryRow key={`${entry.id}-${index}`} entry={entry} editable={source === 'cloud'} />)}
              </Card>
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

function GoalCard({ snapshot }: { snapshot: OrbeSnapshot }) {
  const goal = project(snapshot);
  if (!goal) return <Card title="Sua meta"><Muted>{missingBasis(snapshot)}</Muted></Card>;
  return (
    <Card title={`Meta de ${formatNumber(goal.targetBf, 1)}% de gordura`}>
      <View>
        <Text style={styles.big}>
          {goal.fatToLose <= 0 ? 'Atingida' : goal.weeks === null ? 'Sem previsão' : goal.weeks}
          {goal.fatToLose > 0 && goal.weeks !== null ? <Text style={styles.unit}> {goal.weeks === 1 ? 'semana' : 'semanas'}</Text> : null}
        </Text>
        <Muted>
          {goal.fatToLose <= 0 ? `Pela avaliação de ${formatDate(goal.basis.date)}.`
            : missingReason(goal) ?? `Faltam ${formatNumber(goal.fatToLose, 1)} kg de gordura, se a dieta planejada for seguida. Pela avaliação de ${formatDate(goal.basis.date)}.`}
        </Muted>
      </View>
      <Alert>{lowDietWarning(snapshot)}</Alert>
      <Button variant="quiet" label="Ver a conta e mudar a meta" onPress={() => router.push('/meta')} />
    </Card>
  );
}

function HistoryRow({ entry, editable }: { entry: Measurement; editable: boolean }) {
  const { deleteAssessment } = useOrbe();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = () => {
    try {
      deleteAssessment(entry.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível excluir.');
    }
  };
  return (
    <>
      <Row
        label={formatDate(entry.date)}
        detail={`Gordura ${show(entry.bodyFat, '%')} · Cintura ${show(entry.waist, 'cm')}`}
        value={show(entry.weight, 'kg')}
        hint={open ? 'Fecha os detalhes' : 'Abre os detalhes'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View style={styles.section}>
          {entry.method ? <Row label="Método" value={entry.method} /> : null}
          <Row label="Massa magra" value={show(entry.leanMass ?? null, 'kg')} />
          <Row label="Massa de gordura" value={show(entry.fatMass ?? null, 'kg')} />
          <Row label="Gasto diário estimado" detail={entry.tmb ? `Metabolismo basal de ${formatNumber(entry.tmb)} kcal` : undefined} value={entry.get ? `${formatNumber(entry.get)} kcal` : '—'} />
          {editable ? (
            <ConfirmButton label="Excluir avaliação" confirm="Excluir de vez" onConfirm={remove}
              explanation={`A avaliação de ${formatDate(entry.date)} sai do app e do site, com todas as medidas. Não dá para desfazer.`} />
          ) : null}
          <Alert>{error}</Alert>
        </View>
      ) : null}
    </>
  );
}

const local = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: spacing.sm },
  tab: { flex: 1, minHeight: 88, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.surface, padding: spacing.sm },
  tabOn: { borderColor: colors.goldSoft },
  number: { color: colors.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
});

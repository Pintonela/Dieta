import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { AchievementTile } from '@/components/achievement-news';
import { WeightCard } from '@/components/weight-card';
import { TrendChart } from '@/components/trend-chart';
import { Alert, Button, Card, ConfirmButton, formatNumber, MenuTile, More, Muted, Row, Screen, StateCard, useStyles, SyncStatus, WithSnapshot } from '@/components/ui';
import { healthSupported } from '@/data/health';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate, type Measurement, type OrbeSnapshot } from '@/domain/orbe-state';
import { lowDietWarning, missingBasis, missingReason, project } from '@/domain/projection';
import { recompositionOf } from '@/domain/recomposition';
import { changeOf, seriesOf, type Metric } from '@/domain/progress';
import { themed, radius, spacing } from '@/theme';

const METRICS: { id: Metric; label: string; unit: string }[] = [
  { id: 'weight', label: 'Peso', unit: 'kg' },
  { id: 'bodyFat', label: 'Gordura', unit: '%' },
  { id: 'waist', label: 'Cintura', unit: 'cm' },
];

/** Quantas avaliações aparecem antes de "Ver todas". */
const RECENT = 3;

const show = (value: number | null, unit: string) => (value === null ? '—' : `${formatNumber(value, 1)} ${unit}`);

export default function ProgressScreen() {
  const styles = useStyles();
  const local = useLocal();
  const [selected, setSelected] = useState<Metric>('weight');
  const metric = METRICS.find((entry) => entry.id === selected) ?? METRICS[0];
  return (
    <Screen scene="grafico" title="Evolução" subtitle="Como seu corpo está mudando">
      <WithSnapshot>
        {(snapshot) => {
          const { measurements, source } = snapshot;
          const editable = source === 'cloud';
          const add = () => router.push('/avaliar');
          const row = (entry: Measurement, index: number) => <HistoryRow key={`${entry.id}-${index}`} entry={entry} editable={editable} />;
          if (!measurements.length) {
            return (
              <>
                <StateCard text="Nenhuma avaliação registrada ainda."
                  action={editable ? 'Nova avaliação' : undefined} onPress={add} />
                <WeightCard snapshot={snapshot} />
              </>
            );
          }
          const [latest] = measurements;
          const points = seriesOf(measurements, selected);
          const change = changeOf(measurements, selected);
          return (
            <>
              {editable ? <Button icon={{ ios: 'plus', android: 'add', web: 'add' }} label="Nova avaliação" onPress={add} /> : null}
              {editable ? <SyncStatus /> : null}
              <Card title="Última avaliação" help="Toque em peso, gordura ou cintura para ver o gráfico dessa medida.">
                <Muted>Feita em {formatDate(latest.date)}</Muted>
                <View style={local.tabs}>
                  {METRICS.map((entry) => (
                    <Pressable
                      key={entry.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`${entry.label}: ${latest[entry.id] === null ? 'não medido' : show(latest[entry.id], entry.unit)}`}
                      accessibilityState={{ checked: entry.id === selected }}
                      aria-checked={entry.id === selected}
                      onPress={() => setSelected(entry.id)}
                      style={({ pressed }) => [local.tab, entry.id === selected && local.tabOn, pressed && styles.pressed]}>
                      <Text maxFontSizeMultiplier={1.1} style={styles.small}>{entry.label}</Text>
                      <Text maxFontSizeMultiplier={1.3} style={local.number}>{latest[entry.id] === null ? '—' : formatNumber(latest[entry.id] as number, 1)}</Text>
                      <Text style={styles.small}>{entry.unit}</Text>
                    </Pressable>
                  ))}
                </View>
                {change ? (
                  <Text style={styles.body}>
                    {metric.label}: {Math.abs(change.difference) < 0.05 ? 'igual a' : `${change.difference > 0 ? '+' : '−'}${show(Math.abs(change.difference), selected === 'bodyFat' ? 'pontos' : metric.unit)} desde`} {formatDate(change.since)}
                  </Text>
                ) : null}
                {points.length > 1
                  ? <TrendChart key={selected} points={points} unit={metric.unit} label={metric.label} />
                  : <Muted>{points.length ? 'O gráfico aparece a partir da segunda avaliação com esta medida.' : 'Nenhuma avaliação tem esta medida.'}</Muted>}
              </Card>
              <AchievementTile />
              {healthSupported ? <MenuTile icon={{ ios: 'applewatch', android: 'watch', web: 'watch' }} label="Energia, sono e passos" detail="Do relógio, por dia, semana e mês" onPress={() => router.push('/relogio')} /> : null}
              {editable ? <MenuTile icon={{ ios: 'photo', android: 'photo_library', web: 'photo_library' }} label="Minhas fotos" detail="Compare o começo com agora" onPress={() => router.push('/fotos')} /> : null}
              <WeightCard snapshot={snapshot} />
              <BodyChange snapshot={snapshot} />
              <GoalTile snapshot={snapshot} />
              <MenuTile icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} label="Resumo da semana" detail="Dieta, treino e corpo em uma tela" onPress={() => router.push('/resumo')} />
              <MenuTile icon={{ ios: 'doc.text', android: 'description', web: 'description' }} label="Relatório em PDF" detail="Para levar ao nutricionista ou médico" onPress={() => router.push('/relatorio')} />
              <Card title="Histórico" help="Toque em uma avaliação para ver tudo. Massa magra é o peso do corpo sem a gordura: músculos, ossos, órgãos e água. Metabolismo basal é a energia que o corpo gasta por dia mesmo parado, só para funcionar.">
                {measurements.slice(0, RECENT).map(row)}
                {measurements.length > RECENT ? <More label={`Ver todas (${measurements.length})`}>{measurements.slice(RECENT).map((entry, index) => row(entry, index + RECENT))}</More> : null}
              </Card>
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

/** Gordura e músculo mudam sem a balança mostrar: aqui os números aparecem juntos. */
function BodyChange({ snapshot }: { snapshot: OrbeSnapshot }) {
  const styles = useStyles();
  const body = recompositionOf(snapshot);
  if (!body) return null;
  const { weight, percent, intake, waist, ratio, lean, text } = body;
  const since = (entry: { change: number | null; since: string | null }, unit: string) => (entry.change === null || !entry.since ? 'Aparece a mudança na próxima avaliação' : `${Math.abs(entry.change) < 0.05 ? 'Igual a' : `${entry.change > 0 ? '+' : '−'}${show(Math.abs(entry.change), unit)} desde`} ${formatDate(entry.since)}`);
  return (
    <Card title="Recomposição" help="O peso médio de 7 dias tira o vaivém da água. A massa magra pela altura (FFMI) mostra se o músculo está sendo mantido. A cintura dividida pela altura fala da gordura da barriga: abaixo de 0,50 é a referência para adultos. As contas usam as suas pesagens e avaliações.">
      <Text style={styles.body}>{text}</Text>
      {weight === null ? null : <Row label="Peso médio" detail="Últimos 7 dias" value={show(weight, 'kg')} />}
      {percent === null ? null : <Row label="Ritmo do peso" detail="Por semana, nas últimas 4" value={`${percent > 0 ? '+' : percent < 0 ? '−' : ''}${formatNumber(Math.abs(percent), 1)}%`} />}
      {intake === null ? null : <Row label="Comida por dia" detail="Média dos dias concluídos na semana" value={`${formatNumber(intake)} kcal`} />}
      {waist ? <Row label="Cintura" detail={since(waist, 'cm')} value={show(waist.value, 'cm')} /> : null}
      {ratio === null ? null : <Row label="Cintura pela altura" detail="Referência: abaixo de 0,50" value={formatNumber(ratio, 2)} />}
      {lean ? <Row label="Massa magra pela altura" detail={since(lean, 'kg/m²')} value={`${formatNumber(lean.value, 1)} kg/m²`} /> : null}
    </Card>
  );
}

function GoalTile({ snapshot }: { snapshot: OrbeSnapshot }) {
  const goal = project(snapshot);
  // O aviso não depende da meta: vale também para quem não informou a gordura.
  const warning = lowDietWarning(snapshot);
  const from = goal ? `Pela avaliação de ${formatDate(goal.basis.date)}.` : '';
  const detail = !goal ? missingBasis(snapshot)
    : goal.fatToLose <= 0 ? `Meta atingida. ${from}`
    : `Faltam ${formatNumber(goal.fatToLose, 1)} kg de gordura. ${missingReason(goal) ?? `Cerca de ${goal.weeks} ${goal.weeks === 1 ? 'semana' : 'semanas'}, se você seguir a dieta.`} ${from}`;
  return (
    <>
      <MenuTile icon={{ ios: 'flag', android: 'flag', web: 'flag' }} label={goal ? `Sua meta: ${formatNumber(goal.targetBf, 1)}% de gordura` : 'Sua meta'} detail={detail} onPress={() => router.push('/meta')} />
      {warning ? <Card><Alert>{warning}</Alert></Card> : null}
    </>
  );
}

function HistoryRow({ entry, editable }: { entry: Measurement; editable: boolean }) {
  const styles = useStyles();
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

const useLocal = themed((colors) => ({
  tabs: { flexDirection: 'row', gap: spacing.sm },
  tab: { flex: 1, minHeight: 88, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.surface, padding: spacing.sm },
  tabOn: { borderColor: colors.goldSoft },
  number: { color: colors.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
}));

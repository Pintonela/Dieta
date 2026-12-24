import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Alert, Button, Card, formatNumber, Muted, Row, Screen, styles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate } from '@/domain/orbe-state';
import { useTrainingSince } from '@/data/training-history';
import { consistencyOf, type Consistency } from '@/domain/consistency';
import type { Metric } from '@/domain/progress';
import { summarizeWeek, type DietDay, type WeekSummary } from '@/domain/week-summary';
import { describeSet } from '@/domain/workouts';
import { colors, spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const shortDate = (key: string) => formatDate(key).slice(0, 5);

export default function SummaryScreen() {
  const { trainingStatus, refreshTraining } = useOrbe();
  // Oito semanas de consistência, com um dia de folga.
  const training = useTrainingSince(57);
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    setNow(new Date());
    refreshTraining();
  }, [refreshTraining]));
  return (
    <Screen title="Resumo da semana" subtitle="Dieta, treinos e medidas dos últimos 7 dias" onBack={close}>
      <WithSnapshot>
        {(snapshot) => {
          const summary = summarizeWeek(snapshot, training, now);
          return (
            <>
              <Card title={`${shortDate(summary.start)} a ${shortDate(summary.end)}`}>
                {summary.highlights.map((note, index) => <Text key={note} style={index ? styles.muted : styles.body}>{note}</Text>)}
              </Card>
              <Diet diet={summary.diet} />
              <Training summary={summary} status={trainingStatus} cloud={snapshot.source === 'cloud'} />
              {training ? <Weeks consistency={consistencyOf(training, snapshot.measurements[0], now)} /> : null}
              <Measures measures={summary.measures} />
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

const STATUS: Record<DietDay['status'], string> = { full: 'registrado por inteiro', part: 'registrado em parte', none: 'sem registro', empty: 'sem dieta' };

function Diet({ diet: { days, full, average } }: { diet: WeekSummary['diet'] }) {
  return (
    <Card title="Dieta">
      {average ? <Text style={styles.big}>{formatNumber((average.eaten.kcal / average.planned.kcal) * 100)}% <Text style={styles.unit}>das calorias do plano</Text></Text> : null}
      <View style={local.days}>
        {days.map((entry) => {
          const share = entry.planned.kcal ? entry.eaten.kcal / entry.planned.kcal : 0;
          const seen = !entry.open && (entry.status === 'full' || entry.status === 'part');
          return (
            <View key={entry.key} accessible style={local.day}
              accessibilityLabel={`${entry.name}${entry.today ? ', hoje' : ''}: ${STATUS[entry.status]}${entry.open ? ', com refeição livre de calorias desconhecidas' : ''}${seen ? `, ${formatNumber(entry.eaten.kcal)} de ${formatNumber(entry.planned.kcal)} quilocalorias` : ''}`}>
              <View style={[local.track, !seen && local.trackEmpty]}>
                {seen ? <View style={[local.fill, entry.status === 'part' && local.fillPart, { height: `${Math.min(100, share * 100)}%` }]} /> : null}
              </View>
              <Text maxFontSizeMultiplier={1.3} style={[styles.small, entry.today && local.today]}>{entry.short}</Text>
              <Text maxFontSizeMultiplier={1.3} style={styles.small}>{seen ? `${formatNumber(share * 100)}%` : entry.open ? 'livre' : '—'}</Text>
            </View>
          );
        })}
      </View>
      <Muted>Dourado: dia registrado por inteiro. Roxo: falta registrar. Vazio: sem registro.</Muted>
      {average ? (
        <>
          <Row label="Calorias por dia" detail={`Plano de ${formatNumber(average.planned.kcal)} kcal`} value={`${formatNumber(average.eaten.kcal)} kcal`} />
          <Row label="Proteína por dia" detail={`Plano de ${formatNumber(average.planned.protein)} g`} value={`${formatNumber(average.eaten.protein)} g`} />
          <Muted>{full === 1 ? 'Conta de 1 dia registrado' : `Média de ${full} dias registrados`} por inteiro. Os outros ficam fora: o que não foi marcado pode ter sido comido.</Muted>
        </>
      ) : <Muted>A média aparece quando você registrar um dia inteiro.</Muted>}
    </Card>
  );
}

const TRENDS = { up: 'Subiu', same: 'Igual', down: 'Caiu' };

function Training({ summary: { training, loads }, status, cloud }: { summary: WeekSummary; status: string; cloud: boolean }) {
  const [all, setAll] = useState(false);
  if (!training) {
    return (
      <Card title="Treinos">
        <Muted>{!cloud ? 'Busque os dados da nuvem em Mais para ver os treinos do Hevy.' : status === 'loading' ? 'Buscando seus treinos do Hevy…' : 'Ainda não consegui ler seus treinos do Hevy.'}</Muted>
        {cloud && status !== 'loading' ? <Button variant="quiet" label="Abrir Treinos" onPress={() => router.push('/treinos')} /> : null}
      </Card>
    );
  }
  const order = { up: 0, down: 1, same: 2 };
  const sorted = [...loads].sort((a, b) => order[a.trend] - order[b.trend]);
  return (
    <Card title="Treinos">
      {training.known ? <Text style={styles.big}>{training.trainedDays} <Text style={styles.unit}>{training.planned ? `de ${training.planned} dias planejados` : training.trainedDays === 1 ? 'dia com treino' : 'dias com treino'}</Text></Text> : null}
      {training.staleSince ? <Alert>{`Treinos lidos do Hevy até ${formatDate(training.staleSince)}. Os feitos depois ainda não aparecem.`}</Alert> : null}
      <Row label="Séries na semana" value={training.sets === null || !training.known ? '—' : formatNumber(training.sets)} />
      {training.complete || training.staleSince ? null : <Muted>Pode haver treinos desta semana que ainda não foram lidos.</Muted>}
      {sorted.length ? (
        <>
          <Muted>Maior carga da semana, comparada com a última vez antes dela:</Muted>
          {(all ? sorted : sorted.slice(0, 5)).map((load) => (
            <Row key={load.id} label={load.title} detail={`${TRENDS[load.trend]} · antes ${describeSet(load.before)}, em ${shortDate(load.since)}`} value={describeSet(load.now) ?? '—'} />
          ))}
          {sorted.length > 5 ? <Button variant="quiet" label={all ? 'Mostrar menos' : `Ver os ${sorted.length} exercícios`} onPress={() => setAll(!all)} /> : null}
        </>
      ) : <Muted>{training.sessions ? 'Nenhum exercício com carga desta semana tem uma vez anterior para comparar.' : training.staleSince ? 'Nenhum treino lido desta semana.' : 'Nenhum treino nesta semana.'}</Muted>}
    </Card>
  );
}

/** Uma coluna por semana; a linha do objetivo fica no texto, para não depender só da cor. */
function Weeks({ consistency }: { consistency: Consistency | null }) {
  if (!consistency) return null;
  const { weeks, goal, chosen, metWeeks, knownWeeks, streak } = consistency;
  const top = Math.max(goal, ...weeks.map(({ days }) => days ?? 0));
  return (
    <Card title="Consistência">
      {streak === null ? <Muted>As semanas mais recentes ainda não foram lidas do Hevy, então não dá para contar a sequência.</Muted>
        : <Text style={styles.big}>{streak} <Text style={styles.unit}>{streak === 1 ? 'semana seguida na meta' : 'semanas seguidas na meta'}</Text></Text>}
      <View style={local.days}>
        {weeks.map(({ start, days, current, met }) => (
          <View key={start} accessible style={local.day}
            accessibilityLabel={`Semana de ${shortDate(start)}${current ? ', em andamento' : ''}: ${days === null ? 'sem histórico' : `${days} ${days === 1 ? 'dia' : 'dias'} de treino`}`}>
            <View style={[local.track, days === null && local.trackEmpty]}>
              {days ? <View style={[local.fill, !met && local.fillPart, { height: `${(days / top) * 100}%` }]} /> : null}
            </View>
            <Text maxFontSizeMultiplier={1.2} style={[styles.small, current && local.today]}>{days ?? '—'}</Text>
          </View>
        ))}
      </View>
      <Muted>Dias de treino em cada uma das últimas {weeks.length} semanas. Dourado: meta cumprida. A última coluna é a semana atual.</Muted>
      <Muted>
        Meta de {goal} dias por semana, {chosen ? 'pelos dias que você marcou na avaliação' : 'a referência do ORBE, porque a avaliação não diz seus dias'}.{knownWeeks ? ` Cumprida em ${metWeeks} de ${knownWeeks} ${knownWeeks === 1 ? 'semana' : 'semanas'}.` : ''}
      </Muted>
    </Card>
  );
}

const METRICS: Record<Metric, { label: string; unit: string; change: string }> = {
  weight: { label: 'Peso', unit: 'kg', change: 'kg' }, bodyFat: { label: 'Gordura', unit: '%', change: 'pontos' }, waist: { label: 'Cintura', unit: 'cm', change: 'cm' },
};

function Measures({ measures }: { measures: WeekSummary['measures'] }) {
  if (!measures) return <Card title="Medidas"><Muted>Nenhuma avaliação registrada ainda.</Muted><Button variant="quiet" label="Fazer avaliação" onPress={() => router.push('/avaliar')} /></Card>;
  return (
    <Card title="Medidas">
      <Muted>{measures.inWeek ? `Avaliação de ${formatDate(measures.date)}.` : `Nenhuma avaliação nesta semana. A última é de ${formatDate(measures.date)}, há ${measures.age} dias.`}</Muted>
      {measures.items.map(({ metric, value, change }) => {
        const { label, unit, change: changeUnit } = METRICS[metric];
        const detail = !change ? undefined : Math.abs(change.difference) < 0.05 ? `Igual a ${formatDate(change.since)}`
          : `${change.difference > 0 ? '+' : '−'}${formatNumber(Math.abs(change.difference), 1)} ${changeUnit} desde ${formatDate(change.since)}`;
        return <Row key={metric} label={label} detail={detail} value={value === null ? 'Não medido' : `${formatNumber(value, 1)} ${unit}`} />;
      })}
      <Button variant="quiet" label="Ver evolução" onPress={() => router.push('/evolucao')} />
    </Card>
  );
}

const local = StyleSheet.create({
  days: { flexDirection: 'row', gap: spacing.xs },
  day: { flex: 1, alignItems: 'center', gap: spacing.xs },
  track: { width: 20, height: 96, justifyContent: 'flex-end', borderRadius: 6, overflow: 'hidden', backgroundColor: colors.track },
  trackEmpty: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  fill: { width: '100%', borderRadius: 6, backgroundColor: colors.goldSoft },
  fillPart: { backgroundColor: colors.purple },
  today: { color: colors.text, fontWeight: '700' },
});

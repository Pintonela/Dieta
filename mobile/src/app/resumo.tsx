import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { Alert, Button, Card, formatNumber, More, Muted, Row, Screen, useStyles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate } from '@/domain/orbe-state';
import { useTrainingSince } from '@/data/training-history';
import { useHealth } from '@/data/use-health';
import { consistencyOf, type Consistency } from '@/domain/consistency';
import { sleepText, weekBody } from '@/domain/health';
import type { Metric } from '@/domain/progress';
import { summarizeWeek, type DietDay, type WeekSummary } from '@/domain/week-summary';
import { describeSet } from '@/domain/workouts';
import { themed, spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const shortDate = (key: string) => formatDate(key).slice(0, 5);

export default function SummaryScreen() {
  const styles = useStyles();
  const { trainingStatus, refreshTraining } = useOrbe();
  // Oito semanas de consistência, com um dia de folga.
  const training = useTrainingSince(57);
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    setNow(new Date());
    refreshTraining();
  }, [refreshTraining]));
  return (
    <Screen title="Resumo da semana" subtitle="Dieta, treino e corpo nos últimos 7 dias" onBack={close}>
      <WithSnapshot>
        {(snapshot) => {
          const summary = summarizeWeek(snapshot, training, now);
          return (
            <>
              <Card title={`${shortDate(summary.start)} a ${shortDate(summary.end)}`}>
                {summary.highlights.slice(0, 2).map((note, index) => <Text key={note} style={index ? styles.muted : styles.body}>{note}</Text>)}
                {summary.highlights.length > 2 ? <More label="Ver mais observações">{summary.highlights.slice(2).map((note) => <Muted key={note}>{note}</Muted>)}</More> : null}
              </Card>
              {snapshot.source === 'cloud' ? <Button variant="quiet" label="Conversar sobre a semana" onPress={() => router.push('/domingo')} /> : null}
              <Diet diet={summary.diet} />
              <Training summary={summary} status={trainingStatus} cloud={snapshot.source === 'cloud'} consistency={training ? consistencyOf(training, snapshot.measurements[0], now) : null} />
              <Body age={snapshot.measurements[0]?.body?.age ?? null} />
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
  const styles = useStyles();
  const local = useLocal();
  return (
    <Card title="Dieta">
      {average ? <Text style={styles.big}>{formatNumber((average.eaten / average.planned) * 100)}% <Text style={styles.unit}>das calorias do plano</Text></Text> : null}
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
      <Muted>Laranja: dia completo. Roxo: falta registrar. Vazio: sem registro.</Muted>
      {average ? (
        <>
          <Muted>{full === 1 ? 'Conta de 1 dia registrado' : `Média de ${full} dias registrados`} por inteiro.</Muted>
          <More label="Ver calorias e proteína">
            <Row label="Calorias por dia" detail={`Plano de ${formatNumber(average.planned)} kcal`} value={`${formatNumber(average.eaten)} kcal`} />
            {average.protein ? <Row label="Proteína por dia" detail={`Plano de ${formatNumber(average.protein.planned)} g${average.protein.days < full ? `, em ${average.protein.days} de ${full} dias` : ''}`} value={`${formatNumber(average.protein.eaten)} g`} /> : <Muted>Sem média de proteína: algum alimento foi somado sem esse valor.</Muted>}
            <Muted>Os dias incompletos ficam fora: o que não foi marcado pode ter sido comido.</Muted>
          </More>
        </>
      ) : <Muted>A média aparece quando você registrar um dia inteiro.</Muted>}
    </Card>
  );
}

/** Vem do relógio e fica no aparelho. Sem ele, o resumo segue como antes. */
function Body({ age }: { age: number | null }) {
  const styles = useStyles();
  const { status, days } = useHealth();
  const week = status === 'ready' && days ? weekBody(days, age) : null;
  if (!week) return null;
  return (
    <Card title="Sono e energia">
      <Text style={styles.big}>{week.score} <Text style={styles.unit}>de nota média do sono</Text></Text>
      <Text style={styles.body}>{week.tip}</Text>
      {week.change === null ? null : <Muted>{week.change === 0 ? 'Igual à semana anterior.' : `${Math.abs(week.change)} ${Math.abs(week.change) === 1 ? 'ponto' : 'pontos'} a ${week.change > 0 ? 'mais' : 'menos'} que na semana anterior.`}</Muted>}
      <Row label="Sono por noite" detail={`${week.nights} ${week.nights === 1 ? 'noite medida' : 'noites medidas'}`} value={sleepText(week.sleep)} />
      {week.energy === null ? null : <Row label="Energia média" value={`${week.energy} de 100`} />}
      {week.steps === null ? null : <Row label="Passos por dia" detail="Sem contar hoje" value={formatNumber(week.steps)} />}
      <Button variant="quiet" label="Ver o relatório do corpo" onPress={() => router.push('/relogio')} />
    </Card>
  );
}

const TRENDS = { up: 'Subiu', same: 'Igual', down: 'Caiu' };

function Training({ summary: { training, loads }, status, cloud, consistency }: { summary: WeekSummary; status: string; cloud: boolean; consistency: Consistency | null }) {
  const styles = useStyles();
  if (!training) {
    return (
      <Card title="Treino">
        <Muted>{!cloud ? 'Busque os dados da nuvem em Mais para ver seus treinos.' : status === 'loading' ? 'Buscando seus treinos…' : 'Ainda não consegui ler seus treinos.'}</Muted>
        {cloud && status !== 'loading' ? <Button variant="quiet" label="Abrir Treino" onPress={() => router.push('/treinos')} /> : null}
      </Card>
    );
  }
  const order = { up: 0, down: 1, same: 2 };
  const sorted = [...loads].sort((a, b) => order[a.trend] - order[b.trend]);
  return (
    <Card title="Treino">
      {training.known ? <Text style={styles.big}>{training.trainedDays} <Text style={styles.unit}>{training.planned ? `de ${training.planned} dias planejados` : training.trainedDays === 1 ? 'dia com treino' : 'dias com treino'}</Text></Text> : null}
      {training.staleSince ? <Alert>{`Treinos lidos até ${formatDate(training.staleSince)}. Os feitos depois ainda não aparecem.`}</Alert> : null}
      {training.complete || training.staleSince ? null : <Muted>Pode haver treinos desta semana que ainda não foram lidos.</Muted>}
      <More label="Ver séries e cargas">
        <Row label="Séries na semana" value={training.sets === null || !training.known ? '—' : formatNumber(training.sets)} />
        {sorted.length ? (
          <>
            <Muted>Maior carga da semana, comparada com a última vez antes dela:</Muted>
            {sorted.map((load) => (
              <Row key={load.id} label={load.title} detail={`${TRENDS[load.trend]} · antes ${describeSet(load.before)}, em ${shortDate(load.since)}`} value={describeSet(load.now) ?? '—'} />
            ))}
          </>
        ) : <Muted>{training.sessions ? 'Nenhum exercício com carga desta semana tem uma vez anterior para comparar.' : training.staleSince ? 'Nenhum treino lido desta semana.' : 'Nenhum treino nesta semana.'}</Muted>}
      </More>
      {consistency ? <More label={`Ver as últimas ${consistency.weeks.length} semanas`}><Weeks consistency={consistency} /></More> : null}
    </Card>
  );
}

/** Uma coluna por semana; a linha do objetivo fica no texto, para não depender só da cor. */
function Weeks({ consistency }: { consistency: Consistency }) {
  const styles = useStyles();
  const local = useLocal();
  const { weeks, goal, chosen, metWeeks, knownWeeks, streak } = consistency;
  const top = Math.max(goal, ...weeks.map(({ days }) => days ?? 0));
  return (
    <>
      {streak === null ? <Muted>As semanas mais recentes ainda não foram lidas, então não dá para contar a sequência.</Muted>
        : <Text style={styles.body}>{streak} {streak === 1 ? 'semana seguida na meta' : 'semanas seguidas na meta'}</Text>}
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
      <Muted>Dias de treino em cada uma das últimas {weeks.length} semanas. Laranja: meta cumprida. A última coluna é a semana atual.</Muted>
      <Muted>
        Meta de {goal} dias por semana, {chosen ? 'pelos dias que você marcou na avaliação' : 'a referência do app, porque a avaliação não diz seus dias'}.{knownWeeks ? ` Cumprida em ${metWeeks} de ${knownWeeks} ${knownWeeks === 1 ? 'semana' : 'semanas'}.` : ''}
      </Muted>
    </>
  );
}

const METRICS: Record<Metric, { label: string; unit: string; change: string }> = {
  weight: { label: 'Peso', unit: 'kg', change: 'kg' }, bodyFat: { label: 'Gordura', unit: '%', change: 'pontos' }, waist: { label: 'Cintura', unit: 'cm', change: 'cm' },
};

function Measures({ measures }: { measures: WeekSummary['measures'] }) {
  const styles = useStyles();
  if (!measures) return <Card title="Corpo"><Muted>Nenhuma avaliação registrada ainda.</Muted><Button variant="quiet" label="Fazer avaliação" onPress={() => router.push('/avaliar')} /></Card>;
  const describe = ({ metric, change }: (typeof measures.items)[number]) => !change ? undefined
    : Math.abs(change.difference) < 0.05 ? `Igual a ${formatDate(change.since)}`
    : `${change.difference > 0 ? '+' : '−'}${formatNumber(Math.abs(change.difference), 1)} ${METRICS[metric].change} desde ${formatDate(change.since)}`;
  // O destaque é a primeira medida que existe: peso, depois gordura, depois cintura.
  const main = measures.items.find(({ value }) => value !== null);
  const others = measures.items.filter((item) => item !== main);
  return (
    <Card title="Corpo">
      {main ? (
        <View>
          <Text style={styles.big}>{formatNumber(main.value as number, 1)} <Text style={styles.unit}>{METRICS[main.metric].unit} · {METRICS[main.metric].label}</Text></Text>
          {main.change ? <Text style={styles.body}>{describe(main)}</Text> : null}
        </View>
      ) : null}
      <Muted>{measures.inWeek ? `Avaliação de ${formatDate(measures.date)}.` : `Nenhuma avaliação nesta semana. A última é de ${formatDate(measures.date)}, há ${measures.age} dias.`}</Muted>
      {others.length ? (
        <More label="Ver outras medidas">
          {others.map((item) => <Row key={item.metric} label={METRICS[item.metric].label} detail={describe(item)} value={item.value === null ? 'Não medido' : `${formatNumber(item.value, 1)} ${METRICS[item.metric].unit}`} />)}
        </More>
      ) : null}
      <Button variant="quiet" label="Ver evolução" onPress={() => router.push('/evolucao')} />
    </Card>
  );
}

const useLocal = themed((colors) => ({
  days: { flexDirection: 'row', gap: spacing.xs },
  day: { flex: 1, alignItems: 'center', gap: spacing.xs },
  track: { width: 20, height: 96, justifyContent: 'flex-end', borderRadius: 6, overflow: 'hidden', backgroundColor: colors.track },
  trackEmpty: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  fill: { width: '100%', borderRadius: 6, backgroundColor: colors.progress },
  fillPart: { backgroundColor: colors.purple },
  today: { color: colors.text, fontWeight: '700' },
}));

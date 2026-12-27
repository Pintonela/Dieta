import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';

import { Gauge, HeartDay, metricColor } from '@/components/health-charts';
import { Card, formatNumber, More, Muted, Row, useStyles } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import type { useHeart } from '@/data/use-heart';
import { clock, signalsOf, type HealthDay } from '@/domain/health';
import { AFTER_WORKOUT, heartByHour, heartOf, slicesOn, tensionOf } from '@/domain/heart';
import { formatDate } from '@/domain/orbe-state';
import { spacing, useColors } from '@/theme';

const OLD = 'Não consegui atualizar agora. Estes são os últimos números que li.';
const REST = { loading: 'Lendo os dias mais antigos…', failed: 'Não consegui ler os dias mais antigos agora. Volte em alguns minutos.', ready: null };
type Beats = ReturnType<typeof useHeart>;
type Props = { days: HealthDay[]; index: number; beats: Beats };

/** Tudo do coração em um lugar só: como foi a noite, o dia hora por hora e o normal da pessoa. */
export function HeartCard({ days, index, beats: { slices, state, rest } }: Props) {
  const colors = useColors();
  const ui = useStyles();
  const { date } = days[index];
  const today = index === days.length - 1;
  const heart = heartOf(days, index);
  const list = slices ? slicesOn(slices, date) : [];
  const last = list.at(-1);
  const vo2 = days.slice(0, index + 1).findLast((day) => day.vo2);
  const color = heart.state === 'care' ? colors.danger : heart.state === 'watch' ? colors.goldSoft : colors.text;
  return (
    <Card title={today ? 'Seu coração hoje' : 'Seu coração neste dia'}>
      <Text accessibilityLiveRegion="polite" style={{ color, fontSize: 26, fontWeight: '700' }}>{heart.title}</Text>
      <Muted>{heart.text}</Muted>
      {heart.rest === null ? null : <Row label="Em repouso, dormindo" detail={heart.usualRest === null ? 'Ainda conhecendo o seu normal' : `O seu normal: ${heart.usualRest} bpm`} value={`${heart.rest} bpm`} />}
      {today && last ? <Row label="Última medição" detail={`Perto das ${clock(last.from)}`} value={`${last.bpm} bpm`} /> : null}
      {list.length ? <Row label="Menor e maior do dia" value={`${Math.min(...list.map(({ low }) => low))} a ${Math.max(...list.map(({ high }) => high))} bpm`} /> : null}
      {list.length ? <HeartDay hours={heartByHour(slices!, date)} color={metricColor(colors, 'heart')} /> : null}
      {state === 'loading' ? <Muted>Lendo os batimentos do dia…</Muted> : null}
      {state === 'ready' && !today && !list.length && REST[rest] ? <Muted>{REST[rest]}</Muted> : null}
      {state === 'denied' ? <Muted>Para ver o dia hora por hora, permita a leitura dos batimentos.</Muted> : null}
      {state === 'failed' ? <Muted>{list.length ? OLD : 'Não consegui ler os batimentos agora. Volte em alguns minutos.'}</Muted> : null}
      {signalsOf(days, index).filter(({ key }) => key === 'hrv' || key === 'oxygen').map(({ key, label, value, usual }) => <Row key={key} label={label} detail={usual ? `O seu normal: ${usual}` : 'Ainda conhecendo o seu normal'} value={value} />)}
      {vo2 ? <Row label="Fôlego máximo (VO2)" detail={`Estimado pelo relógio em ${formatDate(vo2.date)}`} value={formatNumber(vo2.vo2!, 1)} /> : null}
      <More label="Como ler isto?">
        <Text style={ui.muted}>Comparo a sua noite com as suas últimas 28. Batimento mais baixo e variação mais alta costumam indicar um corpo descansado.</Text>
        <Text style={ui.muted}>“bpm” são as batidas por minuto. “Variação do coração” é quanto muda o tempo entre uma batida e outra. Ela é medida em milésimos de segundo, o “ms”.</Text>
        <Text style={ui.muted}>O relógio não faz exame do coração, e o Norbi não dá diagnóstico. Com dor no peito, falta de ar ou desmaio, ligue 192 (SAMU).</Text>
      </More>
    </Card>
  );
}

const WAITING = {
  steps: () => 'Não recebi os seus passos. Sem eles, não sei quando você está parado.',
  fast: (minutes: number) => `O seu coração ficou rápido por ${minutes} min, sem passos e sem treino anotado. Se foi exercício, anote o treino e eu refaço a conta. Se você estava em repouso e se sentiu mal, procure um médico.`,
  late: (minutes: number) => `O seu coração ficou rápido por ${minutes} min, e ainda não recebi os passos desse horário. Pode ter sido exercício. Volte mais tarde para eu refazer a conta. Se você estava em repouso e se sentiu mal, procure um médico.`,
  missed: (minutes: number) => `O seu coração ficou rápido por ${minutes} min, e os passos desse horário não chegaram. Pode ter sido exercício. Se você estava em repouso e se sentiu mal, procure um médico.`,
  spread: () => 'O seu relógio manda os passos sem o horário certo. Sem isso, não sei quando você está parado.',
  today: () => 'Ainda recebi poucas medidas com você acordado e parado neste dia. Preciso de pelo menos 1 hora.',
  days: (days: number) => `Estou conhecendo o seu normal: ${days} de 5 dias com medidas suficientes.`,
};

/** Estimativa pelos batimentos com a pessoa acordada e parada. As notas de estresse das marcas não saem do app delas. */
export function TensionCard({ days, index, beats: { slices, state, rest } }: Props) {
  const colors = useColors();
  const ui = useStyles();
  const { snapshot, training, trainingStatus, refreshTraining } = useOrbe();
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));
  const age = snapshot?.measurements[0]?.body?.age ?? null;
  // Sem a lista de treinos, um treino pareceria tensão: espera por ela.
  const waits = !training;
  const busy = (training?.workouts ?? []).map(({ startTime, durationSeconds }) => ({ from: Date.parse(startTime), to: Date.parse(startTime) + (durationSeconds ?? 5400) * 1000 + AFTER_WORKOUT }));
  const tension = slices && !waits ? tensionOf(slices, days, index, busy, age) : null;
  // Só o dia de hoje tem os 14 dias de comparação na primeira leitura.
  const older = state === 'ready' && index < days.length - 1 && !waits ? REST[rest] : null;
  return (
    <Card title="Tensão do dia">
      {older && (!tension || ('waiting' in tension && tension.waiting === 'days')) ? <Muted>{older}</Muted> : !tension ? <Muted>{state === 'loading' ? 'Lendo os batimentos do dia…' : state === 'denied' ? 'Permita a leitura dos batimentos para ver a sua tensão.' : state === 'failed' ? 'Não consegui ler os batimentos agora. Volte em alguns minutos.' : waits && snapshot?.source !== 'cloud' ? 'Entre na sua conta para eu ver os seus treinos. Sem eles, um treino pareceria tensão.' : waits ? trainingStatus === 'loading' ? 'Buscando os seus treinos…' : 'Preciso dos seus treinos para fazer esta conta. Conecte à internet e volte aqui.' : 'O relógio ainda não mandou batimentos do dia.'}</Muted>
        : 'waiting' in tension ? <Muted>{WAITING[tension.waiting === 'late' && index < days.length - 1 ? 'missed' : tension.waiting](tension.count)}</Muted> : (
          <>
            <View accessible accessibilityLabel={`Tensão: ${tension.value} de 100, ${tension.label}`} style={ui.row}>
              <Gauge share={tension.value / 100} size={112} color={colors.purpleBright}><Text maxFontSizeMultiplier={1.1} style={{ color: colors.text, fontSize: 28, fontWeight: '700' }}>{tension.value}</Text></Gauge>
              <View style={[ui.rowLabel, { gap: spacing.xs }]}>
                <Text style={ui.cardTitle}>{tension.label}</Text>
                <Text style={ui.small}>O seu dia de sempre fica perto de 33</Text>
              </View>
            </View>
            <Muted>{tension.text}</Muted>
            {tension.until === null ? null : <Muted>{`Conta feita até as ${clock(tension.until)}. Os passos depois disso ainda não chegaram.`}</Muted>}
            {state === 'failed' ? <Muted>{OLD}</Muted> : null}
            <Row label="Acordado e parado" detail={`O seu normal: ${tension.usual} bpm`} value={`${tension.still} bpm`} />
            <Row label="Tempo com o coração acelerado, parado" value={tension.tense ? `${tension.tense} min` : 'Nenhum'} />
            {tension.peak === null ? null : <Row label="Hora mais tensa" value={`Perto das ${tension.peak}h`} />}
          </>
        )}
      <More label="Como esta conta é feita?">
        <Text style={ui.muted}>Uso só os momentos em que você está acordado, parado e longe dos treinos anotados no Norbi. Comparo com as mesmas horas dos seus últimos 14 dias.</Text>
        <Text style={ui.muted}>É uma estimativa do Norbi. Café, calor, febre e remédios também aceleram o coração. As notas de estresse da Samsung e da Garmin não saem do app delas. Por isso, os números não são iguais.</Text>
      </More>
    </Card>
  );
}

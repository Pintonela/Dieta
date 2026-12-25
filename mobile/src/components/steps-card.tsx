import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Button, Card, formatNumber, Muted, Row, useStyles } from '@/components/ui';
import { useHealth } from '@/data/use-health';
import { useOrbe } from '@/data/orbe-provider';
import { averageOf, stepNote, stepRange, type HealthDay } from '@/domain/health';
import { dayIdOf, DAYS } from '@/domain/orbe-state';
import { useColors } from '@/theme';

/** Barras dos 7 dias. Dia sem dado aparece escrito, e não como zero. */
export function StepBars({ days }: { days: HealthDay[] }) {
  const colors = useColors();
  const styles = useStyles();
  const top = Math.max(1, ...days.map(({ steps }) => steps ?? 0));
  return days.map(({ date, steps }, index) => {
    const name = index === days.length - 1 ? 'Hoje, até agora' : DAYS.find(({ id }) => id === dayIdOf(new Date(`${date}T12:00:00`)))?.name ?? date;
    const value = steps === null ? 'Sem dados' : formatNumber(steps);
    return (
      <View key={date} accessible accessibilityLabel={`${name}: ${steps === null ? value : `${value} passos`}`} style={{ gap: 4 }}>
        <View style={styles.row}><Text style={[styles.body, styles.rowLabel]}>{name}</Text><Text style={steps === null ? styles.small : styles.value}>{value}</Text></View>
        {steps === null ? null : <View style={styles.barTrack}><View style={[styles.barFill, { backgroundColor: colors.purpleBright, width: `${(steps / top) * 100}%` }]} /></View>}
      </View>
    );
  });
}

/** Junto do cardio. Só existe onde o relógio pode ser lido. */
export function StepsCard() {
  const { status, days } = useHealth();
  const { snapshot } = useOrbe();
  if (status === 'off' || status === null) return null;
  const average = days && averageOf(days, 'steps');
  const today = days?.at(-1)?.steps ?? null;
  return (
    <Card title="Passos">
      {status === 'ready' ? (
        <>
          <Row label="Hoje, até agora" value={today === null ? 'Sem dados' : formatNumber(today)} />
          <Row label="Média por dia" detail={average ? `${average.days} ${average.days === 1 ? 'dia com dado' : 'dias com dados'}` : undefined} value={average ? formatNumber(average.value) : 'Sem dados'} />
          {average ? <Muted>{stepNote(average.value, stepRange(snapshot?.measurements[0]?.body?.age ?? null))}</Muted> : null}
        </>
      ) : <Muted>Ligue o relógio para ver os seus passos aqui.</Muted>}
      <Button variant="quiet" label={status === 'ready' ? 'Ver o relógio' : 'Ligar o relógio'} onPress={() => router.push('/relogio')} />
    </Card>
  );
}

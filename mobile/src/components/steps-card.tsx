import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Gauge, metricColor } from '@/components/health-charts';
import { Button, Card, formatNumber, MenuTile, Muted, Row, useStyles } from '@/components/ui';
import { Touch } from '@/components/touch';
import { useHealth } from '@/data/use-health';
import { useOrbe } from '@/data/orbe-provider';
import { averageOf, energyScore, energyTip, sleepScore, sleepText, stepNote, stepRange } from '@/domain/health';
import { useColors, themed, spacing } from '@/theme';

const open = () => router.push('/relogio');

/** Junto do cardio. Só existe onde o relógio pode ser lido. */
export function StepsCard() {
  const { status, days } = useHealth();
  const { snapshot } = useOrbe();
  if (status === 'off' || status === null) return null;
  const age = snapshot?.measurements[0]?.body?.age ?? null;
  const average = days && averageOf(days, 'steps', age, [days.length - 7, days.length]);
  const today = days?.at(-1)?.steps ?? null;
  return (
    <Card title="Passos">
      {status === 'ready' ? (
        <>
          <Row label="Hoje, até agora" value={today === null ? 'Sem dados' : formatNumber(today)} />
          <Row label="Média da semana" detail={average ? `${average.days} ${average.days === 1 ? 'dia com dado' : 'dias com dados'}` : undefined} value={average ? formatNumber(average.value) : 'Sem dados'} />
          {average ? <Muted>{stepNote(average.value, stepRange(age))}</Muted> : null}
        </>
      ) : <Muted>Ligue o relógio para ver os seus passos aqui.</Muted>}
      <Button variant="quiet" label={status === 'ready' ? 'Ver o relógio' : 'Ligar o relógio'} onPress={open} />
    </Card>
  );
}

/** Aba Hoje: energia, sono e passos num olhar. Não aparece no navegador nem no iPhone. */
export function BodyToday() {
  const colors = useColors();
  const ui = useStyles();
  const local = useLocal();
  const { status, days } = useHealth();
  const { snapshot } = useOrbe();
  if (status === 'ask') return <MenuTile icon={{ ios: 'applewatch', android: 'watch', web: 'watch' }} label="Ligar o relógio" detail="Energia, sono e passos aqui no seu dia" onPress={open} />;
  if (status !== 'ready' || !days) return null;
  const age = snapshot?.measurements[0]?.body?.age ?? null;
  const last = days.length - 1;
  const energy = energyScore(days, last, age)?.value ?? null;
  const sleep = sleepScore(days, last, age)?.value ?? null;
  const { steps, night } = days[last];
  const goal = stepRange(age)?.[0] ?? null;
  const dials = [
    { metric: 'energy' as const, name: 'Energia', value: energy === null ? '—' : String(energy), share: energy === null ? null : energy / 100, detail: energy === null ? 'sem dados' : 'de 100' },
    { metric: 'sleep' as const, name: 'Sono', value: sleep === null ? '—' : String(sleep), share: sleep === null ? null : sleep / 100, detail: night ? sleepText(night.minutes) : 'sem dados' },
    { metric: 'steps' as const, name: 'Passos', value: steps === null ? '—' : formatNumber(steps), share: steps === null || !goal ? null : steps / goal, detail: steps === null ? 'sem dados' : goal ? `meta ${formatNumber(goal)}` : 'até agora' },
  ];
  return (
    <Touch accessibilityRole="button" accessibilityHint="Abre o relatório do relógio" onPress={open} style={ui.card}>
      <Text style={ui.cardTitle}>Seu corpo hoje</Text>
      <View style={local.dials}>
        {dials.map(({ metric, name, value, share, detail }) => (
          <View key={metric} style={local.dial}>
            <Gauge share={share} size={92} color={metricColor(colors, metric)}><Text maxFontSizeMultiplier={1.1} style={[local.number, value.length > 4 && local.long]}>{value}</Text></Gauge>
            <Text style={local.name}>{name}</Text>
            <Text style={ui.small}>{detail}</Text>
          </View>
        ))}
      </View>
      {energy === null ? null : <Text style={ui.muted}>{energyTip(energy)}</Text>}
    </Touch>
  );
}

const useLocal = themed((colors) => ({
  dials: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: spacing.sm },
  dial: { alignItems: 'center' },
  number: { color: colors.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  long: { fontSize: 18 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
}));

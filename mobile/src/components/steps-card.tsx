import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Gauge, metricColor } from '@/components/health-charts';
import { StepRing, StepsToday } from '@/components/step-ring';
import { Button, Card, formatNumber, MenuTile, Muted, Row, useStyles } from '@/components/ui';
import { Touch } from '@/components/touch';
import { useStepGoal } from '@/data/step-goal';
import { useHealth } from '@/data/use-health';
import { useOrbe } from '@/data/orbe-provider';
import { averageOf, energyNow, energyScore, partsIn, scoreWord, sleepScore, sleepText, stepNote, stepRange } from '@/domain/health';
import { dayTip, loadBalance, readinessOf } from '@/domain/readiness';
import { heartOf } from '@/domain/heart';
import { recompositionOf } from '@/domain/recomposition';
import { useColors, themed, spacing } from '@/theme';

const open = () => router.push('/relogio');
const FAILED = 'Não consegui ler o relógio agora.';
const OLD = 'Não consegui atualizar agora. Estes são os últimos dados lidos.';

/** Junto do cardio. Só existe onde o relógio pode ser lido. */
export function StepsCard() {
  const { status, days, failed } = useHealth();
  const { snapshot } = useOrbe();
  if (failed && !days) return <Card title="Passos"><Muted>{FAILED}</Muted><Button variant="quiet" label="Ver o relógio" onPress={open} /></Card>;
  if (status === 'off' || status === null || (status === 'ready' && !days)) return null;
  const age = snapshot?.measurements[0]?.body?.age ?? null;
  const average = days && averageOf(days, 'steps', age, [days.length - 7, days.length]);
  const today = days?.at(-1)?.steps ?? null;
  return (
    <Card title="Passos">
      {status === 'ready' ? (
        <>
          {failed ? <Muted>{OLD}</Muted> : null}
          <StepsToday steps={today} />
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
  const { status, days, failed } = useHealth();
  const { goal } = useStepGoal();
  const { snapshot } = useOrbe();
  if (failed && !days) return <MenuTile icon={{ ios: 'applewatch', android: 'watch', web: 'watch' }} label="Seu corpo hoje" detail={FAILED} onPress={open} />;
  if (status === 'ask') return <MenuTile icon={{ ios: 'applewatch', android: 'watch', web: 'watch' }} label="Ligar o relógio" detail="Energia, sono e passos aqui no seu dia" onPress={open} />;
  if (status !== 'ready' || !days) return null;
  const age = snapshot?.measurements[0]?.body?.age ?? null;
  const last = days.length - 1;
  const morning = energyScore(days, last, age)?.value ?? null;
  const energy = energyNow(days, age) ?? morning;
  const sleep = sleepScore(days, last, age)?.value ?? null;
  const { steps, night } = days[last];
  const ready = readinessOf(days, last, age);
  const load = loadBalance(days);
  const heart = heartOf(days, last);
  const tip = dayTip(morning, ready?.value ?? null, load, energyNow(days, age));
  const percent = snapshot ? recompositionOf(snapshot)?.percent ?? null : null;
  const dials = [
    { metric: 'energy' as const, name: 'Energia', value: energy === null ? '—' : String(energy), share: energy === null ? null : energy / 100, detail: energy === null ? 'sem dados' : energy === morning ? 'de 100' : 'agora' },
    { metric: 'sleep' as const, name: 'Sono', value: sleep === null ? '—' : String(sleep), share: sleep === null ? null : sleep / 100, detail: night ? sleepText(night.minutes) : 'sem dados' },
    { metric: 'steps' as const, name: 'Passos', value: steps === null ? '—' : formatNumber(steps), share: null, detail: steps === null ? 'sem dados' : goal ? steps >= goal ? 'meta batida' : `de ${formatNumber(goal)}` : 'até agora' },
  ];
  return (
    <Touch accessibilityRole="button" accessibilityHint="Abre o relatório do relógio" onPress={open} style={ui.card}>
      <Text style={ui.cardTitle}>Seu corpo hoje</Text>
      <View style={local.dials}>
        {dials.map(({ metric, name, value, share, detail }) => (
          <View key={metric} style={local.dial}>
            {metric === 'steps' ? <StepRing steps={steps} goal={goal} size={92} /> : <Gauge full share={share} size={92} color={metricColor(colors, metric)}><Text maxFontSizeMultiplier={1.1} style={[local.number, value.length > 4 && local.long]}>{value}</Text></Gauge>}
            <Text style={local.name}>{name}</Text>
            <Text style={ui.small}>{detail}</Text>
          </View>
        ))}
      </View>
      {ready ? <Row label="Prontidão para treinar" detail={`${scoreWord(ready.value)} · ${partsIn(ready)} de ${ready.parts.length} partes`} value={String(ready.value)} /> : null}
      {heart.state === 'missing' ? null : <Row label="Seu coração" detail={heart.rest === null ? 'Durante o sono' : `Em repouso: ${heart.rest} bpm`} value={heart.title} />}
      {load ? <Row label="Carga da semana" detail="Contra o seu normal" value={load.label} /> : null}
      {percent === null ? null : <Row label="Ritmo do peso" detail="Por semana" value={`${percent > 0 ? '+' : percent < 0 ? '−' : ''}${formatNumber(Math.abs(percent), 1)}%`} />}
      {failed ? <Text style={ui.small}>{OLD}</Text> : null}
      {/* A dica segue os sinais da manhã: à noite a energia cai para todos, e isso não é motivo para treinar menos. */}
      {tip ? <Text style={ui.muted}>{tip}</Text> : null}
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

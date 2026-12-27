import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Line, Rect, SvgXml } from 'react-native-svg';

import { Touch } from '@/components/touch';
import { Card, Muted, useStyles } from '@/components/ui';
import { clock, sleepText, type HealthDay } from '@/domain/health';
import { dayIdOf, DAYS } from '@/domain/orbe-state';
import { clockOf, sinceSix, sleepAnimal, type AnimalId } from '@/domain/sleep-animal';
import { drawAnimal } from '@/domain/sleep-animal-art';
import { spacing, useColors } from '@/theme';

/** Decorativo: o nome do bicho está sempre escrito ao lado. */
export function AnimalPicture({ id, size, off }: { id: AnimalId; size: number; off?: boolean }) {
  const xml = useMemo(() => drawAnimal(id), [id]);
  return <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, opacity: off ? 0.35 : 1 }}><SvgXml xml={xml} width={size} height={size} /></View>;
}

/** Entrada para a tela do bicho, em Seu corpo. */
export function SleepAnimalCard({ days, age }: { days: HealthDay[]; age: number | null }) {
  const ui = useStyles();
  const { pattern, missing } = sleepAnimal(days, age);
  if (!pattern) return <Card title="Seu bicho do sono"><Muted>{missing === 1 ? 'Falta 1 noite' : `Faltam ${missing} noites`} com o relógio para eu descobrir o seu bicho.</Muted></Card>;
  return (
    <Touch accessibilityRole="button" accessibilityHint="Abre o seu padrão de sono" onPress={() => router.push('/bicho-do-sono')} style={[ui.card, ui.row]}>
      <AnimalPicture id={pattern.animal.id} size={84} />
      <View style={[ui.rowLabel, { gap: spacing.xs }]}>
        <Text style={ui.small}>Seu bicho do sono</Text>
        <Text style={ui.cardTitle}>{pattern.animal.name}</Text>
        <Text style={ui.muted}>{pattern.animal.short}</Text>
      </View>
    </Touch>
  );
}

const ROW = 40;
const TIME = 98;
const LABEL = 44;
/** Uma barra por noite, da hora de dormir à de acordar. Barras alinhadas mostram um sono regular. */
export function NightsChart({ days }: { days: HealthDay[] }) {
  const colors = useColors();
  const ui = useStyles();
  const [width, setWidth] = useState(0);
  const spans = days.map(({ night }) => (night ? { from: sinceSix(night.from, night.zone), to: sinceSix(night.from, night.zone) + (night.to - night.from) / 60_000 } : null));
  const known = spans.filter((span) => span !== null);
  if (!known.length) return <Muted>Ainda não há noites medidas.</Muted>;
  const first = Math.floor((Math.min(...known.map(({ from }) => from)) - 15) / 60) * 60;
  const last = Math.ceil((Math.max(...known.map(({ to }) => to)) + 15) / 60) * 60;
  const x = (at: number) => ((at - first) / (last - first)) * width;
  const said = days.map(({ date, night }) => `${DAYS.find(({ id }) => id === dayIdOf(new Date(`${date}T12:00:00`)))!.name}: ${night ? `das ${clock(night.from)} às ${clock(night.to)}, ${sleepText(night.minutes)}` : 'sem dados'}`).join('. ');
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Suas últimas noites. ${said}.`} style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: LABEL }}>
          {days.map(({ date }) => <View key={date} style={{ height: ROW, justifyContent: 'center' }}><Text maxFontSizeMultiplier={1.2} style={ui.small}>{DAYS.find(({ id }) => id === dayIdOf(new Date(`${date}T12:00:00`)))!.short}</Text></View>)}
        </View>
        <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ flex: 1, height: ROW * days.length }}>
          {width > 0 ? (
            <Svg width={width} height={ROW * days.length}>
              {spans.map((_, index) => <Rect key={`t${index}`} x={0} y={ROW * index + 5} width={width} height={ROW - 10} rx={10} fill={colors.track} fillOpacity={0.4} />)}
              {spans.map((span, index) => (span
                ? <Rect key={index} x={x(span.from)} y={ROW * index + 8} width={Math.max(6, x(span.to) - x(span.from))} height={ROW - 16} rx={10} fill={colors.light} />
                : <Line key={index} x1={width * 0.4} x2={width * 0.6} y1={ROW * index + ROW / 2} y2={ROW * index + ROW / 2} stroke={colors.muted} strokeWidth={2} />))}
            </Svg>
          ) : null}
        </View>
        <View style={{ width: TIME }}>
          {days.map(({ date, night }) => <View key={date} style={{ height: ROW, justifyContent: 'center', alignItems: 'flex-end' }}><Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={ui.small}>{night ? sleepText(night.minutes) : '—'}</Text></View>)}
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginLeft: LABEL, marginRight: TIME }}>{[first, (first + last) / 2, last].map((at) => <Text key={at} maxFontSizeMultiplier={1.2} style={ui.small}>{clockOf(at)}</Text>)}</View>
    </View>
  );
}

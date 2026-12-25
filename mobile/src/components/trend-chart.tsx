import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polygon, Polyline } from 'react-native-svg';

import { formatNumber, useStyles as useUi } from '@/components/ui';
import { formatDate } from '@/domain/orbe-state';
import type { Point } from '@/domain/progress';
import { useColors, spacing } from '@/theme';

const HEIGHT = 150;
const EDGE = 12;

/** Com `raw`, na mesma ordem dos pontos, mostra também cada medida solta atrás da linha. */
/** Linha no tempo. Tocar ou arrastar mostra o valor mais próximo; a lista da tela traz todos. */
export function TrendChart({ points, unit, label, raw }: { points: Point[]; unit: string; label: string; raw?: Point[] }) {
  const ui = useUi();
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const times = points.map((point) => Date.parse(point.date));
  const values = points.map((point) => point.value);
  const all = [...values, ...(raw ?? []).map((point) => point.value)];
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const span = times[times.length - 1] - times[0];
  const x = (index: number) => EDGE + (span > 0 ? (times[index] - times[0]) / span : index / Math.max(1, points.length - 1)) * (width - 2 * EDGE);
  const y = (value: number) => (high > low ? EDGE + ((high - value) / (high - low)) * (HEIGHT - 2 * EDGE) : HEIGHT / 2);
  const current = picked !== null && picked < points.length ? picked : points.length - 1;
  const pick = (at: number) =>
    setPicked(points.reduce((best, _, index) => (Math.abs(x(index) - at) < Math.abs(x(best) - at) ? index : best), 0));

  return (
    <View style={local.chart}>
      <Text style={ui.small}>
        {raw ? 'Tendência em ' : ''}{formatDate(points[current].date)}: <Text style={ui.value}>{formatNumber(points[current].value, 1)} {unit}</Text>
      </Text>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${label}: de ${formatNumber(values[0], 1)} para ${formatNumber(values[values.length - 1], 1)} ${unit} entre ${formatDate(points[0].date)} e ${formatDate(points[points.length - 1].date)}`}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(event) => pick(event.nativeEvent.locationX)}
        onResponderMove={(event) => pick(event.nativeEvent.locationX)}
        style={local.plot}>
        {width > 0 ? (
          <Svg pointerEvents="none" width={width} height={HEIGHT}>
            {[EDGE, HEIGHT - EDGE].map((at) => <Line key={at} x1={0} x2={width} y1={at} y2={at} stroke={colors.track} strokeWidth={1} />)}
            <Line x1={x(current)} x2={x(current)} y1={0} y2={HEIGHT} stroke={colors.purple} strokeWidth={1} />
            {raw?.map((point, index) => <Circle key={index} cx={x(index)} cy={y(point.value)} r={3} fill={colors.muted} />)}
            <Polygon points={[...points.map((point, index) => `${x(index)},${y(point.value)}`), `${x(points.length - 1)},${HEIGHT - EDGE}`, `${x(0)},${HEIGHT - EDGE}`].join(' ')} fill={colors.progress} fillOpacity={0.12} />
            <Polyline points={points.map((point, index) => `${x(index)},${y(point.value)}`).join(' ')} fill="none" stroke={colors.progress} strokeWidth={2} strokeLinejoin="round" />
            {!raw && points.length <= 20 ? points.map((point, index) => <Circle key={index} cx={x(index)} cy={y(point.value)} r={3} fill={colors.progress} />) : null}
            <Circle cx={x(current)} cy={y(points[current].value)} r={7} fill={colors.progress} stroke={colors.card} strokeWidth={3} />
          </Svg>
        ) : null}
      </View>
      <View style={local.ends}>
        <Text style={ui.small}>{formatDate(points[0].date)}</Text>
        <Text style={ui.small}>{formatDate(points[points.length - 1].date)}</Text>
      </View>
      <Text style={ui.small}>{high > low ? `menor ${formatNumber(low, 1)} · maior ${formatNumber(high, 1)}` : 'sem variação'}</Text>
    </View>
  );
}

const local = StyleSheet.create({
  chart: { gap: spacing.sm },
  plot: { height: HEIGHT },
  ends: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.sm },
});

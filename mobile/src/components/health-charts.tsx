import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useStyles as useUi } from '@/components/ui';
import { clock, stageMinutes, sleepText, type Metric, type Night, type Stage } from '@/domain/health';
import { useColors, themed, spacing, type Colors } from '@/theme';

export const metricColor = (colors: Colors, metric: Metric) => ({ energy: colors.progress, sleep: colors.carbs, steps: colors.protein, active: colors.fiber, heart: colors.fat })[metric];

/** Vai de 0 ao valor ao abrir. Quem reduz as animações no celular vê o valor pronto. */
export function useSweep(value: number) {
  const [share, setShare] = useState(0);
  useEffect(() => {
    let frame = 0;
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => true).then((still) => {
      if (!active) return;
      if (still) return setShare(1);
      const start = Date.now();
      const step = () => {
        const at = Math.min(1, (Date.now() - start) / 700);
        // Em 16 passos: redesenha só quando algum traço acende.
        setShare(Math.round((1 - (1 - at) ** 3) * 16) / 16);
        if (at < 1) frame = requestAnimationFrame(step);
      };
      step();
    });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, []);
  return value * share;
}

const OPEN = 270;
/** Mostrador de traços, como o de um painel. Sem valor, todos ficam apagados. */
export function Gauge({ share, size, color, full, children }: { /** Altura inteira, para ficar na mesma linha de um anel fechado. */ full?: boolean; share: number | null; size: number; color: string; children?: ReactNode }) {
  const colors = useColors();
  const lit = useSweep(share === null ? 0 : Math.min(1, Math.max(0, share)));
  const count = size > 140 ? 61 : 31;
  const center = size / 2;
  const long = size > 140 ? 18 : 12;
  /** Todos os traços acesos, ou todos os apagados, em um desenho só: a animação fica leve no celular simples. */
  const ticks = (wanted: boolean) => Array.from({ length: count }, (_, index) => index / (count - 1)).filter((at) => (lit > 0 && at <= lit) === wanted).map((at) => {
    const angle = ((at * OPEN - 90 - OPEN / 2) * Math.PI) / 180;
    const outer = center - 2;
    const inner = outer - long - (wanted && at > lit - 1 / count ? long * 0.35 : 0);
    const point = (distance: number) => `${(center + distance * Math.cos(angle)).toFixed(1)} ${(center + distance * Math.sin(angle)).toFixed(1)}`;
    return `M${point(inner)}L${point(outer)}`;
  }).join('');
  return (
    // O arco é aberto embaixo: sem cortar essa sobra, o texto seguinte fica longe dele.
    <View style={{ width: size, height: full ? size : size * 0.86 }}>
      <Svg width={size} height={size}>
        <Path d={ticks(false)} stroke={colors.track} strokeWidth={size > 140 ? 4 : 3.5} strokeLinecap="round" />
        <Path d={ticks(true)} stroke={color} strokeWidth={size > 140 ? 4 : 3.5} strokeLinecap="round" />
      </Svg>
      <View style={{ position: 'absolute', top: 0, left: 0, width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
    </View>
  );
}

const HEIGHT = 168;
/** Uma barra por dia. Tocar ou arrastar escolhe o dia; dia sem dado é só um traço, e não zero. */
export function DayBars({ values, labels, selected, onSelect, color, goal, summary }: {
  values: (number | null)[]; labels: string[]; selected: number; onSelect: (index: number) => void; color: string; goal?: number | null; summary: string;
}) {
  const colors = useColors();
  const ui = useUi();
  const [width, setWidth] = useState(0);
  const top = Math.max(1, goal ?? 0, ...values.map((value) => value ?? 0)) * 1.08;
  const slot = width / values.length;
  const bar = Math.min(26, slot * 0.62);
  const pick = (x: number) => { if (width) onSelect(Math.min(values.length - 1, Math.max(0, Math.floor(x / slot)))); };
  return (
    <View style={{ gap: spacing.xs }}>
      <View accessible accessibilityRole="image" accessibilityLabel={summary} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true} onResponderGrant={(event) => pick(event.nativeEvent.locationX)} onResponderMove={(event) => pick(event.nativeEvent.locationX)} style={{ height: HEIGHT }}>
        {width > 0 ? (
          <Svg pointerEvents="none" width={width} height={HEIGHT}>
            <Defs><LinearGradient id={`barra-${color}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={color} stopOpacity={1} /><Stop offset="1" stopColor={color} stopOpacity={0.35} /></LinearGradient></Defs>
            {[0.25, 0.5, 0.75].map((at) => <Line key={at} x1={0} x2={width} y1={HEIGHT * at} y2={HEIGHT * at} stroke={colors.track} strokeWidth={1} strokeDasharray="1 7" />)}
            <Rect x={slot * selected} y={0} width={slot} height={HEIGHT} rx={8} fill={color} fillOpacity={0.12} />
            {values.map((value, index) => {
              const height = value === null ? 2 : Math.max(4, (value / top) * HEIGHT);
              return <Rect key={index} x={slot * index + (slot - bar) / 2} y={HEIGHT - height} width={bar} height={height} rx={value === null ? 1 : Math.min(5, bar / 2)} fill={value === null ? colors.track : index === selected ? color : `url(#barra-${color})`} />;
            })}
            {goal ? <Line x1={0} x2={width} y1={HEIGHT - (goal / top) * HEIGHT} y2={HEIGHT - (goal / top) * HEIGHT} stroke={colors.text} strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="6 5" /> : null}
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {labels.map((label, index) => <Text key={index} maxFontSizeMultiplier={1.2} style={[ui.small, labels.length === values.length && { flex: 1, textAlign: 'center' }, labels.length === values.length && index === selected && { color: colors.text, fontWeight: '700' }]}>{label}</Text>)}
      </View>
    </View>
  );
}

const PERIODS: [string, number][] = [['Madrugada', 0], ['Manhã', 6], ['Tarde', 12], ['Noite', 18]];
/** O dia em 24 horas: cada barra vai do menor ao maior batimento, e o ponto é a média. */
export function HeartDay({ hours, color }: { hours: ({ low: number; high: number; bpm: number } | null)[]; color: string }) {
  const colors = useColors();
  const ui = useUi();
  const [width, setWidth] = useState(0);
  const known = hours.filter((hour) => hour !== null);
  if (!known.length) return null;
  const [low, high] = [Math.min(...known.map((hour) => hour.low)), Math.max(...known.map((hour) => hour.high))];
  const [floor, top] = [Math.floor((low - 5) / 10) * 10, Math.ceil((high + 5) / 10) * 10];
  const tall = 168;
  const y = (bpm: number) => tall - ((bpm - floor) / (top - floor)) * tall;
  const slot = width / 24;
  return (
    <View style={{ gap: spacing.xs }}>
      <View accessible accessibilityRole="image" accessibilityLabel={`Batimentos do dia, de ${low} a ${high} por minuto. ${PERIODS.map(([name, from]) => { const part = hours.slice(from, from + 6).filter((hour) => hour !== null); return `${name}: ${part.length ? `média de ${Math.round(part.reduce((sum, { bpm }) => sum + bpm, 0) / part.length)}` : 'sem medida'}`; }).join('. ')}.`} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: tall }}>
        {width > 0 ? (
          <Svg width={width} height={tall}>
            {[0, 6, 12, 18].map((from) => <Rect key={from} x={slot * from + 2} y={0} width={slot * 6 - 4} height={tall} rx={10} fill={colors.track} fillOpacity={0.35} />)}
            {hours.map((hour, index) => hour && <Rect key={index} x={slot * index + slot * 0.17} y={y(hour.high)} width={slot * 0.66} height={Math.max(6, y(hour.low) - y(hour.high))} rx={slot * 0.33} fill={color} fillOpacity={0.5} />)}
            {hours.map((hour, index) => hour && <Rect key={`m${index}`} x={slot * index + slot * 0.17} y={y(hour.bpm) - 3} width={slot * 0.66} height={6} rx={3} fill={color} />)}
          </Svg>
        ) : null}
      </View>
      {/* Cada hora embaixo do começo do seu bloco. */}
      <View style={{ flexDirection: 'row' }}>{[['0h'], ['6h'], ['12h'], ['18h', '24h']].map((labels) => <View key={labels[0]} style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 }}>{labels.map((label) => <Text key={label} maxFontSizeMultiplier={1.2} style={ui.small}>{label}</Text>)}</View>)}</View>
      <Text style={ui.small}>A barra vai do menor ao maior batimento da hora. O traço forte é a média.</Text>
    </View>
  );
}

const LANES: Stage[] = ['awake', 'rem', 'light', 'deep'];
const NAMES: Record<Stage, string> = { awake: 'Acordado', rem: 'REM', light: 'Leve', deep: 'Profundo', asleep: 'Dormindo' };
const stageColor = (colors: Colors, stage: Stage) => colors[stage === 'asleep' ? 'light' : stage];

const LANE = 50;
const NAME = 82;
/** A noite inteira, fase por fase. Cada faixa é uma fase, com o nome ao lado, na mesma ordem das barras embaixo. */
export function NightChart({ night }: { night: Night }) {
  const colors = useColors();
  const ui = useUi();
  const local = useLocal();
  const [width, setWidth] = useState(0);
  const phases = stageMinutes(night);
  if (!phases.length) return <Text style={ui.muted}>O relógio não separou as fases desta noite.</Text>;
  const x = (time: number) => ((time - night.from) / (night.to - night.from)) * width;
  const rowOf = (stage: Stage) => LANES.indexOf(stage === 'asleep' ? 'light' : stage);
  const total = phases.reduce((sum, { minutes }) => sum + minutes, 0);
  const middle = (row: number) => LANE * row + LANE / 2;
  return (
    <View style={{ gap: spacing.md }}>
      <View accessible accessibilityRole="image" accessibilityLabel={`Fases do sono, das ${clock(night.from)} às ${clock(night.to)}. O tempo de cada fase está na lista abaixo.`} style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: NAME }}>
            {LANES.map((stage) => <View key={stage} style={local.lane}><Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={local.laneText}>{NAMES[stage]}</Text></View>)}
          </View>
          <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ flex: 1, height: LANE * 4 }}>
            {width > 0 ? (
              <Svg width={width} height={LANE * 4}>
                {LANES.map((stage, row) => <Rect key={stage} x={0} y={LANE * row + 5} width={width} height={LANE - 10} rx={10} fill={colors.track} fillOpacity={0.4} />)}
                {night.stages.slice(1).map(({ stage, from }, index) => <Line key={index} x1={x(from)} x2={x(from)} y1={middle(rowOf(night.stages[index].stage))} y2={middle(rowOf(stage))} stroke={colors.muted} strokeOpacity={0.55} strokeWidth={1.5} />)}
                {night.stages.map(({ stage, from, to }, index) => {
                  const wide = Math.max(5, x(to) - x(from));
                  return <Rect key={index} x={Math.min(x(from), width - wide)} y={LANE * rowOf(stage) + 8} width={wide} height={LANE - 16} rx={Math.min(8, wide / 2)} fill={stageColor(colors, stage)} />;
                })}
              </Svg>
            ) : null}
          </View>
        </View>
        <View style={[local.ends, { marginLeft: NAME }]}>{[0, 1, 2, 3].map((at) => <Text key={at} maxFontSizeMultiplier={1.2} style={ui.small}>{clock(night.from + ((night.to - night.from) * at) / 3)}</Text>)}</View>
      </View>
      {LANES.map((stage) => {
        const minutes = phases.find((phase) => phase.stage === stage)?.minutes ?? 0;
        const share = total ? Math.round((minutes / total) * 100) : 0;
        return (
          <View key={stage} accessible accessibilityLabel={`${NAMES[stage]}: ${sleepText(minutes)}, ${share}% da noite`} style={{ gap: spacing.xs }}>
            <View style={[local.ends, { flexWrap: 'wrap' }]}><Text style={ui.value}>{NAMES[stage]}</Text><Text style={ui.value}>{sleepText(minutes)} <Text style={ui.small}>· {share}%</Text></Text></View>
            <View style={local.track}><View style={[local.fill, { width: `${share}%`, backgroundColor: stageColor(colors, stage) }]} /></View>
          </View>
        );
      })}
    </View>
  );
}

const useLocal = themed((colors) => ({
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
  lane: { height: LANE, justifyContent: 'center' },
  laneText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  track: { height: 14, borderRadius: 7, backgroundColor: colors.track, overflow: 'hidden' },
  fill: { height: 14, borderRadius: 7 },
}));

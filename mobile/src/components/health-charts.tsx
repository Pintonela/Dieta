import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useStyles as useUi } from '@/components/ui';
import { clock, stageMinutes, sleepText, type Metric, type Night, type Stage } from '@/domain/health';
import { useColors, themed, spacing, type Colors } from '@/theme';

export const metricColor = (colors: Colors, metric: Metric) => ({ energy: colors.progress, sleep: colors.carbs, steps: colors.protein, active: colors.fiber })[metric];

/** Vai de 0 ao valor ao abrir. Quem reduz as animações no celular vê o valor pronto. */
function useSweep(value: number) {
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
export function Gauge({ share, size, color, children }: { share: number | null; size: number; color: string; children?: ReactNode }) {
  const colors = useColors();
  const lit = useSweep(share === null ? 0 : Math.min(1, Math.max(0, share)));
  const count = size > 140 ? 61 : 31;
  const center = size / 2;
  const long = size > 140 ? 16 : 8;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        {Array.from({ length: count }, (_, index) => {
          const at = index / (count - 1);
          const angle = ((at * OPEN - 90 - OPEN / 2) * Math.PI) / 180;
          const on = lit > 0 && at <= lit;
          const outer = center - 2;
          const inner = outer - long - (on && at > lit - 1 / count ? long * 0.35 : 0);
          return (
            <Line key={index} x1={center + inner * Math.cos(angle)} y1={center + inner * Math.sin(angle)} x2={center + outer * Math.cos(angle)} y2={center + outer * Math.sin(angle)}
              stroke={on ? color : colors.track} strokeOpacity={on ? 0.45 + 0.55 * (at / Math.max(lit, 0.01)) : 1} strokeWidth={size > 140 ? 3.5 : 2.5} strokeLinecap="round" />
          );
        })}
      </Svg>
      <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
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

const LANES: Stage[] = ['awake', 'rem', 'light', 'deep'];
const NAMES: Record<Stage, string> = { awake: 'Acordado', rem: 'REM', light: 'Leve', deep: 'Profundo', asleep: 'Dormindo' };
const stageColor = (colors: Colors, stage: Stage) => ({ awake: colors.fiber, rem: colors.fat, light: colors.carbs, deep: colors.purple, asleep: colors.carbs })[stage];

/** A noite inteira, fase por fase. Cada altura é uma fase, na mesma ordem da lista embaixo. */
export function NightChart({ night }: { night: Night }) {
  const colors = useColors();
  const ui = useUi();
  const local = useLocal();
  const [width, setWidth] = useState(0);
  const phases = stageMinutes(night);
  if (!phases.length) return <Text style={ui.muted}>O relógio não separou as fases desta noite.</Text>;
  const lane = 30;
  const x = (time: number) => ((time - night.from) / (night.to - night.from)) * width;
  const total = phases.reduce((sum, { minutes }) => sum + minutes, 0);
  return (
    <View style={{ gap: spacing.sm }}>
      <View accessible accessibilityRole="image" accessibilityLabel={`Fases do sono, das ${clock(night.from)} às ${clock(night.to)}. ${phases.map(({ stage, minutes }) => `${NAMES[stage]}: ${sleepText(minutes)}`).join('. ')}`} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: lane * 4 }}>
        {width > 0 ? (
          <Svg width={width} height={lane * 4}>
            {LANES.map((stage, index) => <Line key={stage} x1={0} x2={width} y1={lane * index + lane / 2} y2={lane * index + lane / 2} stroke={colors.track} strokeWidth={1} strokeDasharray="1 7" />)}
            {night.stages.map(({ stage, from, to }, index) => {
              const row = LANES.indexOf(stage === 'asleep' ? 'light' : stage);
              return <Rect key={index} x={x(from)} y={lane * row + 5} width={Math.max(2, x(to) - x(from) - 1)} height={lane - 10} rx={4} fill={stageColor(colors, stage)} />;
            })}
          </Svg>
        ) : null}
      </View>
      <View style={local.ends}><Text style={ui.small}>{clock(night.from)}</Text><Text style={ui.small}>{clock(night.to)}</Text></View>
      <View style={local.phases}>
        {LANES.map((stage) => {
          const minutes = phases.find((phase) => phase.stage === stage)?.minutes ?? 0;
          return (
            <View key={stage} style={local.phase}>
              <View style={[local.dot, { backgroundColor: stageColor(colors, stage) }]} />
              <View><Text style={ui.small}>{NAMES[stage]} · {total ? Math.round((minutes / total) * 100) : 0}%</Text><Text style={ui.value}>{sleepText(minutes)}</Text></View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const useLocal = themed(() => ({
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
  phases: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
  phase: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 6, height: 38, borderRadius: 3 },
}));

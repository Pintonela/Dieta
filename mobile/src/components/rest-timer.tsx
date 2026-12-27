import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, PanResponder, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { LinkButton, useStyles } from '@/components/ui';
import { useOpenWorkout } from '@/data/live-provider';
import { changeRest, clock, restLeft } from '@/domain/live-workout';
import { radius, spacing, themed, useColors } from '@/theme';

const SIZE = 88;
const LINE = 7;
const RING = (SIZE - LINE) / 2;
const AROUND = 2 * Math.PI * RING;

/** Arrasta a partir do canto de cima, à direita, onde não cobre os botões da série. Não sai da tela. */
function createDrag() {
  const move = new Animated.ValueXY({ x: 0, y: 0 });
  const drag = { x: 0, y: 0, dx: 0, dy: 0, maxX: 0, maxY: 0 };
  const place = () => ({ x: Math.min(0, Math.max(-drag.maxX, drag.x + drag.dx)), y: Math.min(drag.maxY, Math.max(0, drag.y + drag.dy)) });
  const settle = () => { const at = place(); Object.assign(drag, at, { dx: 0, dy: 0 }); move.setValue(at); };
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.hypot(dx, dy) > 8,
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => Math.hypot(dx, dy) > 8,
    onPanResponderMove: (_, { dx, dy }) => { drag.dx = dx; drag.dy = dy; move.setValue(place()); },
    onPanResponderRelease: settle,
    onPanResponderTerminate: settle,
  });
  return { move, handlers: pan.panHandlers, limit: (maxX: number, maxY: number) => { drag.maxX = Math.max(0, maxX); drag.maxY = Math.max(0, maxY); settle(); } };
}

/** O descanso flutua sobre qualquer tela do app. Arrastar muda de lugar; um toque abre os botões. */
export function RestTimer() {
  const { live } = useOpenWorkout();
  const [drag] = useState(createDrag);
  return live && live.restUntil !== null && !live.finishedAt ? <Floating drag={drag} /> : null;
}

function Floating({ drag }: { drag: ReturnType<typeof createDrag> }) {
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { live, update } = useOpenWorkout();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    // Só redesenha quando o número muda, e não a cada conferida.
    const timer = setInterval(() => setNow((before) => (restLeft(live, before) === restLeft(live, Date.now()) ? before : Date.now())), 500);
    return () => clearInterval(timer);
  }, [live]);
  if (!live) return null;
  const left = restLeft(live, now);
  const share = Math.min(1, left / Math.max(1, live.restTotal ?? left));
  const top = insets.top + spacing.sm;
  const change = (seconds: number) => update((current) => changeRest(current, seconds));
  if (open) {
    return (
      <View style={[local.panel, { top }]}>
        <View style={styles.row}>
          <View style={styles.rowLabel}><Text style={styles.muted}>Descanso</Text><Text accessibilityRole="timer" style={local.big}>{clock(left)}</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Tirar 15 segundos" onPress={() => change(-15)} style={({ pressed }) => [local.step, pressed && styles.pressed]}><Text style={local.stepText}>−15</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Somar 15 segundos" onPress={() => change(15)} style={({ pressed }) => [local.step, pressed && styles.pressed]}><Text style={local.stepText}>+15</Text></Pressable>
        </View>
        <View style={local.links}>
          <LinkButton label="Pular descanso" onPress={() => update((current) => ({ ...current, restUntil: null }))} />
          {path === '/treino' ? null : <LinkButton label="Voltar ao treino" onPress={() => { setOpen(false); router.push('/treino'); }} />}
          <LinkButton label="Diminuir" onPress={() => setOpen(false)} />
        </View>
      </View>
    );
  }
  return (
    <Animated.View
      {...drag.handlers}
      onLayout={() => drag.limit(width - SIZE - spacing.md * 2, height - top - insets.bottom - SIZE - spacing.md)}
      style={[local.float, { top, transform: drag.move.getTranslateTransform() }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Descanso: faltam ${clock(left)}`} accessibilityHint="Abre os botões para mudar ou pular o descanso" onPress={() => setOpen(true)} style={({ pressed }) => [local.bubble, pressed && styles.pressed]}>
        <Svg width={SIZE} height={SIZE} style={local.ring}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={RING} stroke={colors.track} strokeWidth={LINE} fill="none" />
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={RING} stroke={colors.action} strokeWidth={LINE} strokeLinecap="round" fill="none" strokeDasharray={[AROUND, AROUND]} strokeDashoffset={AROUND * (1 - share)} transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`} />
        </Svg>
        <Text maxFontSizeMultiplier={1.1} style={local.count}>{clock(left)}</Text>
        <Text maxFontSizeMultiplier={1} style={local.word}>descanso</Text>
      </Pressable>
    </Animated.View>
  );
}

const useLocal = themed((colors) => ({
  float: { position: 'absolute', right: spacing.md, width: SIZE, height: SIZE },
  bubble: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cardElevated, boxShadow: '0 6px 18px rgba(0, 0, 0, 0.22)' },
  ring: { position: 'absolute' },
  count: { color: colors.text, fontSize: 23, fontWeight: '800', fontVariant: ['tabular-nums'] },
  word: { color: colors.muted, fontSize: 13 },
  panel: { position: 'absolute', left: spacing.md, right: spacing.md, maxWidth: 560, alignSelf: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.cardElevated, boxShadow: '0 6px 18px rgba(0, 0, 0, 0.22)' },
  big: { color: colors.goldSoft, fontSize: 36, fontWeight: '800', fontVariant: ['tabular-nums'] },
  step: { width: 64, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple },
  stepText: { color: colors.onPurple, fontSize: 18, fontWeight: '800' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
}));

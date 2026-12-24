import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Icon } from '@/components/ui';
import { colors } from '@/theme';

export const TABS: { name: string; title: string; icon: Icon }[] = [
  { name: 'index', title: 'Hoje', icon: { ios: 'sun.max', android: 'today', web: 'today' } },
  { name: 'planejar', title: 'Dieta', icon: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' } },
  { name: 'treinos', title: 'Treino', icon: { ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' } },
  { name: 'evolucao', title: 'Evolução', icon: { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' } },
  { name: 'mais', title: 'Mais', icon: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' } },
];
const COUNT = TABS.length;
const HALF = COUNT / 2;
export const BAR_HEIGHT = 76;
const wrap = (value: number) => ((value % COUNT) + COUNT) % COUNT;

/** Guarda a posição da roda. Ela não para em 0 nem em 4: gira sem fim, e o resto da divisão diz a aba. */
function createWheel() {
  const position = new Animated.Value(0);
  const wheel = { position, target: 0, still: false, slot: 1, start: 0, select: (_index: number) => {} };
  const settle = (target: number) => {
    wheel.target = target;
    if (wheel.still) position.setValue(target);
    else Animated.spring(position, { toValue: target, useNativeDriver: true, speed: 16, bounciness: 7 }).start();
  };
  /** Vai até a aba pelo lado mais curto. */
  const goTo = (index: number) => {
    const ahead = wrap(index - wheel.target);
    settle(wheel.target + (ahead > HALF ? ahead - COUNT : ahead));
  };
  const release = (dx: number, vx: number) => {
    const target = Math.round(wheel.start - dx / wheel.slot - Math.max(-1, Math.min(1, vx)) * 0.4);
    settle(target);
    wheel.select(wrap(target));
  };
  const pan = PanResponder.create({
    // Só assume o toque quando é arrasto para o lado; um toque simples continua nos botões.
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy),
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy),
    onPanResponderGrant: () => { wheel.start = wheel.target; position.stopAnimation(); },
    onPanResponderMove: (_, { dx }) => position.setValue(wheel.start - dx / wheel.slot),
    onPanResponderRelease: (_, { dx, vx }) => release(dx, vx),
    onPanResponderTerminate: () => settle(wheel.target),
  });
  return {
    position, goTo, handlers: pan.panHandlers,
    setup: (slot: number, select: (index: number) => void) => { wheel.slot = slot; wheel.select = select; },
    setStill: (still: boolean) => { wheel.still = still; },
  };
}

/** Barra de baixo em roda: a aba aberta fica sempre no centro e maior. Dá para tocar ou arrastar para os lados. */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { bottom } = useSafeAreaInsets();
  const width = Math.min(useWindowDimensions().width, 720);
  const slot = width / COUNT;
  const [wheel] = useState(createWheel);
  const active = TABS.findIndex(({ name }) => name === state.routes[state.index].name);

  const open = (name: string) => {
    const route = state.routes.find((entry) => entry.name === name);
    if (route) navigateToTab(route.key);
  };
  useEffect(() => {
    wheel.setup(slot, (index) => open(TABS[index].name));
  });
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(wheel.setStill).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', wheel.setStill);
    return () => listener.remove();
  }, [wheel]);
  useEffect(() => {
    if (active >= 0) wheel.goTo(active);
  }, [wheel, active]);

  return (
    <View style={[local.bar, { height: BAR_HEIGHT + bottom }]}>
      <View {...wheel.handlers} accessibilityRole="tablist" style={[local.wheel, { width }]}>
        <View pointerEvents="none" style={local.center} />
        {TABS.map(({ name, title, icon }, index) => {
          // Distância até o centro, de -2,5 a 2,5: 0 é a aba aberta.
          const distance = Animated.modulo(Animated.add(Animated.subtract(index, wheel.position), HALF + COUNT * 2), COUNT);
          const range = [0, HALF - 2, HALF - 1, HALF, HALF + 1, HALF + 2, COUNT];
          const along = (values: number[]) => distance.interpolate({ inputRange: range, outputRange: values });
          const selected = index === active;
          return (
            <Animated.View key={name} style={[local.item, {
              width: slot, left: width / 2 - slot / 2, opacity: along([0, 0.75, 0.9, 1, 0.9, 0.75, 0]),
              transform: [
                { translateX: distance.interpolate({ inputRange: [0, COUNT], outputRange: [-HALF * slot, HALF * slot] }) },
                { translateY: along([4, 4, 2, -10, 2, 4, 4]) },
                { scale: along([0.8, 0.88, 0.94, 1.22, 0.94, 0.88, 0.8]) },
              ],
            }]}>
              <Pressable accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected }} aria-selected={selected} onPress={() => open(name)} style={local.press}>
                <View style={local.icon}>
                  <SymbolView name={icon} tintColor={colors.muted} size={28} />
                  <Animated.View style={[StyleSheet.absoluteFill, { opacity: along([0, 0, 0, 1, 0, 0, 0]) }]}><SymbolView name={icon} tintColor={colors.goldSoft} size={28} /></Animated.View>
                </View>
                <Text numberOfLines={1} maxFontSizeMultiplier={selected ? 1.05 : 1.2} style={[local.label, selected && local.labelOn]}>{title}</Text>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  bar: { alignItems: 'center', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  wheel: { height: BAR_HEIGHT, overflow: 'visible', userSelect: 'none' },
  center: { position: 'absolute', alignSelf: 'center', top: -20, width: 96, height: 96, borderRadius: 48, borderWidth: 2, borderColor: colors.goldSoft, backgroundColor: colors.cardElevated },
  item: { position: 'absolute', top: 0, height: BAR_HEIGHT },
  press: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  icon: { width: 28, height: 28 },
  label: { color: colors.muted, fontSize: 14, lineHeight: 18, fontWeight: '600' },
  labelOn: { color: colors.goldSoft, fontSize: 13, fontWeight: '700' },
});

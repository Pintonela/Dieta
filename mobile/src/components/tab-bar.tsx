import type { MaterialTopTabBarProps } from 'expo-router/js-top-tabs';
import { SymbolView } from '@/components/symbol';
import { Animated, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import type { Icon } from '@/components/ui';
import { useColors, themed } from '@/theme';

export const TABS: { name: string; title: string; icon: Icon }[] = [
  { name: 'index', title: 'Hoje', icon: { ios: 'sun.max', android: 'today', web: 'today' } },
  { name: 'planejar', title: 'Dieta', icon: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' } },
  { name: 'treinos', title: 'Treino', icon: { ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' } },
  { name: 'evolucao', title: 'Evolução', icon: { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' } },
  { name: 'mais', title: 'Mais', icon: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' } },
];
const CAPSULE = 70;
const GAP = 8;
const INSET = 5;
/** Quanto a barra flutuante cobre do fim da tela, sem contar a área do sistema. */
export const BAR_HEIGHT = CAPSULE + GAP;
const STEPS = TABS.map((_, index) => index);

/** Barra flutuante: o conteúdo passa por trás. Botões parados, sempre no mesmo lugar; o destaque anda junto com o dedo quando a tela desliza. */
export function TabBar({ state, navigateToTab, position }: MaterialTopTabBarProps) {
  const colors = useColors();
  const local = useLocal();
  const { bottom } = useSafeAreaInsets();
  const width = Math.min(useWindowDimensions().width - GAP * 2, 560);
  // A borda de 1 ponto fica dentro da largura.
  const slot = (width - INSET * 2 - 2) / TABS.length;
  const active = state.routes[state.index].name;

  return (
    <View pointerEvents="box-none" style={[local.float, { paddingBottom: bottom + GAP }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="sombra" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.background} stopOpacity={0} />
              <Stop offset="0.7" stopColor={colors.background} stopOpacity={0.9} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#sombra)" />
        </Svg>
      </View>
      <View accessibilityRole="tablist" style={[local.capsule, { width }]}>
        <Animated.View pointerEvents="none" style={[local.pill, glide('transform'), { width: slot, transform: [{ translateX: position.interpolate({ inputRange: STEPS, outputRange: STEPS.map((index) => index * slot) }) }] }]} />
        {TABS.map(({ name, title, icon }, index) => {
          const selected = name === active;
          const lit = position.interpolate({ inputRange: [index - 1, index, index + 1], outputRange: [0, 1, 0], extrapolate: 'clamp' });
          return (
            <Pressable key={name} accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected }} aria-selected={selected}
              onPress={() => { const route = state.routes.find((entry) => entry.name === name); if (route) navigateToTab(route.key); }}
              style={({ pressed }) => [local.press, pressed && local.pressed]}>
              <View style={local.icon}>
                <SymbolView name={icon} tintColor={colors.muted} size={26} />
                <Animated.View style={[StyleSheet.absoluteFill, local.center, glide('opacity'), { opacity: lit }]}><SymbolView name={icon} tintColor={colors.goldSoft} size={26} /></Animated.View>
              </View>
              <Text numberOfLines={1} maxFontSizeMultiplier={1} style={[local.label, selected && local.labelOn]}>{title}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** No navegador, o destaque anda por transição do próprio navegador, junto com a tela. */
const glide = (property: string) => (Platform.OS === 'web' ? { transitionProperty: property, transitionDuration: '260ms', transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' } as object : null);

const useLocal = themed((colors) => ({
  float: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 28, alignItems: 'center' },
  capsule: { flexDirection: 'row', height: CAPSULE, padding: INSET, borderRadius: 24, borderCurve: 'continuous', backgroundColor: colors.cardElevated, borderWidth: 1, borderColor: colors.border, boxShadow: '0 6px 20px rgba(0, 0, 0, 0.45)', userSelect: 'none' },
  pill: { position: 'absolute', top: INSET, bottom: INSET, left: INSET, borderRadius: 18, borderCurve: 'continuous', backgroundColor: colors.highlight },
  press: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pressed: { opacity: 0.7 },
  icon: { width: 30, height: 28, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.muted, fontSize: 13, lineHeight: 17, fontWeight: '600', letterSpacing: -0.2 },
  labelOn: { color: colors.goldSoft, fontWeight: '700' },
}));

import { useState } from 'react';
import { Animated, Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Toque com mola: afunda na hora e volta macio. No celular roda fora do código do app e não trava com a tela ocupada. */
export function Touch({ style, ...props }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const [scale] = useState(() => new Animated.Value(1));
  const to = (toValue: number) => Animated.spring(scale, { toValue, speed: 40, bounciness: toValue === 1 ? 7 : 0, useNativeDriver: Platform.OS !== 'web' }).start();
  return <AnimatedPressable {...props} onPressIn={() => to(0.965)} onPressOut={() => to(1)} style={[style, { transform: [{ scale }] }]} />;
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { Norbi, type Mood } from '@/components/norbi';
import { drawLogo } from '@/domain/norbi-art';

const BACKGROUND: [string, string] = ['#5f3dae', '#472a88'];

/** O "N" do ícone gira e vira o Norbi. Um toque repete; `ready` começa já no Norbi. Quem reduz as animações no celular vê o Norbi direto. */
export function NorbiReveal({ mood = 'oi', size, ready = false }: { mood?: Mood; size: number; ready?: boolean }) {
  const [turn] = useState(() => new Animated.Value(ready ? 1 : 0));
  const mark = useMemo(() => drawLogo({ background: BACKGROUND }), []);
  const play = useCallback((wait: number) => {
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => true).then((still) => {
      if (still) return turn.setValue(1);
      turn.setValue(0);
      Animated.timing(turn, { toValue: 1, delay: wait, duration: 900, easing: Easing.inOut(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
    });
  }, [turn]);
  useEffect(() => { if (!ready) play(700); return () => turn.stopAnimation(); }, [play, ready, turn]);
  const box = { position: 'absolute', width: size, height: size, alignItems: 'center', justifyContent: 'center', backfaceVisibility: 'hidden' } as const;
  const spin = (from: string, to: string) => ({ rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) });
  const small = size * 0.62;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Norbi" accessibilityHint="Repete a transformação do símbolo no mascote" onPress={() => play(250)} style={{ width: size, height: size }}>
      <Animated.View style={[box, { opacity: turn.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] }), transform: [{ perspective: 900 }, spin('0deg', '180deg')] }]}>
        <View style={{ width: small, height: small, borderRadius: small * 0.22, overflow: 'hidden' }}><SvgXml xml={mark} width={small} height={small} /></View>
      </Animated.View>
      <Animated.View style={[box, { opacity: turn.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [0, 0, 1, 1] }), transform: [{ perspective: 900 }, spin('-180deg', '0deg'), { scale: turn.interpolate({ inputRange: [0, 0.5, 0.85, 1], outputRange: [0.62, 0.62, 1.06, 1] }) }] }]}>
        <Norbi mood={mood} size={size} />
      </Animated.View>
    </Pressable>
  );
}

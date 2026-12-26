import { usePathname } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { Norbi } from '@/components/norbi';
import { sawWelcome } from '@/data/snapshot-storage';
import { drawLogo } from '@/domain/norbi-art';

/** O mesmo fundo e tamanho da tela de abertura do Android (`app.json`): o "N" continua de onde ela parou. */
const BACKGROUND = '#53349a';
const MARK = 200;
const HELLO = 'Boas-vindas ao Norbi!';
const LETTER = 55;

/** Ao abrir o app, o "N" do ícone cresce e vira o Norbi em tela cheia. Na primeira vez, ele também escreve as boas-vindas. Um toque pula. */
export function Opening({ onClose }: { onClose: () => void }) {
  const path = usePathname();
  const { width, height } = useWindowDimensions();
  const [turn] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));
  // Quem chega por um aviso ou por um link vai direto para a tela pedida.
  const [open, setOpen] = useState(path === '/');
  const [letters, setLetters] = useState<number | null>(null);
  const mark = useMemo(() => drawLogo({ span: 750 }), []);
  useEffect(() => { if (!open) onClose(); }, [open, onClose]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    let writing: ReturnType<typeof setInterval> | undefined;
    const native = Platform.OS !== 'web';
    const close = (wait: number) => Animated.timing(fade, { toValue: 0, delay: wait, duration: 260, useNativeDriver: native }).start(() => { if (active) setOpen(false); });
    void Promise.all([sawWelcome().catch(() => true), AccessibilityInfo.isReduceMotionEnabled().catch(() => true)]).then(([seen, still]) => {
      if (!active) return;
      if (still) {
        if (seen) return setOpen(false);
        turn.setValue(1);
        setLetters(HELLO.length);
        return close(1800);
      }
      Animated.timing(turn, { toValue: 1, delay: seen ? 100 : 500, duration: seen ? 650 : 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: native }).start(() => {
        if (!active) return;
        if (seen) return close(250);
        let count = 0;
        writing = setInterval(() => {
          count += 1;
          setLetters(count);
          if (count < HELLO.length) return;
          clearInterval(writing);
          close(1000);
        }, LETTER);
      });
    });
    return () => {
      active = false;
      clearInterval(writing);
      turn.stopAnimation();
      fade.stopAnimation();
    };
  }, [open, turn, fade]);
  if (!open) return null;
  const size = Math.min(width * 0.92, height * 0.5, 420);
  const face = { position: 'absolute', backfaceVisibility: 'hidden' } as const;
  const spin = (from: string, to: string) => ({ rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) });
  return (
    <Animated.View accessibilityViewIsModal aria-modal style={[StyleSheet.absoluteFill, { zIndex: 100, elevation: 100, backgroundColor: BACKGROUND, opacity: fade }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${HELLO} Toque para pular a abertura`} onPress={() => setOpen(false)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[face, { opacity: turn.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] }), transform: [{ perspective: 1200 }, spin('0deg', '180deg'), { scale: turn.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.7, 1.7] }) }] }]}>
          <SvgXml xml={mark} width={MARK} height={MARK} />
        </Animated.View>
        <Animated.View style={[face, { opacity: turn.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [0, 0, 1, 1] }), transform: [{ perspective: 1200 }, spin('-180deg', '0deg'), { scale: turn.interpolate({ inputRange: [0, 0.5, 0.85, 1], outputRange: [0.6, 0.6, 1.05, 1] }) }] }]}>
          <Norbi mood="oi" size={size} />
        </Animated.View>
        <Text maxFontSizeMultiplier={1.2} style={{ position: 'absolute', top: height / 2 + size / 2 + 12, left: 16, right: 16, textAlign: 'center', color: '#ffffff', fontSize: 30, lineHeight: 38, fontWeight: '800' }}>{HELLO.slice(0, letters ?? 0)}</Text>
      </Pressable>
    </Animated.View>
  );
}

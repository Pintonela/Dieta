import { useId, useMemo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { drawNorbi, type Mood, type Stage } from '@/domain/norbi-art';

export type { Mood, Stage };

/** Norbi, o mascote. De perto em tamanho pequeno e de corpo inteiro quando há espaço. O leitor de tela passa direto. */
export function Norbi({ mood = 'oi', size = 72, stage = 2 }: { mood?: Mood; size?: number; stage?: Stage }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const xml = useMemo(() => drawNorbi({ mood, stage, close: size < 96, id: `n${id}` }), [mood, stage, size, id]);
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <SvgXml xml={xml} width={size} height={size} />
    </View>
  );
}

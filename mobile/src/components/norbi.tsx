import { useId, useMemo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { drawNorbi, type Mood, type Scene, type Stage } from '@/domain/norbi-art';

export type { Mood, Scene, Stage };

/** Norbi, o mascote. De perto em tamanho pequeno e de corpo inteiro quando há espaço. O leitor de tela passa direto. */
export function Norbi({ scene, mood = scene ? undefined : 'oi', size = 72, stage = 2 }: { scene?: Scene; mood?: Mood; size?: number; stage?: Stage }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const xml = useMemo(() => drawNorbi({ scene, mood, stage, close: !scene && size < 96, id: `n${id}` }), [scene, mood, stage, size, id]);
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <SvgXml xml={xml} width={size} height={size} />
    </View>
  );
}

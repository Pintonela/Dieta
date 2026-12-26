import { useId, useMemo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { drawFace, drawNorbi, type Mood, type Scene } from '@/domain/norbi-art';

export type { Mood, Scene };

/** Norbi, o mascote. Só o rosto em tamanho pequeno e de corpo inteiro quando há espaço. O leitor de tela passa direto. */
export function Norbi({ scene, mood = scene ? undefined : 'oi', size = 72 }: { scene?: Scene; mood?: Mood; size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const xml = useMemo(() => (!scene && size < 96 ? drawFace({ mood, id: `n${id}` }) : drawNorbi({ scene, mood, id: `n${id}` })), [scene, mood, size, id]);
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <SvgXml xml={xml} width={size} height={size} />
    </View>
  );
}

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useColors } from '@/theme';

/** Anel de progresso do Norbi: a órbita é o total planejado e o planeta marca onde o dia está. */
export function Orbit({ progress, size, stroke, color: chosen, plain, children }: {
  progress: number; size: number; stroke: number; color?: string; /** Só o anel, sem o planeta: para tamanhos pequenos. */ plain?: boolean; children?: ReactNode;
}) {
  const colors = useColors();
  const color = chosen ?? colors.progress;
  const value = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 1) : 0;
  const planet = stroke * 0.9;
  const center = size / 2;
  const orbit = center - planet;
  const length = 2 * Math.PI * orbit;
  const angle = value * 2 * Math.PI - Math.PI / 2;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={center} cy={center} r={orbit} fill="none" stroke={colors.track} strokeWidth={stroke} />
        {value > 0 ? (
          <Circle
            cx={center} cy={center} r={orbit} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={[length * value, length]} transform={`rotate(-90 ${center} ${center})`}
          />
        ) : null}
        {plain ? null : <Circle
          cx={center + orbit * Math.cos(angle)} cy={center + orbit * Math.sin(angle)} r={planet}
          fill={color} stroke={colors.card} strokeWidth={stroke * 0.3}
        />}
      </Svg>
      {children ? <View style={styles.center}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
});

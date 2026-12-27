import { SymbolView } from '@/components/symbol';
import { Pressable, Text, View } from 'react-native';

import { useStyles as useUi } from '@/components/ui';
import { useColors, themed, radius, spacing } from '@/theme';

/** Botões grandes de menos e mais, com o valor no meio. */
export function Stepper({ label, value, onLess, onMore, canLess = true, canMore = true }: { label: string; value: string; onLess: () => void; onMore: () => void; canLess?: boolean; canMore?: boolean }) {
  const ui = useUi();
  const colors = useColors();
  const local = useLocal();
  return (
    <View style={local.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Menos ${label}`} accessibilityState={{ disabled: !canLess }} disabled={!canLess} onPress={onLess} style={({ pressed }) => [local.button, !canLess && local.off, pressed && ui.pressed]}>
        <SymbolView name={{ ios: 'minus', android: 'remove', web: 'remove' }} tintColor={colors.onPurple} size={28} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={local.value}>{value}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Mais ${label}`} accessibilityState={{ disabled: !canMore }} disabled={!canMore} onPress={onMore} style={({ pressed }) => [local.button, !canMore && local.off, pressed && ui.pressed]}>
        <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor={colors.onPurple} size={28} />
      </Pressable>
    </View>
  );
}

const useLocal = themed((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  button: { width: 56, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple },
  off: { opacity: 0.35 },
  value: { flex: 1, textAlign: 'center', color: colors.text, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
}));

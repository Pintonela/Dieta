import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStyles } from '@/components/ui';
import { useOpenWorkout } from '@/data/live-provider';
import { themed, radius, spacing } from '@/theme';

/** O descanso acabou: aparece em qualquer tela do app, e o alarme só para no toque. */
export function RestAlarm() {
  const styles = useStyles();
  const local = useLocal();
  const insets = useSafeAreaInsets();
  const { restOver, dismissRest } = useOpenWorkout();
  if (!restOver) return null;
  return (
    <View style={[local.bar, { paddingBottom: insets.bottom + spacing.md }]}>
      <Text accessibilityRole="alert" style={local.title}>Descanso acabou!</Text>
      <Text style={local.text}>Hora da próxima série</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Parar o alarme do descanso" onPress={dismissRest} style={({ pressed }) => [local.stop, pressed && styles.pressed]}>
        <Text style={local.stopLabel}>Parar</Text>
      </Pressable>
    </View>
  );
}

const useLocal = themed((colors) => ({
  bar: { position: 'absolute', bottom: 0, width: '100%', maxWidth: 720, alignSelf: 'center', alignItems: 'center', gap: spacing.xs, padding: spacing.md, backgroundColor: colors.action, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  title: { color: colors.onAction, fontSize: 24, fontWeight: '800' },
  text: { color: colors.onAction, fontSize: 16 },
  stop: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', minHeight: 64, marginTop: spacing.sm, borderRadius: radius.md, backgroundColor: colors.onAction },
  stopLabel: { color: colors.action, fontSize: 22, fontWeight: '800' },
}));

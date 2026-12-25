import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Um toque curto ao marcar. Segue a vibração de toque do celular: quem a desligou não sente nada. */
export function tap() {
  if (Platform.OS === 'android') Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm).catch(() => {});
}

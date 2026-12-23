import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloudLogin } from '@/components/cloud-login';
import { Button } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { colors, spacing } from '@/theme';

export default function ConnectScreen() {
  const router = useRouter();
  const { loadFromCloud } = useOrbe();
  const { top, bottom } = useSafeAreaInsets();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={[styles.screen, { paddingTop: top + spacing.sm, paddingBottom: bottom + spacing.sm }]}>
      <CloudLogin
        onResponse={async (body) => {
          await loadFromCloud(body);
          close();
        }}
      />
      <View style={styles.footer}>
        <Button variant="quiet" label="Cancelar" onPress={close} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
});

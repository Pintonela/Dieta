import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloudLogin } from '@/components/cloud-login';
import { Button, Muted, styles as ui } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { colors, spacing } from '@/theme';

export default function ConnectScreen() {
  const router = useRouter();
  const { loadFromCloud } = useOrbe();
  const { top, bottom } = useSafeAreaInsets();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={[styles.screen, { paddingTop: top + spacing.sm, paddingBottom: bottom + spacing.sm }]}>
      <View style={styles.header}>
        <Text style={ui.brand}>ORBE SAÚDE</Text>
        <Text accessibilityRole="header" style={ui.cardTitle}>Entrar na nuvem</Text>
        <Muted>Use a mesma conta do ORBE no navegador.</Muted>
      </View>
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
  header: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.xs },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
});

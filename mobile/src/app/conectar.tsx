import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloudLogin } from '@/components/cloud-login';
import { Button, Muted, useStyles as useUi } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { BRAND, themed, spacing } from '@/theme';

export default function ConnectScreen() {
  const ui = useUi();
  const styles = useStyles();
  const router = useRouter();
  const { loadFromCloud } = useOrbe();
  const { top, bottom } = useSafeAreaInsets();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={[styles.screen, { paddingTop: top + spacing.sm, paddingBottom: bottom + spacing.sm }]}>
      <View style={styles.header}>
        <Text style={ui.brand}>{BRAND}</Text>
        <Text accessibilityRole="header" style={ui.cardTitle}>Entrar na nuvem</Text>
        <Muted>Entre com o seu e-mail convidado. Depois, seus dados são buscados e esta tela fecha sozinha.</Muted>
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

const useStyles = themed((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.xs },
  footer: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
}));

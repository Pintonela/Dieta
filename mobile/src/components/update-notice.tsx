import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, Text } from 'react-native';

import { Button, Muted, useStyles } from '@/components/ui';
import { applyUpdate, checkUpdate } from '@/data/app-update';

/** Fica embaixo da versão: confere ao abrir a tela e quando a pessoa volta para o app. */
export function UpdateNotice() {
  const styles = useStyles();
  const [fresh, setFresh] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    const check = () => { checkUpdate().then((next) => { if (active && next !== null) setFresh(next); }); };
    check();
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => {
      active = false;
      listener.remove();
    };
  }, []));
  if (fresh === null) return null;
  if (!fresh) return <Muted>Você já está na versão mais nova.</Muted>;
  return (
    <>
      <Text accessibilityLiveRegion="polite" style={styles.value}>Tem uma versão nova do Norbi!</Text>
      <Muted>Leva poucos segundos, e o que você marcou continua guardado.</Muted>
      <Button icon={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }} busy={busy} label="Atualizar agora" onPress={() => { setBusy(true); applyUpdate(); }} />
    </>
  );
}

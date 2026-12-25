import { router } from 'expo-router';
import { Text } from 'react-native';

import { Button, Muted, useStyles } from '@/components/ui';
import { useUpdate } from '@/data/use-update';

/** Fica embaixo da versão, em Mais, e leva à tela de atualização. */
export function UpdateNotice() {
  const styles = useStyles();
  const { state } = useUpdate();
  const open = () => router.push('/atualizar');
  if (!state || state === 'latest') return <>{state ? <Muted>Você já está na versão mais nova.</Muted> : null}<Button variant="quiet" label="Ver novidades e atualizar" onPress={open} /></>;
  return (
    <>
      <Text accessibilityLiveRegion="polite" style={styles.value}>Tem uma versão nova do Norbi!</Text>
      <Button icon={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }} label="Ver e atualizar" onPress={open} />
    </>
  );
}

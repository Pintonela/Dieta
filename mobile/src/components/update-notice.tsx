import { router } from 'expo-router';
import { Text } from 'react-native';

import { Button, MenuTile, Muted, useStyles } from '@/components/ui';
import { useUpdate } from '@/data/use-update';

const REFRESH = { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' } as const;

/** No alto de Hoje, só quando há versão nova. */
export function UpdateTile() {
  const { state } = useUpdate();
  return state === 'ready' || state === 'install'
    ? <MenuTile highlight icon={REFRESH} label="Tem uma versão nova!" detail="Toque para atualizar o Norbi" onPress={() => router.push('/atualizar')} /> : null;
}

/** Fica embaixo da versão, em Mais, e leva à tela de atualização. */
export function UpdateNotice() {
  const styles = useStyles();
  const { state } = useUpdate();
  const open = () => router.push('/atualizar');
  if (!state || state === 'latest') return <>{state ? <Muted>Você já está na versão mais nova.</Muted> : null}<Button variant="quiet" label="Ver novidades e atualizar" onPress={open} /></>;
  return (
    <>
      <Text accessibilityLiveRegion="polite" style={styles.value}>Tem uma versão nova do Norbi!</Text>
      <Button icon={REFRESH} label="Ver e atualizar" onPress={open} />
    </>
  );
}

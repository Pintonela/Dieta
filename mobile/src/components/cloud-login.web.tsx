import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, Muted } from '@/components/ui';
import { readSession, signIn } from '@/data/session';
import { spacing } from '@/theme';

/** No navegador, a sessão é a da própria página. Se ela acabou, a página é aberta de novo e o login aparece. */
export function CloudLogin({ onResponse }: { onResponse: (body: string) => void }) {
  const [failed, setFailed] = useState(false);
  const latest = useRef(onResponse);
  useEffect(() => { latest.current = onResponse; });
  useEffect(() => {
    let active = true;
    readSession().then((body) => {
      if (!active) return;
      if (body === null) setFailed(true);
      else latest.current(body);
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <View style={{ flex: 1, padding: spacing.md, gap: spacing.md }}>
      <Muted>{failed ? 'Não deu para buscar seus dados. Confira a internet e entre de novo com o seu e-mail.' : 'Buscando seus dados…'}</Muted>
      {failed && signIn ? <Button label="Entrar" onPress={signIn} /> : null}
    </View>
  );
}

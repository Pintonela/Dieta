import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, Muted } from '@/components/ui';
import { readSession, signIn, type SessionIssue } from '@/data/session';
import { SESSION_HELP } from '@/domain/session-help';
import { spacing } from '@/theme';

/** No navegador, a sessão é a da própria página. Se ela acabou, a página é aberta de novo e o login aparece. */
export function CloudLogin({ onResponse }: { onResponse: (body: string) => void }) {
  const [failed, setFailed] = useState<SessionIssue | null>(null);
  const latest = useRef(onResponse);
  useEffect(() => { latest.current = onResponse; });
  useEffect(() => {
    let active = true;
    readSession().then(({ body, issue }) => {
      if (!active) return;
      if (body === null) setFailed(issue ?? 'failed');
      else latest.current(body);
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <View style={{ flex: 1, padding: spacing.md, gap: spacing.md }}>
      <Muted>{failed ? SESSION_HELP[failed].text : 'Buscando seus dados…'}</Muted>
      {failed && signIn ? <Button label={SESSION_HELP[failed].action} onPress={signIn} /> : null}
    </View>
  );
}

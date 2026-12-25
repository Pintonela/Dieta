import { router, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { Component, useEffect, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { LinkButton, Muted, StateCard, useStyles } from '@/components/ui';
import { keepTrouble } from '@/data/cloud-help';
import { troubleOf } from '@/domain/help';

/** Uma falha inesperada mostra o Norbi e um botão, e nunca uma tela branca. */
export function Crash({ retry, children }: Pick<ErrorBoundaryProps, 'retry'> & { children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1, justifyContent: 'center' }]}>
        <StateCard text="Algo deu errado nesta tela. O que você já salvou continua guardado." action="Tentar de novo" onPress={() => { void retry(); }} />
        {children ?? <Muted>Se continuar assim, feche e abra o Norbi. Para pedir ajuda, responda ao e-mail do convite.</Muted>}
      </ScrollView>
    </View>
  );
}

function ScreenCrash({ error, retry }: { error: unknown; retry: () => void }) {
  const now = usePathname();
  // A tela que falhou, e não a que a pessoa abrir depois.
  const [path] = useState(now);
  useEffect(() => { keepTrouble(troubleOf(path, error)); }, [path, error]);
  return (
    <Crash retry={async () => retry()}>
      <LinkButton label="Preciso de ajuda" onPress={() => router.push('/ajuda')} />
      {router.canGoBack() ? <LinkButton label="Voltar" onPress={() => router.back()} /> : null}
    </Crash>
  );
}

/** Uma por tela: se ela falhar, o resto do app e o pedido de ajuda continuam funcionando. */
export class ScreenGuard extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError = (error: unknown) => ({ error: error ?? new Error() });
  render() {
    return this.state.error ? <ScreenCrash error={this.state.error} retry={() => this.setState({ error: null })} /> : this.props.children;
  }
}

import { router } from 'expo-router';
import { useState } from 'react';

import { Page } from '@/components/nutri-brain';
import { Terms } from '@/components/terms';
import { Alert, Button, Card, CheckRow, LinkButton, Muted } from '@/components/ui';
import { ACCEPT_SCRIPT } from '@/data/cloud-privacy';
import { useOrbe } from '@/data/orbe-provider';
import { signOut } from '@/data/session';
import { acceptConsent, useConsent } from '@/data/use-consent';
import { isAccepted, parseConsent, TERMS_NEWS } from '@/domain/privacy';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Pedido de autorização, separado em dois itens que a pessoa marca. Nada vem marcado. */
export default function ConsentScreen() {
  const { clear, pendingCount } = useOrbe();
  const { account, ask, consent } = useConsent();
  const [adult, setAdult] = useState(false);
  const [health, setHealth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accept = async () => {
    if (!account) return leave();
    setBusy(true);
    setError(null);
    const answer = await ask.current(ACCEPT_SCRIPT);
    setBusy(false);
    if (answer.type === 'login') return setError('Sua sessão terminou. Abra o Norbi de novo para entrar.');
    const saved = answer.type === 'loaded' ? parseConsent(answer.body) : null;
    if (!saved || !isAccepted(saved)) return setError('Não consegui guardar a sua resposta. Confira a internet e tente de novo.');
    acceptConsent(account, saved);
    leave();
  };
  return (
    <Page title="Os seus dados são seus" subtitle="Leia antes de continuar"
      footer={<><Alert>{error}</Alert><Button label="Aceitar e continuar" disabled={!adult || !health} busy={busy} onPress={() => void accept()} /></>}>
      {consent?.renewed ? <Card title="O que mudou">{TERMS_NEWS.map((line) => <Muted key={line}>{line}</Muted>)}</Card> : null}
      <Terms />
      <Card title="Para continuar, marque os dois">
        <CheckRow label="Tenho 18 anos ou mais" value="Obrigatório no teste" checked={adult} onPress={() => setAdult(!adult)} />
        <CheckRow label="Autorizo o Norbi a usar os meus dados de saúde" value="Do jeito explicado acima" checked={health} onPress={() => setHealth(!health)} />
      </Card>
      <Muted>Não quer aceitar? Você pode sair agora, ou baixar e apagar o que já existe.</Muted>
      <LinkButton label="Baixar ou apagar os meus dados" onPress={() => router.push('/privacidade')} />
      {signOut && !pendingCount ? <LinkButton label="Sair sem aceitar" onPress={() => { void clear().then(signOut); }} /> : null}
    </Page>
  );
}

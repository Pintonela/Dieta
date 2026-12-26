import { Redirect } from 'expo-router';
import { useState } from 'react';

import { NorbiReveal } from '@/components/norbi-reveal';
import { Page } from '@/components/nutri-brain';
import { Button, Card, Muted, Row } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { signIn } from '@/data/session';

/** O e-mail saiu da lista: a cópia do aparelho fica escondida, porque nada anotado aqui seria salvo. */
export default function NoAccessScreen() {
  const { leave: end, loading, pendingCount, sessionIssue } = useOrbe();
  const [busy, setBusy] = useState(false);
  const leave = () => {
    setBusy(true);
    void end(true).then((left) => { if (!left) setBusy(false); });
  };
  if (!loading && !busy && sessionIssue !== 'denied') return <Redirect href="/" />;
  return (
    <Page title="Este e-mail não tem mais acesso"
      footer={<><Button label="Sair e usar outro e-mail" busy={busy} onPress={leave} />{signIn ? <Button variant="quiet" label="Tentar de novo" onPress={signIn} /> : null}</>}>
      <NorbiReveal size={180} />
      <Card>
        <Muted>Ele saiu da lista do teste. Entre com outro e-mail convidado, ou peça o convite de novo a quem cuida do Norbi.</Muted>
        <Muted>Os dados da conta não foram apagados do servidor. Ao sair, a cópia deste aparelho é removida.</Muted>
        {pendingCount ? <Row label="Anotações que não chegaram à nuvem" detail="Serão perdidas se você sair" value={String(pendingCount)} /> : null}
      </Card>
    </Page>
  );
}

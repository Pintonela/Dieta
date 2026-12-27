import { router } from 'expo-router';
import { useState } from 'react';

import { Page } from '@/components/nutri-brain';
import { SignOutCard } from '@/components/sign-out';
import { Terms } from '@/components/terms';
import { Alert, Button, Card, CheckRow, LinkButton, More, Muted, StateCard } from '@/components/ui';
import { ACCEPT_SCRIPT } from '@/data/cloud-privacy';
import { useOrbe } from '@/data/orbe-provider';
import { acceptConsent, useConsent } from '@/data/use-consent';
import { TextField } from '@/components/form';
import { ADULT_AGE, ageFrom, isAccepted, parseConsent, TERMS_NEWS, typeDate } from '@/domain/privacy';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Depois de uma data de menor de idade, não dá para tentar outra sem abrir o app de novo. */
let tooYoung = false;

/** Data de nascimento e autorização dos dados de saúde. Nada vem preenchido. */
export default function ConsentScreen() {
  const { account, ask, consent } = useConsent();
  const { pendingCount, retrySync } = useOrbe();
  const [birth, setBirth] = useState('');
  const [doubt, setDoubt] = useState('');
  const [minor, setMinor] = useState(tooYoung);
  const [health, setHealth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const accept = async () => {
    const age = ageFrom(birth);
    if (age === null || !health) {
      setTries(tries + 1);
      return setError(age === null ? 'Escreva a sua data de nascimento, como 05/03/1990.' : 'Falta marcar a autorização dos dados de saúde.');
    }
    if (age < ADULT_AGE) {
      if (doubt !== birth) {
        setDoubt(birth);
        return setError(`Pela data ${birth}, você tem ${age} ${age === 1 ? 'ano' : 'anos'}. Está certo? Corrija ou toque em continuar.`);
      }
      tooYoung = true;
      return setMinor(true);
    }
    if (!account) return leave();
    setBusy(true);
    setError(null);
    const answer = await ask.current(ACCEPT_SCRIPT);
    setBusy(false);
    if (answer.type === 'login') return setError('Sua sessão terminou. Abra o Norbi de novo para entrar.');
    const saved = answer.type === 'loaded' ? parseConsent(answer.body) : null;
    if (!saved || !isAccepted(saved)) return setError('Não consegui guardar a sua resposta. Confira a internet e tente de novo.');
    acceptConsent(account, saved);
    // O que esperava pelo aceite segue agora.
    if (pendingCount) retrySync();
    leave();
  };
  if (minor) {
    return (
      <Page title="O Norbi é para maiores de 18 anos">
        <StateCard text="As contas de dieta e treino foram feitas para adultos. Antes dos 18 anos, procure um nutricionista e um profissional de educação física." />
        <Muted>Errou a data? Feche o Norbi, abra de novo e escreva com calma.</Muted>
        <LinkButton label="Baixar ou apagar os meus dados" onPress={() => router.push('/privacidade')} />
        <SignOutCard title="Sair" label="Sair" />
      </Page>
    );
  }
  return (
    <Page title="Os seus dados são seus" subtitle="O Norbi ajuda você a comer bem, treinar e ver a sua evolução. Antes, leia como cuido do que você registra." toEnd={tries}
      footer={<><Alert>{error}</Alert><Button label="Aceitar e continuar" busy={busy} onPress={() => void accept()} /></>}>
      {consent?.renewed ? <Card title="O que mudou">{TERMS_NEWS.map((line) => <Muted key={line}>{line}</Muted>)}</Card> : null}
      <Terms />
      <Card title="Para continuar">
        <TextField numeric label="Quando você nasceu? (dia, mês e ano)" value={birth} onChange={(value) => { setBirth(typeDate(value)); setError(null); }} />
        <Muted>Uso a data só para conferir a idade. Ela não é guardada.</Muted>
        <CheckRow label="Autorizo o Norbi a usar os meus dados de saúde" value="Do jeito explicado acima" checked={health} onPress={() => { setHealth(!health); setError(null); }} />
      </Card>
      <More label="Não quer aceitar?">
        <Muted>Você pode sair agora, ou baixar e apagar o que já existe.</Muted>
        <LinkButton label="Baixar ou apagar os meus dados" onPress={() => router.push('/privacidade')} />
        <SignOutCard title="Sair sem aceitar" label="Sair sem aceitar" />
      </More>
    </Page>
  );
}

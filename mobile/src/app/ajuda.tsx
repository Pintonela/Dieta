import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Text } from 'react-native';

import { TextField } from '@/components/form';
import { Alert, Button, Card, ConfirmButton, Muted, Row, Screen, StateCard, useStyles } from '@/components/ui';
import { buildId } from '@/data/app-update';
import { buildHelpDoneScript, buildHelpScript, lastTrouble, READ_HELP_SCRIPT } from '@/data/cloud-help';
import { useOrbe } from '@/data/orbe-provider';
import { MAX_HELP, parseHelp, type HelpMessage } from '@/domain/help';
import { formatDate, localDateKey } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/mais'));

export default function HelpScreen() {
  const { snapshot } = useOrbe();
  const cloud = snapshot?.source === 'cloud';
  return (
    <Screen title="Preciso de ajuda" subtitle="Conte o que aconteceu" onBack={close}>
      {cloud ? <AskCard /> : <StateCard text="Para enviar daqui, entre na sua conta. Se não conseguir entrar, responda ao e-mail do convite." action="Entrar" onPress={() => router.push('/conectar')} />}
      {cloud && snapshot.hevy ? <Inbox /> : null}
    </Screen>
  );
}

function AskCard() {
  const { readTraining, pendingCount, syncStatus } = useOrbe();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trouble] = useState(lastTrouble);
  const send = async () => {
    if (!message.trim()) return setError('Escreva o que aconteceu.');
    setBusy(true);
    setError(null);
    const answer = await readTraining(buildHelpScript(message.trim(), { version: Constants.expoConfig?.version ?? '', platform: Platform.OS, build: buildId(), pending: String(pendingCount), sync: syncStatus, ...trouble }));
    setBusy(false);
    if (answer.type === 'loaded') return setSent(true);
    setError(answer.type === 'login' ? 'Sua sessão terminou. Entre de novo e tente outra vez.'
      : answer.status === 429 ? 'Você já enviou 5 pedidos hoje. Tente de novo amanhã ou responda ao e-mail do convite.'
      : 'Não consegui enviar. Tente de novo ou responda ao e-mail do convite.');
  };
  if (sent) return <StateCard text="Recebi! A resposta chega no seu e-mail." action="Voltar" onPress={close} />;
  return (
    <Card title="O que aconteceu?">
      <TextField multiline maxLength={MAX_HELP} label="O que você tentou fazer e o que apareceu" value={message} onChange={(value) => { setMessage(value); setError(null); }} />
      <Muted>Não precisa contar nada de saúde. Vão junto só o seu e-mail, a versão do app, o tipo de aparelho e se há algo por enviar{trouble ? '. Vai também a falha que apareceu' : ''}.</Muted>
      <Alert>{error}</Alert>
      <Button label="Enviar" busy={busy} onPress={() => void send()} />
      <Muted>É uma emergência de saúde? Ligue 192.</Muted>
    </Card>
  );
}

/** Só o dono vê: os pedidos de quem está no teste. */
function Inbox() {
  const styles = useStyles();
  const { readTraining } = useOrbe();
  const read = useRef(readTraining);
  const [messages, setMessages] = useState<HelpMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    read.current(READ_HELP_SCRIPT).then((answer) => {
      if (!active) return;
      if (answer.type === 'loaded') setMessages(parseHelp(answer.body));
      else setError('Não foi possível ler os pedidos.');
    }).catch(() => { if (active) setError('Não foi possível ler os pedidos.'); });
    return () => { active = false; };
  }, []);
  const finish = async (entry: HelpMessage) => {
    const answer = await read.current(buildHelpDoneScript(entry));
    if (answer.type !== 'loaded') return setError('Não foi possível marcar como resolvido.');
    setError(null);
    setMessages((current) => current?.filter((other) => other !== entry) ?? null);
  };
  return (
    <>
      <Card title="Pedidos recebidos">
        <Alert>{error}</Alert>
        {messages ? <Muted>{messages.length ? 'Só você vê. Responda pelo e-mail de cada pessoa.' : 'Nenhum pedido em aberto.'}</Muted> : error ? null : <Muted>Buscando…</Muted>}
      </Card>
      {messages?.map((entry) => (
        <Card key={entry.from + entry.sentAt}>
          <Row label={entry.email} value={formatDate(localDateKey(new Date(entry.sentAt)))} />
          <Text selectable style={styles.body}>{entry.message}</Text>
          <Muted>{Object.values(entry.context).filter(Boolean).join(' · ')}</Muted>
          <ConfirmButton label="Resolvido" explanation="O pedido será apagado." confirm="Apagar o pedido" onConfirm={() => void finish(entry)} />
        </Card>
      ))}
    </>
  );
}

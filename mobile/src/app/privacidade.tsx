import { router } from 'expo-router';
import { useState } from 'react';

import { TextField } from '@/components/form';
import { Terms } from '@/components/terms';
import { Alert, Button, Card, More, Muted, Row, Screen, StateCard } from '@/components/ui';
import { buildPhotoScript } from '@/data/cloud-photos';
import { DELETE_ACCOUNT_SCRIPT, EXPORT_SCRIPT } from '@/data/cloud-privacy';
import { useOrbe, type TrainingReadResult } from '@/data/orbe-provider';
import { saveFile } from '@/data/save-file';
import { readCare, readLight, readLive, readPlans, readShopping } from '@/data/snapshot-storage';
import { forgetConsent, useConsent } from '@/data/use-consent';
import { formatDate, localDateKey } from '@/domain/orbe-state';
import { parseImage } from '@/domain/photos';
import { copyParts, DELETE_WORD, photoIds } from '@/domain/privacy';

const close = () => (router.canGoBack() ? router.back() : router.replace('/conta'));
const WAIT_MS = 90_000;
const explain = (answer: Exclude<TrainingReadResult, { type: 'loaded' }>) =>
  answer.type === 'login' ? 'Sua sessão terminou. Entre de novo para continuar.'
    : answer.status === 404 || answer.status === 503 ? 'Esta parte ainda não foi ligada no servidor.'
    : 'Não foi possível falar com a nuvem. Confira a internet e tente de novo.';

export default function PrivacyScreen() {
  const { snapshot } = useOrbe();
  const { account, consent } = useConsent();
  return (
    <Screen title="Privacidade" subtitle="Os seus dados são seus" onBack={close}>
      {account ? (
        <>
          {consent?.acceptedAt ? <Card><Row label="Você autorizou em" value={formatDate(localDateKey(new Date(consent.acceptedAt)))} /></Card> : null}
          <DownloadCard />
        </>
      ) : <StateCard text="Entre na sua conta para baixar ou apagar os seus dados." action="Entrar" onPress={() => router.push('/conectar')} />}
      <Terms />
      {account ? <DeleteCard owner={Boolean(snapshot?.hevy)} /> : null}
    </Screen>
  );
}

function DownloadCard() {
  const { ask } = useConsent();
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const build = async () => {
    setStep('Juntando os seus dados…');
    const answer = await ask.current(EXPORT_SCRIPT, WAIT_MS);
    if (answer.type !== 'loaded') return { error: explain(answer) };
    const ids = photoIds(answer.body);
    const images: { id: string; image: string }[] = [];
    for (const id of ids) {
      setStep(`Baixando as fotos: ${images.length + 1} de ${ids.length}`);
      const photo = await ask.current(buildPhotoScript(id), WAIT_MS);
      const image = photo.type === 'loaded' ? parseImage(photo.body) : null;
      // Cópia incompleta não pode parecer completa.
      if (!image) return { error: 'Uma foto não veio, e a cópia ficaria incompleta. Tente de novo.' };
      images.push({ id, image });
    }
    const [rotinas, corpo, semanaLeve, treinoAberto, compras] = await Promise.all([readPlans(), readCare(), readLight(), readLive(), readShopping()]);
    await saveFile(`meus-dados-norbi-${localDateKey()}.json`, copyParts(answer.body, { rotinas, corpo, semanaLeve, treinoAberto, compras }, images));
    return { error: null };
  };
  const download = () => {
    setError(null);
    setDone(null);
    build().catch(() => ({ error: 'Não foi possível criar o arquivo. Tente de novo.' })).then((result) => {
      setStep(null);
      setError(result.error);
      if (!result.error) setDone('Pronto! A cópia foi criada. Guarde em um lugar só seu.');
    });
  };
  return (
    <Card title="Baixar os meus dados">
      <Muted>Um arquivo com o que está na sua conta e as suas fotos. Só o texto dos PDFs fica de fora, porque você já tem os originais. É um arquivo técnico, bom para guardar. Para ler com calma, use o relatório em Evolução.</Muted>
      <Button variant="quiet" label="Baixar uma cópia" busy={step !== null} onPress={download} />
      {step ? <Muted>{step}</Muted> : null}
      {done ? <Muted>{done}</Muted> : null}
      <Alert>{error}</Alert>
    </Card>
  );
}

function DeleteCard({ owner }: { owner: boolean }) {
  const { clear, leave, syncStatus } = useOrbe();
  const { ask } = useConsent();
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = syncStatus === 'sending';
  const remove = async () => {
    setBusy(true);
    setError(null);
    const answer = await ask.current(DELETE_ACCOUNT_SCRIPT, WAIT_MS);
    if (answer.type !== 'loaded') {
      setBusy(false);
      return setError(explain(answer));
    }
    forgetConsent();
    // A conta já foi apagada: sem internet para sair, os dados do aparelho saem do mesmo jeito.
    if (!(await leave(true))) await clear(true);
    router.replace('/');
  };
  return (
    <Card title="Apagar a minha conta">
      <Muted>Apaga da nuvem e deste aparelho: medidas, dieta, treinos, fotos e anotações. Não dá para desfazer.</Muted>
      <More label="Apagar tudo">
        <Muted>Quer guardar algo? Baixe uma cópia antes.</Muted>
        <Muted>Cópias de segurança automáticas do servidor somem sozinhas em até 30 dias. O seu e-mail continua na lista de convidados até você pedir para sair.</Muted>
        {owner ? <Muted>O site antigo guarda uma cópia no navegador e pode enviá-la de novo. Limpe os dados dele também.</Muted> : null}
        <TextField label={`Para confirmar, escreva ${DELETE_WORD}`} value={word} onChange={setWord} />
        <Button variant="danger" label="Apagar para sempre" busy={busy} disabled={sending || word.trim().toUpperCase() !== DELETE_WORD} onPress={() => void remove()} />
        {sending ? <Muted>Espere as alterações terminarem de ser enviadas.</Muted> : null}
        <Alert>{error}</Alert>
      </More>
    </Card>
  );
}

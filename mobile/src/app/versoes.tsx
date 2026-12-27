import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { Alert, Button, Card, ConfirmButton, Muted, Row, Screen, StateCard } from '@/components/ui';
import { buildRestoreScript, READ_VERSIONS_SCRIPT } from '@/data/cloud-help';
import { useOrbe } from '@/data/orbe-provider';
import { parseVersions } from '@/domain/help';
import { formatDate, localDateKey } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/conta'));
const when = (savedAt: string) => {
  const date = new Date(savedAt);
  return `${formatDate(localDateKey(date))}, ${String(date.getHours()).padStart(2, '0')}h${String(date.getMinutes()).padStart(2, '0')}`;
};

/** Desfaz um engano grande: volta dieta, avaliações e diário a como estavam. */
export default function VersionsScreen() {
  const { snapshot, pendingCount, readTraining, retrySync } = useOrbe();
  const read = useRef(readTraining);
  const [list, setList] = useState<ReturnType<typeof parseVersions> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const cloud = snapshot?.source === 'cloud';
  useEffect(() => {
    if (!cloud || pendingCount) return;
    let active = true;
    read.current(READ_VERSIONS_SCRIPT).then((answer) => {
      if (!active) return;
      if (answer.type === 'loaded') setList(parseVersions(answer.body));
      else {
        setExpired(answer.type === 'login');
        setError(answer.type === 'login' ? 'Sua sessão terminou. Entre de novo para continuar.' : answer.status === 404 || answer.status === 503 ? 'Esta parte ainda não foi ligada no servidor.' : 'Não foi possível falar com a nuvem. Tente de novo.');
      }
    }).catch(() => { if (active) setError('Não foi possível ler as versões.'); });
    return () => { active = false; };
  }, [cloud, pendingCount, attempt]);
  const restore = async (version: number) => {
    setBusy(true);
    setError(null);
    const answer = await read.current(buildRestoreScript(version, list!.current));
    if (answer.type === 'loaded') return router.replace('/conectar');
    setBusy(false);
    setError(answer.type === 'failed' && answer.status === 409 ? 'Seus dados mudaram em outro aparelho. Volte, abra esta tela de novo e confira.' : 'Não foi possível voltar a versão. Nada mudou.');
  };
  return (
    <Screen title="Versões anteriores" subtitle="Para desfazer um engano" onBack={close}>
      {!cloud ? <StateCard text="Entre na sua conta para ver as versões." action="Entrar" onPress={() => router.push('/conectar')} />
        : pendingCount ? <StateCard text="Envie as alterações deste aparelho antes de voltar uma versão." action="Enviar agora" onPress={retrySync} /> : (
        <>
          <Card>
            <Muted>Guardo como os seus dados estavam antes da primeira mudança de cada dia, até 10 versões. Voltar troca a dieta, as avaliações e o diário. Treinos e fotos não mudam.</Muted>
            <Muted>Se você se arrepender, dá para desfazer: a versão de agora também fica guardada.</Muted>
            <Alert>{error}</Alert>
            {error && !list ? expired ? <Button label="Entrar de novo" onPress={() => router.push('/conectar')} /> : <Button variant="quiet" label="Tentar de novo" onPress={() => { setError(null); setAttempt(attempt + 1); }} /> : null}
            {list && !list.versions.length ? <Muted>Ainda não há versões. A primeira aparece depois da próxima mudança.</Muted> : null}
            {!list && !error ? <Muted>Buscando…</Muted> : null}
          </Card>
          {list?.versions.map(({ version, savedAt }) => (
            <Card key={version}>
              <Row label="Como estava em" value={when(savedAt)} />
              {busy ? <Button variant="quiet" label="Voltando…" busy onPress={() => {}} />
                : <ConfirmButton label="Voltar a esta versão" explanation="O que você mudou depois disso sai da dieta, das avaliações e do diário." confirm="Voltar agora" onConfirm={() => void restore(version)} />}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

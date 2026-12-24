import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { Alert, Button, Card, Muted, Row, Screen, WithSnapshot } from '@/components/ui';
import { buildReadScript, buildSendScript } from '@/data/cloud-workouts';
import { useCatalog, useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { describeReadFailure, groupTargets, parseRoutineDetail } from '@/domain/training';
import { outcomeOf, type SendOutcome } from '@/domain/training-catalog';

const close = () => (router.canGoBack() ? router.back() : router.replace('/rotinas'));
/** Volta para as rotinas e pede a leitura de novo. */
const finish = () => router.dismissTo({ pathname: '/rotinas', params: { changed: String(Date.now()) } });

const MESSAGES: Partial<Record<SendOutcome, string>> = {
  login: 'Sua sessão terminou. Nada foi alterado: entre de novo.',
  missing: 'O servidor ainda não permite mudar rotinas. Nada foi alterado.',
  changed: 'A rotina mudou no Hevy depois que esta tela abriu. Nada foi alterado: volte e escolha de novo.',
  losses: 'O Hevy mandou dados que esta gravação não preserva. Nada foi alterado.',
  rejected: 'O Hevy recusou a mudança. Nada foi alterado.',
  unknown: 'Não deu para confirmar se o Hevy gravou. Volte às rotinas e confira antes de tentar de novo.',
};

export default function ReplaceScreen() {
  const { routineId, index, from, to } = useLocalSearchParams<{ routineId: string; index: string; from: string; to: string }>();
  const { readTraining } = useOrbe();
  const { catalog, catalogStatus, loadCatalog } = useCatalog();
  const read = useTrainingRead(routineId ? buildReadScript(`routine?id=${encodeURIComponent(routineId)}`) : null, parseRoutineDetail);
  const [state, setState] = useState<'idle' | 'sending' | SendOutcome>('idle');
  const sending = useRef(false);
  // De volta da tela de entrar: nada foi alterado, então dá para tentar de novo.
  useFocusEffect(useCallback(() => setState((value) => (value === 'login' ? 'idle' : value)), []));

  const position = Number(index);
  const current = read.data?.routine.exercises[position];
  const before = catalog?.exercises.find(({ id }) => id === from);
  const after = catalog?.exercises.find(({ id }) => id === to);
  const failure = read.failure ? describeReadFailure(read.failure) : null;

  const send = async () => {
    if (sending.current || !read.data) return;
    sending.current = true;
    setState('sending');
    const { fingerprint, losses } = read.data;
    const content = { routineId, index: position, from, to, fingerprint, acceptLosses: losses.length > 0 };
    setState(outcomeOf(await readTraining(buildSendScript('routine/replace', content))));
    sending.current = false;
  };

  const content = () => {
    if (state === 'ok') return <Card title="Exercício substituído"><Muted>A rotina já está mudada no Hevy. Os treinos que você já fez continuam iguais.</Muted><Button label="Ver rotinas" onPress={finish} /></Card>;
    if (!read.data) {
      return (
        <Card>
          <Muted>{failure?.message ?? 'Lendo a rotina no Hevy…'}</Muted>
          {failure?.action ? <Button label={failure.action} onPress={read.failure === 'login' ? () => router.push('/conectar') : read.retry} /> : null}
        </Card>
      );
    }
    if (current?.templateId !== from) return <Card><Muted>A rotina mudou no Hevy. Abra as rotinas de novo para escolher.</Muted><Button label="Ver rotinas" onPress={finish} /></Card>;
    if (!after) {
      const problem = catalogStatus === 'idle' || catalogStatus === 'loading' ? null : describeReadFailure(catalogStatus);
      return (
        <Card>
          <Muted>{problem?.message ?? 'Buscando o exercício escolhido…'}</Muted>
          {problem?.action ? <Button label={problem.action} onPress={catalogStatus === 'login' ? () => router.push('/conectar') : () => loadCatalog(true)} /> : null}
        </Card>
      );
    }
    const { routine, losses } = read.data;
    const settled = state !== 'idle' && state !== 'sending';
    return (
      <Card title={routine.title}>
        <Row label="Antes" detail={current.title} value="" />
        <Row strong label="Depois" detail={after.title} value="" />
        {groupTargets(current.sets ?? []).map((group) => <Row key={group.label} label={group.label} value={group.target ?? '—'} />)}
        <Muted>Séries, cargas, descanso e anotações continuam como estão acima. Ajuste a carga no Hevy se o novo exercício pedir outra. Seus treinos já feitos não mudam.</Muted>
        {before && before.type !== after.type ? <Alert>Os dois exercícios anotam coisas diferentes nas séries. Confira a rotina no Hevy depois.</Alert> : null}
        {losses.length ? <Alert>{`O Hevy não permite preservar: ${losses.join('; ')}. Esses dados serão perdidos ou arredondados na rotina inteira.`}</Alert> : null}
        <Muted>Se a rotina tiver uma anotação geral, confira-a no Hevy: ela pode não vir na leitura.</Muted>
        {settled ? <Alert>{MESSAGES[state] ?? 'Não foi possível substituir.'}</Alert> : null}
        {state === 'sending' ? <Muted>Gravando no Hevy…</Muted>
          : settled ? <Button label={state === 'login' ? 'Entrar de novo' : 'Ver rotinas'} onPress={state === 'login' ? () => router.push('/conectar') : finish} />
            : <Button label={losses.length ? 'Substituir mesmo assim' : 'Substituir no Hevy'} onPress={send} />}
      </Card>
    );
  };

  return (
    <Screen title="Substituir exercício" subtitle="Confira antes de gravar" onBack={close}>
      <WithSnapshot>
        {() => (
          <>
            {content()}
            {state === 'idle' ? <Button variant="quiet" label="Escolher outro" onPress={close} /> : null}
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}

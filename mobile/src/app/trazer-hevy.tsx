import { router } from 'expo-router';
import { useState } from 'react';

import { Alert, Button, Card, Muted, Row, Screen, StateCard, WithSnapshot } from '@/components/ui';
import { BRING_EXERCISES_SCRIPT, BRING_HISTORY_SCRIPT, READ_ROUTINES_SCRIPT } from '@/data/cloud-workouts';
import { useOrbe } from '@/data/orbe-provider';
import { useSaved } from '@/data/use-saved';
import { copyRoutine } from '@/domain/routines';
import { parseRoutines } from '@/domain/training';

const close = () => (router.canGoBack() ? router.back() : router.replace('/conta'));
const MAX_ROUNDS = 60;
type Result = { workouts: number; expected: number | null; routines: number; more: boolean };

/** Só para quem já usava o Hevy com a chave ligada no servidor: traz tudo uma última vez. */
export default function BringScreen() {
  return (
    <Screen title="Trazer do Hevy" subtitle="Uma última vez, para o Norbi andar sozinho" onBack={close}>
      <WithSnapshot>
        {(snapshot) => (snapshot.source === 'cloud' && snapshot.hevy ? <Bring /> : <StateCard text="Esta conta não tem nada para trazer do Hevy." />)}
      </WithSnapshot>
    </Screen>
  );
}

function Bring() {
  const { readTraining, refreshTraining, loadCatalog } = useOrbe();
  const saved = useSaved();
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const ask = async (script: string) => {
    const answer = await readTraining(script);
    if (answer.type === 'login') throw new Error('Sua sessão terminou. Entre de novo e repita: o que já veio está guardado.');
    if (answer.type === 'failed') throw new Error('Não foi possível falar com o Hevy agora. Tente de novo: o que já veio está guardado.');
    return answer.body;
  };
  /** Cada volta traz um pedaço e continua de onde parou. */
  const untilDone = async (script: string, show: (stored?: number, expected?: number | null) => void) => {
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const { sync } = JSON.parse(await ask(script)) as { sync: { done: boolean; stored?: number; expected?: number | null } };
      show(sync.stored, sync.expected);
      if (sync.done) return sync;
    }
    throw new Error('Ainda falta uma parte. Toque de novo para continuar de onde parou.');
  };
  const bring = async () => {
    if (step) return;
    setError(null);
    setResult(null);
    const work = async () => {
      setStep('Trazendo os treinos…');
      const history = await untilDone(BRING_HISTORY_SCRIPT, (stored, expected) => setStep(`Trazendo os treinos… ${stored ?? 0}${expected ? ` de ${expected}` : ''}`));
      setStep('Trazendo os exercícios…');
      await untilDone(BRING_EXERCISES_SCRIPT, () => {});
      setStep('Trazendo as rotinas…');
      const { routines, more } = parseRoutines(await ask(READ_ROUTINES_SCRIPT));
      const copies = routines.filter(({ exercises }) => exercises.length).map(copyRoutine);
      // A que já foi trazida pode ter sido mudada no Norbi: não é substituída.
      await saved.changeRoutines((list) => [...list, ...copies.filter(({ id }) => !list.some((entry) => entry.id === id))]);
      setResult({ workouts: history.stored ?? 0, expected: history.expected ?? null, routines: copies.length, more });
      refreshTraining(true);
      loadCatalog(true);
    };
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível trazer agora.');
    }
    setStep(null);
  };

  const missing = result && result.expected !== null && result.workouts < result.expected;
  return (
    <>
      <Card title="O que vem para o Norbi">
        <Muted>Todos os treinos feitos, os seus exercícios e as suas rotinas. Nada muda no Hevy, e repetir não duplica.</Muted>
        {step ? <Muted>{step}</Muted> : null}
        <Button busy={step !== null} label={step ? 'Trazendo…' : result ? 'Trazer de novo' : 'Trazer tudo'} onPress={() => void bring()} />
        <Alert>{error}</Alert>
      </Card>
      {result ? (
        <Card title={missing || result.more ? 'Confira antes de desligar o Hevy' : 'Tudo aqui'}>
          <Row label="Treinos guardados" value={result.expected === null ? String(result.workouts) : `${result.workouts} de ${result.expected}`} />
          <Row label="Rotinas" value={String(result.routines)} />
          {missing ? <Muted>O Hevy informa mais treinos do que chegou. Não desligue ainda.</Muted> : null}
          {result.more ? <Muted>Pode haver mais rotinas no Hevy.</Muted> : null}
        </Card>
      ) : null}
    </>
  );
}

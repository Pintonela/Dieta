import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { Choice, MultiChoice, TextField } from '@/components/form';
import { Alert, Button, Card, More, Muted, Row, Screen, StateCard, WithSnapshot } from '@/components/ui';
import { buildSendScript } from '@/data/cloud-workouts';
import { useOrbe } from '@/data/orbe-provider';
import { getLibrary } from '@/data/use-library';
import { EQUIPMENT, EXERCISE_TYPES, labelOf, MUSCLES, newRequestId, optionsOf, outcomeOf, problemOf, type NewExercise, type SendOutcome } from '@/domain/training-catalog';

const close = () => (router.canGoBack() ? router.back() : router.replace('/exercicios'));

const MESSAGES: Partial<Record<SendOutcome, string>> = {
  login: 'Sua sessão terminou. Nada foi enviado: entre de novo.',
  missing: 'O servidor ainda não permite criar exercícios. Nada foi enviado.',
  exists: 'Você já tem um exercício com esse nome no Hevy.',
  limit: 'Sua conta do Hevy chegou ao limite de exercícios criados. Nada foi criado.',
  rejected: 'O Hevy recusou o exercício. Nada foi criado.',
};

export default function NewExerciseScreen() {
  const { snapshot, readTraining, loadCatalog } = useOrbe();
  const { base, title } = useLocalSearchParams<{ base?: string; title?: string }>();
  // Com `base`, o formulário já vem preenchido com um exercício da lista aberta; com `title`, só o nome.
  const [form, setForm] = useState<NewExercise>(() => {
    const from = base ? getLibrary().find(({ id }) => id === base) : undefined;
    return { title: from?.title ?? title?.slice(0, 100) ?? '', type: from?.type ?? '', muscle: from?.muscle ?? '', equipment: from?.equipment ?? '', otherMuscles: from?.otherMuscles ?? [] };
  });
  const [step, setStep] = useState<1 | 2 | 3 | 'review' | 'sending' | 'done' | 'unknown'>(1);
  const [message, setMessage] = useState<string | null>(null);
  // O mesmo código acompanha todas as tentativas deste formulário.
  const [requestId] = useState(newRequestId);
  const sending = useRef(false);
  const change = (values: Partial<NewExercise>) => {
    setForm({ ...form, ...values });
    setMessage(null);
  };

  const forward = () => {
    // `problemOf` confere na ordem dos passos: o primeiro problema é o deste passo, se ele estiver incompleto.
    const complete = step === 1 ? form.title.trim() && form.type : step === 2 ? form.muscle : false;
    const problem = complete ? null : problemOf(form);
    setMessage(problem);
    if (!problem) setStep(step === 1 ? 2 : step === 2 ? 3 : 'review');
  };
  const back = () => {
    setMessage(null);
    if (step === 2 || step === 3) setStep(step === 2 ? 1 : 2);
    else if (step === 'review') setStep(3);
    else close();
  };

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setMessage(null);
    setStep('sending');
    const outcome = outcomeOf(await readTraining(buildSendScript('catalog/create', { ...form, title: form.title.trim(), requestId })));
    sending.current = false;
    if (outcome === 'ok' || outcome === 'unknown') {
      setStep(outcome === 'ok' ? 'done' : 'unknown');
      loadCatalog(true);
      return;
    }
    setMessage(MESSAGES[outcome] ?? 'Não foi possível criar. Nada foi enviado.');
    // Nome repetido se corrige no primeiro passo; o resto, tentando de novo.
    setStep(outcome === 'exists' ? 1 : 'review');
  };

  const cloud = snapshot?.source === 'cloud';
  const reviewing = step === 'review' || step === 'sending';
  const login = message === MESSAGES.login;
  const footer = !cloud || step === 'done' || step === 'unknown' ? undefined : (
    <>
      <Alert>{message}</Alert>
      {reviewing ? (
        <>
          {login ? <Button label="Entrar de novo" onPress={() => router.push('/conectar')} /> : null}
          <Button variant={login ? 'quiet' : 'primary'} busy={step === 'sending'} label={step === 'sending' ? 'Criando…' : 'Criar no Hevy'} onPress={send} />
        </>
      ) : <Button label={step === 3 ? 'Conferir' : 'Continuar'} onPress={forward} />}
    </>
  );

  return (
    // A chave volta a rolagem ao topo a cada passo.
    <Screen
      key={typeof step === 'number' ? step : 'end'}
      title="Criar exercício"
      subtitle={cloud && typeof step === 'number' ? `Passo ${step} de 3` : 'Vai para a sua conta do Hevy'}
      onBack={back}
      footer={footer}>
      <WithSnapshot>
        {() => {
          if (!cloud) return <StateCard text="Entre na nuvem para criar exercícios." action="Entrar" onPress={() => router.push('/conectar')} />;
          if (step === 'done') return <Card title="Exercício criado"><Muted>{form.title.trim()} já está no Hevy e aparece na lista em instantes.</Muted><Button label="Ver exercícios" onPress={close} /></Card>;
          if (step === 'unknown') {
            return (
              <Card title="Não deu para confirmar">
                <Muted>O pedido saiu, mas a resposta não voltou. Para não criar repetido, ele não será enviado de novo. Procure por “{form.title.trim()}” na lista daqui a um minuto.</Muted>
                <Button label="Ver exercícios" onPress={close} />
              </Card>
            );
          }
          if (step === 1) {
            return (
              <>
                <Card title="Qual é o exercício?">
                  <TextField label="Nome" value={form.title} onChange={(value) => change({ title: value })} maxLength={100} />
                  <Choice required label="O que você anota em cada série" options={optionsOf(EXERCISE_TYPES)} value={form.type} onChange={(type) => change({ type })} />
                </Card>
                <Button variant="quiet" label="Cancelar" onPress={close} />
              </>
            );
          }
          if (step === 2) {
            return (
              <Card title="Que músculo ele trabalha?">
                <Choice required label="Músculo principal" options={optionsOf(MUSCLES)} value={form.muscle} onChange={(muscle) => change({ muscle, otherMuscles: form.otherMuscles.filter((entry) => entry !== muscle) })} />
                <More label={`Também trabalha (opcional)${form.otherMuscles.length ? `: ${form.otherMuscles.length}` : ''}`}>
                  <MultiChoice label="Toque em todos os que ajudam" options={optionsOf(MUSCLES).filter(({ value }) => value !== form.muscle)} values={form.otherMuscles} onChange={(otherMuscles) => change({ otherMuscles })} />
                </More>
              </Card>
            );
          }
          if (step === 3) {
            return (
              <Card title="O que você usa?">
                <Choice required label="Equipamento" options={optionsOf(EQUIPMENT)} value={form.equipment} onChange={(equipment) => change({ equipment })} />
              </Card>
            );
          }
          return (
            <>
              <Card title="Confira antes de criar">
                <Row label="Nome" detail={form.title.trim()} value="" />
                <Row label="Você anota" detail={labelOf(EXERCISE_TYPES, form.type) ?? undefined} value="" />
                <Row label="Músculo principal" value={labelOf(MUSCLES, form.muscle) ?? '—'} />
                {form.otherMuscles.length ? <Row label="Também trabalha" detail={form.otherMuscles.map((muscle) => labelOf(MUSCLES, muscle)).join(', ')} value="" /> : null}
                <Row label="Equipamento" value={labelOf(EQUIPMENT, form.equipment) ?? '—'} />
                <Muted>Depois de criado, só dá para editar ou excluir no aplicativo do Hevy.</Muted>
              </Card>
              {step === 'sending' ? null : <Button variant="quiet" label="Corrigir" onPress={() => { setMessage(null); setStep(1); }} />}
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

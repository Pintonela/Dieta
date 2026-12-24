import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { Choice, MultiChoice, TextField } from '@/components/form';
import { Alert, Button, Card, Muted, Row, Screen, WithSnapshot } from '@/components/ui';
import { buildSendScript } from '@/data/cloud-workouts';
import { useOrbe } from '@/data/orbe-provider';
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
  const [form, setForm] = useState<NewExercise>({ title: '', type: '', muscle: '', equipment: '', otherMuscles: [] });
  const [step, setStep] = useState<'form' | 'review' | 'sending' | 'done' | 'unknown'>('form');
  const [message, setMessage] = useState<string | null>(null);
  // O mesmo código acompanha todas as tentativas deste formulário.
  const [requestId] = useState(newRequestId);
  const sending = useRef(false);
  const change = (values: Partial<NewExercise>) => {
    setForm({ ...form, ...values });
    setMessage(null);
  };

  const review = () => {
    const problem = problemOf(form);
    setMessage(problem);
    if (!problem) setStep('review');
  };

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setStep('sending');
    const outcome = outcomeOf(await readTraining(buildSendScript('catalog/create', { ...form, title: form.title.trim(), requestId })));
    sending.current = false;
    if (outcome === 'ok' || outcome === 'unknown') {
      setStep(outcome === 'ok' ? 'done' : 'unknown');
      loadCatalog(true);
      return;
    }
    setMessage(MESSAGES[outcome] ?? 'Não foi possível criar. Nada foi enviado.');
    setStep('form');
  };

  return (
    <Screen title="Criar exercício" subtitle="Vai para a sua conta do Hevy" onBack={close}>
      <WithSnapshot>
        {() => {
          if (snapshot?.source !== 'cloud') return <Card><Muted>Entre na nuvem para criar exercícios.</Muted><Button label="Entrar" onPress={() => router.push('/conectar')} /></Card>;
          if (step === 'done') return <Card title="Exercício criado"><Muted>{form.title.trim()} já está no Hevy e aparece na lista em instantes.</Muted><Button label="Ver exercícios" onPress={close} /></Card>;
          if (step === 'unknown') {
            return (
              <Card title="Não deu para confirmar">
                <Muted>O pedido saiu, mas a resposta não voltou. Para não criar repetido, ele não será enviado de novo. Procure por “{form.title.trim()}” na lista daqui a um minuto.</Muted>
                <Button label="Ver exercícios" onPress={close} />
              </Card>
            );
          }
          if (step !== 'form') {
            return (
              <Card title="Confira antes de criar">
                <Row label="Nome" detail={form.title.trim()} value="" />
                <Row label="Você anota" detail={labelOf(EXERCISE_TYPES, form.type) ?? undefined} value="" />
                <Row label="Músculo principal" value={labelOf(MUSCLES, form.muscle) ?? '—'} />
                {form.otherMuscles.length ? <Row label="Também trabalha" detail={form.otherMuscles.map((muscle) => labelOf(MUSCLES, muscle)).join(', ')} value="" /> : null}
                <Row label="Equipamento" value={labelOf(EQUIPMENT, form.equipment) ?? '—'} />
                <Muted>Ele será criado na sua conta do Hevy. Depois, só dá para editar ou excluir no aplicativo do Hevy: por aqui não é possível.</Muted>
                {step === 'sending' ? <Muted>Criando…</Muted> : (
                  <>
                    <Button label="Criar no Hevy" onPress={send} />
                    <Button variant="quiet" label="Corrigir" onPress={() => setStep('form')} />
                  </>
                )}
              </Card>
            );
          }
          return (
            <Card>
              <TextField label="Nome" value={form.title} onChange={(title) => change({ title })} maxLength={100} />
              <Choice required label="O que você anota em cada série" options={optionsOf(EXERCISE_TYPES)} value={form.type} onChange={(type) => change({ type })} />
              <Choice required label="Músculo principal" options={optionsOf(MUSCLES)} value={form.muscle} onChange={(muscle) => change({ muscle, otherMuscles: form.otherMuscles.filter((entry) => entry !== muscle) })} />
              <Choice required label="Equipamento" options={optionsOf(EQUIPMENT)} value={form.equipment} onChange={(equipment) => change({ equipment })} />
              <MultiChoice label="Também trabalha (opcional)" options={optionsOf(MUSCLES).filter(({ value }) => value !== form.muscle)} values={form.otherMuscles} onChange={(otherMuscles) => change({ otherMuscles })} />
              <Alert>{message}</Alert>
              <Button label="Conferir" onPress={review} />
              <Button variant="quiet" label="Cancelar" onPress={close} />
            </Card>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

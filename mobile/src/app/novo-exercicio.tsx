import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { Choice, MultiChoice, TextField } from '@/components/form';
import { Alert, Button, Card, More, Muted, Row, Screen, WithSnapshot } from '@/components/ui';
import { useCatalog } from '@/data/use-catalog';
import { getLibrary } from '@/data/use-library';
import { useSaved } from '@/data/use-saved';
import { newExerciseId, saveExercise } from '@/domain/own-exercises';
import { EQUIPMENT, EXERCISE_TYPES, labelOf, MUSCLES, optionsOf, problemOf, type NewExercise } from '@/domain/training-catalog';

const close = () => (router.canGoBack() ? router.back() : router.replace('/exercicios'));

export default function NewExerciseScreen() {
  const { base, title, editar } = useLocalSearchParams<{ base?: string; title?: string; editar?: string }>();
  const { catalog } = useCatalog();
  const { exercises, changeExercises } = useSaved();
  // Com `base`, o formulário já vem preenchido com um exercício da lista aberta; com `title`, só o nome; com `editar`, um já criado.
  const [typed, setForm] = useState<NewExercise | null>(null);
  const from = editar ? exercises?.find(({ id }) => id === editar) : base ? getLibrary().find(({ id }) => id === base) : undefined;
  const form: NewExercise = typed ?? { title: from?.title ?? title?.slice(0, 100) ?? '', type: from?.type ?? '', muscle: from?.muscle ?? '', equipment: from?.equipment ?? '', otherMuscles: from?.otherMuscles ?? [] };
  const [step, setStep] = useState<1 | 2 | 3 | 'review' | 'done'>(1);
  const [message, setMessage] = useState<string | null>(null);
  // O mesmo código acompanha todas as tentativas: tocar duas vezes não cria dois.
  const [newId] = useState(() => newExerciseId());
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

  const save = () => {
    if (sending.current) return;
    sending.current = true;
    changeExercises((list) => saveExercise(list, form, editar ?? newId, catalog?.exercises)).then(
      () => setStep('done'),
      (cause) => {
        sending.current = false;
        setMessage(cause instanceof Error ? cause.message : 'Não foi possível guardar.');
      },
    );
  };

  const footer = step === 'done' ? undefined : (
    <>
      <Alert>{message}</Alert>
      <Button label={step === 'review' ? (editar ? 'Guardar' : 'Criar exercício') : step === 3 ? 'Conferir' : 'Continuar'} onPress={step === 'review' ? save : forward} />
    </>
  );

  return (
    // A chave volta a rolagem ao topo a cada passo.
    <Screen
      key={typeof step === 'number' ? step : 'end'}
      title={editar ? 'Editar exercício' : 'Criar exercício'}
      subtitle={typeof step === 'number' ? `Passo ${step} de 3` : 'Fica guardado na sua conta'}
      onBack={back}
      footer={footer}>
      <WithSnapshot>
        {() => {
          if (step === 'done') return <Card title={editar ? 'Exercício guardado' : 'Exercício criado'}><Muted>{form.title.trim()} já está na sua lista.</Muted><Button label="Ver exercícios" onPress={close} /></Card>;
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
              <Card title="Confira antes de guardar">
                <Row label="Nome" detail={form.title.trim()} value="" />
                <Row label="Você anota" detail={labelOf(EXERCISE_TYPES, form.type) ?? undefined} value="" />
                <Row label="Músculo principal" value={labelOf(MUSCLES, form.muscle) ?? '—'} />
                {form.otherMuscles.length ? <Row label="Também trabalha" detail={form.otherMuscles.map((muscle) => labelOf(MUSCLES, muscle)).join(', ')} value="" /> : null}
                <Row label="Equipamento" value={labelOf(EQUIPMENT, form.equipment) ?? '—'} />
              </Card>
              <Button variant="quiet" label="Corrigir" onPress={() => { setMessage(null); setStep(1); }} />
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

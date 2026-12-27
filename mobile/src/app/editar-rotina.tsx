import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { TextField } from '@/components/form';
import { Stepper } from '@/components/stepper';
import { Alert, Button, Card, ConfirmButton, Muted, Screen, StateCard, useStyles } from '@/components/ui';
import { closeDraft, editDraft, useDraft } from '@/data/routine-draft';
import { useSaved } from '@/data/use-saved';
import { clock } from '@/domain/live-workout';
import { changeReps, changeRest, changeSeconds, changeSets, checkRoutine, goalNumbers, goalOf, MAX_SETS, moveIn, removeFrom, workSets } from '@/domain/routines';
import type { Routine } from '@/domain/training';

const close = () => (router.canGoBack() ? router.back() : router.replace('/rotinas'));
const ADD = { ios: 'plus', android: 'add', web: 'add' } as const;

/** Criar ou editar uma rotina à mão. Sair sem guardar não perde nada: a lista de rotinas oferece continuar. */
export default function EditRoutineScreen() {
  const draft = useDraft();
  const { changeRoutines } = useSaved();
  const [error, setError] = useState<string | null>(null);
  const { abrir } = useLocalSearchParams<{ abrir?: string }>();
  const [open, setOpen] = useState<number | null>(abrir ? Number(abrir) : null);
  const [busy, setBusy] = useState(false);
  if (!draft) return <Screen title="Rotina" onBack={close}><StateCard text="Escolha na lista a rotina que quer editar." action="Ver minhas rotinas" onPress={() => router.replace('/rotinas')} /></Screen>;
  const { routine, isNew, changed } = draft;
  const save = async () => {
    if (busy) return;
    try {
      const ready = checkRoutine(routine);
      setBusy(true);
      await changeRoutines((list) => {
        // O rascunho pode ser de antes de a pessoa organizar: vale o lugar de agora.
        const now = list.find(({ id }) => id === ready.id);
        return [now ? { ...ready, place: now.place } : ready, ...list.filter(({ id }) => id !== ready.id)];
      });
      closeDraft();
      close();
    } catch (cause) {
      setBusy(false);
      setError(cause instanceof Error ? cause.message : 'Não foi possível guardar.');
    }
  };
  const change = (action: (current: Routine) => Routine) => { setError(null); editDraft(action); };
  return (
    <Screen
      title={isNew ? 'Criar rotina' : 'Editar rotina'}
      subtitle="Escolha os exercícios e as séries"
      onBack={close}
      footer={<><Alert>{error}</Alert><Button busy={busy} label={busy ? 'Guardando…' : 'Guardar rotina'} onPress={save} /></>}>
      <Card><TextField label="Nome da rotina" value={routine.title} onChange={(title) => change((current) => ({ ...current, title }))} maxLength={100} /></Card>
      {routine.exercises.map((exercise, index) => (
        <ExerciseCard
          key={`${exercise.templateId}-${index}`}
          exercise={exercise}
          index={index}
          total={routine.exercises.length}
          open={open === index}
          onToggle={() => setOpen(open === index ? null : index)}
          onMove={(by) => { change((current) => moveIn(current, index, by)); setOpen(index + by); }}
          onRemove={() => { change((current) => removeFrom(current, index)); setOpen(null); }}
          change={change}
        />
      ))}
      {routine.exercises.length ? null : <Muted>Sua rotina ainda está vazia. Adicione o primeiro exercício.</Muted>}
      <Button variant="quiet" icon={ADD} label="Adicionar exercício" onPress={() => router.push({ pathname: '/exercicios', params: { rotina: 'novo' } })} />
      {changed ? <ConfirmButton label="Descartar mudanças" confirm="Descartar" explanation={isNew ? 'Esta rotina nova será apagada.' : 'A rotina volta a ser como estava guardada.'} onConfirm={() => { closeDraft(); close(); }} /> : null}
      {isNew ? null : <ConfirmButton label="Apagar rotina" confirm="Apagar" explanation="A rotina sai da sua lista. Os treinos que você já fez continuam no histórico." onConfirm={() => { changeRoutines((list) => list.filter(({ id }) => id !== routine.id)).then(() => { closeDraft(); close(); }, () => setError('Não foi possível apagar agora.')); }} />}
    </Screen>
  );
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const restText = (seconds: number | null) => (seconds ? clock(seconds) : 'Sem descanso');

function ExerciseCard({ exercise, index, total, open, onToggle, onMove, onRemove, change }: {
  exercise: Routine['exercises'][number]; index: number; total: number; open: boolean;
  onToggle: () => void; onMove: (by: 1 | -1) => void; onRemove: () => void; change: (action: (routine: Routine) => Routine) => void;
}) {
  const styles = useStyles();
  const goal = goalOf(exercise);
  const { from, to, seconds } = goalNumbers(exercise);
  const sets = workSets(exercise);
  const warmups = (exercise.sets?.length ?? 0) - sets;
  const target = goal === 'reps' ? (from === null && to === null ? null : `${from === to ? from : `${from ?? '?'} a ${to ?? '?'}`} repetições`) : goal === 'tempo' && seconds !== null ? clock(seconds) : null;
  const summary = [plural(sets, 'série', 'séries'), target, exercise.restSeconds ? `descanso ${restText(exercise.restSeconds)}` : null].filter(Boolean).join(' · ');
  return (
    <Card>
      <View style={styles.rowLabel}>
        <Text style={styles.cardTitle}>{index + 1}. {exercise.title}</Text>
        <Text style={styles.small}>{summary}</Text>
        {warmups ? <Text style={styles.small}>Mais {plural(warmups, 'série de aquecimento', 'séries de aquecimento')}</Text> : null}
      </View>
      <Button variant="quiet" label={open ? 'Pronto' : 'Ajustar'} onPress={onToggle} />
      {open ? (
        <>
          <Text style={styles.muted}>Séries</Text>
          <Stepper label="séries" value={String(sets)} canLess={sets > 1} onLess={() => change((current) => changeSets(current, index, -1))} onMore={() => { if ((exercise.sets?.length ?? 0) < MAX_SETS) change((current) => changeSets(current, index, 1)); }} />
          {goal === 'reps' ? (
            <>
              <Text style={styles.muted}>Repetições: de</Text>
              <Stepper label="repetições, mínimo" value={from === null ? '—' : String(from)} canLess={from !== null && from > 1} onLess={() => change((current) => changeReps(current, index, 'from', -1))} onMore={() => change((current) => changeReps(current, index, 'from', 1))} />
              <Text style={styles.muted}>até</Text>
              <Stepper label="repetições, máximo" value={to === null ? '—' : String(to)} canLess={to !== null && to > 1} onLess={() => change((current) => changeReps(current, index, 'to', -1))} onMore={() => change((current) => changeReps(current, index, 'to', 1))} />
            </>
          ) : goal === 'tempo' ? (
            <>
              <Text style={styles.muted}>Tempo de cada série</Text>
              <Stepper label="tempo" value={seconds === null ? '—' : clock(seconds)} canLess={seconds !== null && seconds > 5} onLess={() => change((current) => changeSeconds(current, index, -1))} onMore={() => change((current) => changeSeconds(current, index, 1))} />
            </>
          ) : null}
          <Text style={styles.muted}>Descanso entre as séries</Text>
          <Stepper label="descanso" value={restText(exercise.restSeconds)} canLess={Boolean(exercise.restSeconds)} onLess={() => change((current) => changeRest(current, index, -1))} onMore={() => change((current) => changeRest(current, index, 1))} />
          {index > 0 ? <Button variant="quiet" label="Fazer antes" onPress={() => onMove(-1)} /> : null}
          {index < total - 1 ? <Button variant="quiet" label="Fazer depois" onPress={() => onMove(1)} /> : null}
          <Button variant="quiet" label="Trocar por outro" onPress={() => router.push({ pathname: '/exercicios', params: { rotina: String(index), from: exercise.templateId ?? '', fromTitle: exercise.title } })} />
          <Button variant="quiet" label="Tirar da rotina" onPress={onRemove} />
        </>
      ) : null}
    </Card>
  );
}

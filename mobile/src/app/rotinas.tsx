import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Alert, Button, Card, Muted, Row, Screen, styles, WithSnapshot } from '@/components/ui';
import { READ_ROUTINES_SCRIPT } from '@/data/cloud-workouts';
import { useLive } from '@/data/live-provider';
import { useCatalog, useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { startRoutine } from '@/domain/live-workout';
import { describeReadFailure, groupTargets, parseRoutines, type Routine } from '@/domain/training';
import { SET_NAMES } from '@/domain/workouts';
import { colors } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

export default function RoutinesScreen() {
  // `changed` muda depois de uma substituição e faz a lista ser lida de novo.
  const { changed } = useLocalSearchParams<{ changed?: string }>();
  return (
    <Screen title="Rotinas" subtitle="Toque em Começar para treinar" onBack={close}>
      <WithSnapshot>
        {(snapshot) => (
          <>
            {snapshot.source === 'cloud' ? <Routines key={changed} /> : <Card><Muted>Entre na nuvem para ver suas rotinas.</Muted><Button label="Entrar e buscar" onPress={() => router.push('/conectar')} /></Card>}
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}

function Routines() {
  const { live } = useLive();
  // Diz o que cada exercício anota: carga, repetições, tempo ou distância.
  useCatalog();
  const read = useTrainingRead(READ_ROUTINES_SCRIPT, parseRoutines);
  const failure = read.failure ? describeReadFailure(read.failure) : null;
  if (!read.data) {
    return (
      <Card>
        <Muted>{failure?.message ?? 'Buscando suas rotinas…'}</Muted>
        {failure?.action ? <Button label={failure.action} onPress={read.failure === 'login' ? () => router.push('/conectar') : read.retry} /> : null}
      </Card>
    );
  }
  const { routines, more } = read.data;
  if (!routines.length) return <Card><Muted>Você ainda não tem rotinas no Hevy.</Muted></Card>;
  return (
    <>
      {live ? <Card title="Treino em andamento"><Muted>Conclua ou descarte “{live.title}” antes de começar outro.</Muted><Button label="Continuar treino" onPress={() => router.push('/treino')} /></Card> : null}
      {routines.map((routine) => <RoutineCard key={routine.id} routine={routine} />)}
      <Muted>{more ? 'Pode haver mais rotinas no Hevy. ' : ''}O que você mudar durante o treino vale só para ele. Para criar rotinas ou mudar as séries delas, use o aplicativo do Hevy.</Muted>
    </>
  );
}

function RoutineCard({ routine }: { routine: Routine }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { live, begin } = useLive();
  const { catalog, training } = useOrbe();
  const start = () => {
    try {
      begin(startRoutine(routine, catalog?.exercises ?? [], training));
      router.push('/treino');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível começar.');
    }
  };
  const count = routine.exercises.length;
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        disabled={!count}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.row, styles.checkRow, pressed && styles.pressed]}>
        <View style={styles.rowLabel}>
          <Text style={styles.cardTitle}>{routine.title}</Text>
          <Text style={styles.small}>{count ? `${count} ${count === 1 ? 'exercício' : 'exercícios'}` : 'Sem exercícios'}</Text>
        </View>
        {count ? <Text style={local.toggle}>{open ? 'Fechar' : 'Ver'}</Text> : null}
      </Pressable>
      {live === null && count ? <Button label="Começar treino" onPress={start} /> : null}
      <Alert>{error}</Alert>
      {open ? routine.exercises.map((exercise, index) => {
        const { templateId, title } = exercise;
        return (
          <View key={index} style={styles.section}>
            <Row
              strong
              label={title}
              detail={exercise.restSeconds ? `Descanso de ${exercise.restSeconds} s` : undefined}
              value={exercise.sets === null ? '—' : `${exercise.sets.length} ${exercise.sets.length === 1 ? 'série' : 'séries'}`}
            />
            {groupTargets(exercise.sets ?? []).map((group) => (
              <Row key={group.label} label={group.label} detail={group.type && group.type !== 'normal' ? SET_NAMES[group.type] : undefined} value={group.target ?? '—'} />
            ))}
            {templateId ? (
              <Button variant="quiet" label={`Substituir ${title}`} onPress={() => router.push({ pathname: '/exercicios', params: { routineId: routine.id, index: String(index), from: templateId, fromTitle: title } })} />
            ) : null}
          </View>
        );
      }) : null}
    </Card>
  );
}

const local = StyleSheet.create({
  toggle: { color: colors.purpleBright, fontSize: 14, fontWeight: '700' },
});

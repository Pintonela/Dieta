import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Muted, Row, Screen, styles, WithSnapshot } from '@/components/ui';
import { READ_ROUTINES_SCRIPT } from '@/data/cloud-workouts';
import { useTrainingRead } from '@/data/orbe-provider';
import { describeReadFailure, groupTargets, parseRoutines, type Routine } from '@/domain/training';
import { SET_NAMES } from '@/domain/workouts';
import { colors } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

export default function RoutinesScreen() {
  // `changed` muda depois de uma substituição e faz a lista ser lida de novo.
  const { changed } = useLocalSearchParams<{ changed?: string }>();
  return (
    <Screen title="Rotinas" subtitle="Seus treinos planejados no Hevy">
      <WithSnapshot>
        {(snapshot) => (
          <>
            {snapshot.source === 'cloud' ? <Routines key={changed} /> : <Card><Muted>Entre na nuvem para ver suas rotinas.</Muted><Button label="Entrar e buscar" onPress={() => router.push('/conectar')} /></Card>}
            <Button variant="quiet" label="Voltar" onPress={close} />
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}

function Routines() {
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
      {routines.map((routine) => <RoutineCard key={routine.id} routine={routine} />)}
      <Muted>{more ? 'Pode haver mais rotinas no Hevy. ' : ''}Aqui você substitui exercícios. Para mudar séries e cargas, use o aplicativo do Hevy.</Muted>
    </>
  );
}

function RoutineCard({ routine }: { routine: Routine }) {
  const [open, setOpen] = useState(false);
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

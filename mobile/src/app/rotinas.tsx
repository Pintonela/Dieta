import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Alert, Button, Card, More, MenuTile, Muted, Row, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { READ_ROUTINES_SCRIPT } from '@/data/cloud-workouts';
import { useLive } from '@/data/live-provider';
import { useCatalog, useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { usePlans } from '@/data/use-plans';
import { startRoutine } from '@/domain/live-workout';
import { describeReadFailure, groupTargets, parseRoutines, type Routine } from '@/domain/training';
import { groupPlans, minutesOf } from '@/domain/workout-plan';
import { SET_NAMES } from '@/domain/workouts';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

export default function RoutinesScreen() {
  // `changed` muda depois de uma substituição e faz a lista ser lida de novo.
  const { changed } = useLocalSearchParams<{ changed?: string }>();
  return (
    <Screen title="Rotinas" subtitle="Escolha uma e comece" onBack={close}>
      <WithSnapshot>
        {(snapshot) => (
          <>
            <SavedPlans />
            {snapshot.source === 'cloud' ? <Routines key={changed} /> : <StateCard text="Entre na nuvem para ver suas rotinas." action="Entrar e buscar" onPress={() => router.push('/conectar')} />}
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}

/** Treinos montados pelo Norbi, guardados neste aparelho. */
function SavedPlans() {
  const { plans } = usePlans();
  const { single, weeks } = groupPlans(plans ?? []);
  return (
    <>
      <MenuTile highlight icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} label="Criar treino com o Norbi" detail="Responda e receba pronto" onPress={() => router.push('/novo-treino')} />
      {weeks.map((days) => <MenuTile key={days[0].week!.id} icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} label={days[0].week!.title} detail={[...new Set(days.map(({ title }) => title.replace(/^Treino \d+: /, '')))].join(', ')} onPress={() => router.push({ pathname: '/novo-treino', params: { semana: days[0].week!.id } })} />)}
      {single.map((plan) => <MenuTile key={plan.id} icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} label={plan.title} detail={`${minutesOf(plan.exercises)} minutos · ${plan.exercises.length} exercícios`} onPress={() => router.push({ pathname: '/novo-treino', params: { ver: plan.id } })} />)}
    </>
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
      <StateCard
        busy={!failure}
        text={failure?.message ?? 'Buscando suas rotinas…'}
        action={failure?.action ?? undefined}
        onPress={read.failure === 'login' ? () => router.push('/conectar') : read.retry}
      />
    );
  }
  const { routines, more } = read.data;
  if (!routines.length) return <StateCard text="Você ainda não tem rotinas. Crie a primeira no aplicativo do Hevy." />;
  return (
    <>
      {live ? <Card title="Treino em andamento"><Muted>Conclua ou descarte “{live.title}” antes de começar outro.</Muted><Button label="Continuar treino" onPress={() => router.push('/treino')} /></Card> : null}
      {routines.map((routine) => <RoutineCard key={routine.id} routine={routine} />)}
      <Muted>{more ? 'Pode haver mais rotinas no Hevy. ' : ''}Para mudar as rotinas do Hevy, use o aplicativo do Hevy.</Muted>
    </>
  );
}

function RoutineCard({ routine }: { routine: Routine }) {
  const styles = useStyles();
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
        {count ? <Text style={styles.linkLabel}>{open ? 'Fechar' : 'Ver exercícios'}</Text> : null}
      </Pressable>
      {live === null && count ? <Button label="Começar treino" onPress={start} /> : null}
      <Alert>{error}</Alert>
      {open ? routine.exercises.map((exercise, index) => {
        return (
          <View key={index} style={styles.section}>
            <Row
              strong
              label={exercise.title}
              detail={exercise.restSeconds ? `Descanso de ${exercise.restSeconds} s` : undefined}
              value={exercise.sets === null ? '—' : `${exercise.sets.length} ${exercise.sets.length === 1 ? 'série' : 'séries'}`}
            />
            {groupTargets(exercise.sets ?? []).map((group) => (
              <Row key={group.label} label={group.label} detail={group.type && group.type !== 'normal' && group.type !== 'warmup' ? SET_NAMES[group.type] : undefined} value={group.target ?? '—'} />
            ))}
          </View>
        );
      }) : null}
      {open && routine.exercises.some(({ templateId }) => templateId) ? (
        <View style={styles.section}>
          <More label="Editar rotina">
            <Muted>A troca muda a rotina no Hevy. Você confere antes de gravar.</Muted>
            {routine.exercises.map(({ templateId, title }, index) => (templateId ? (
              <Button key={index} variant="quiet" label={`Substituir ${title}`} onPress={() => router.push({ pathname: '/exercicios', params: { routineId: routine.id, index: String(index), from: templateId, fromTitle: title } })} />
            ) : null))}
          </More>
        </View>
      ) : null}
    </Card>
  );
}

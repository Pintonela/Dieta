import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Alert, Button, Card, MenuTile, More, Muted, Row, Screen, useStyles, WithSnapshot } from '@/components/ui';
import { useOpenWorkout } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { closeDraft, openDraft, useDraft } from '@/data/routine-draft';
import { useCatalog } from '@/data/use-catalog';
import { useSaved } from '@/data/use-saved';
import { getLibrary, loadLibrary } from '@/data/use-library';
import { startRoutine } from '@/domain/live-workout';
import { groupTargets, type Routine } from '@/domain/training';
import { groupRoutines } from '@/domain/routine-groups';
import { newRoutine } from '@/domain/routines';
import { groupPlans, minutesOf } from '@/domain/workout-plan';
import { SET_NAMES } from '@/domain/workouts';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

export default function RoutinesScreen() {
  return (
    <Screen scene="rosca" title="Rotinas" subtitle="Escolha uma e comece" onBack={close}>
      <WithSnapshot>
        {(snapshot) => (
          <Mine cloud={snapshot.source === 'cloud'} />
        )}
      </WithSnapshot>
    </Screen>
  );
}

type Saved = ReturnType<typeof useSaved>;
const ADD = { ios: 'plus', android: 'add', web: 'add' } as const;

function Mine({ cloud }: { cloud: boolean }) {
  const saved = useSaved();
  const { live } = useOpenWorkout();
  const draft = useDraft();
  const { single, weeks } = groupPlans(saved.plans ?? []);
  const [loose, ...groups] = groupRoutines(saved.routines ?? []);
  const create = () => {
    openDraft(newRoutine(), true);
    router.push('/editar-rotina');
  };
  return (
    <>
      {live ? <Card title="Treino em andamento"><Muted>Conclua ou descarte “{live.title}” antes de começar outro.</Muted><Button label="Continuar treino" onPress={() => router.push('/treino')} /></Card> : null}
      {draft?.changed ? (
        <Card title="Rotina ainda não guardada">
          <Muted>{draft.routine.title || 'Rotina sem nome'}</Muted>
          <Button label="Continuar editando" onPress={() => router.push('/editar-rotina')} />
          <Button variant="quiet" label="Descartar" onPress={closeDraft} />
        </Card>
      ) : <Button icon={ADD} label="Criar rotina" onPress={create} />}
      <MenuTile highlight icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} label="Criar treino com o Norbi" detail="Responda e receba pronto" onPress={() => router.push('/novo-treino')} />
      {(saved.routines?.length ?? 0) > 1 ? <Button variant="quiet" icon={{ ios: 'line.3.horizontal', android: 'drag_handle', web: 'drag_handle' }} label="Organizar e agrupar" onPress={() => router.push('/organizar')} /> : null}
      {loose.routines.map((routine) => <RoutineCard key={routine.id} routine={routine} />)}
      {groups.map(({ title, routines }) => <More key={title} label={`${title} (${routines.length})`}>{routines.map((routine) => <RoutineCard key={routine.id} routine={routine} />)}</More>)}
      {weeks.map((days) => <MenuTile key={days[0].week!.id} icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} label={days[0].week!.title} detail={[...new Set(days.map(({ title }) => title.replace(/^Treino \d+: /, '')))].join(', ')} onPress={() => router.push({ pathname: '/novo-treino', params: { semana: days[0].week!.id } })} />)}
      {single.map((plan) => <MenuTile key={plan.id} icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} label={plan.title} detail={`${minutesOf(plan.exercises)} minutos · ${plan.exercises.length} exercícios`} onPress={() => router.push({ pathname: '/novo-treino', params: { ver: plan.id } })} />)}
      <SavedStatus saved={saved} cloud={cloud} />
    </>
  );
}

/** Onde estão guardadas as rotinas e o que falta enviar. */
function SavedStatus({ saved, cloud }: { saved: Saved; cloud: boolean }) {
  if (!saved.routines?.length && !saved.plans?.length) return cloud ? null : <Muted>O que você criar fica guardado neste aparelho.</Muted>;
  if (!cloud) return <Muted>Guardado só neste aparelho. Entre na nuvem para ter em outros.</Muted>;
  if (saved.state === 'syncing') return <Muted>Guardando na nuvem…</Muted>;
  if (saved.state === 'login') return <><Muted>Guardado neste aparelho. Entre de novo para enviar à nuvem.</Muted><Button variant="quiet" label="Entrar de novo" onPress={() => router.push('/conectar')} /></>;
  if (saved.state === 'missing') return <Muted>Guardado neste aparelho. A nuvem ainda não recebe rotinas.</Muted>;
  if (saved.state === 'failed') return <><Muted>Guardado neste aparelho. Não foi possível falar com a nuvem agora.</Muted><Button variant="quiet" label="Tentar de novo" onPress={() => { saved.sync(); }} /></>;
  return <Muted>{saved.plans?.some((plan) => plan.answers.care?.areas.length) ? 'Guardado na nuvem. Treinos com cuidado do corpo ficam só neste aparelho.' : 'Guardado na nuvem.'}</Muted>;
}

function RoutineCard({ routine }: { routine: Routine }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { live, begin } = useOpenWorkout();
  const { training } = useOrbe();
  // Diz o que cada exercício anota: carga, repetições, tempo ou distância.
  const { catalog } = useCatalog();
  const start = async () => {
    try {
      await loadLibrary();
      const known = [...(catalog?.exercises ?? []), ...getLibrary()];
      begin(startRoutine(routine, known, training));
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
        aria-expanded={open}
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
      <Button variant="quiet" label="Editar rotina" onPress={() => { openDraft(routine); router.push('/editar-rotina'); }} />
    </Card>
  );
}

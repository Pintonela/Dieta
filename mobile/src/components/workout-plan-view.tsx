import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Page, SourceList } from '@/components/nutri-brain';
import { Alert, Button, Card, ConfirmButton, LinkButton, More, Muted, useStyles } from '@/components/ui';
import { useLive } from '@/data/live-provider';
import { useCatalog, useOrbe } from '@/data/orbe-provider';
import { findInLibrary, getLibrary } from '@/data/use-library';
import { CareWarning } from '@/components/body-care';
import { cares } from '@/domain/body-care';
import { exercisesOf } from '@/domain/training';
import { mergeExercises, type Catalog } from '@/domain/training-catalog';
import { describeSets, KINDS, minutesOf, removeFromPlan, startPlan, swapInPlan, type Links, type PlanExercise, type WorkoutPlan } from '@/domain/workout-plan';
import { WARM_SHARE, type Training } from '@/domain/workouts';
import { themed, radius, spacing } from '@/theme';

/** Liga a lista aberta aos exercícios do Hevy, para o treino poder ser gravado lá. */
export function useTools(catalog: Catalog | null, training: Training | null) {
  return useMemo(() => {
    const links: Links = new Map();
    for (const item of mergeExercises(catalog?.exercises ?? [], training ? exercisesOf(training.workouts) : [])) {
      const same = findInLibrary(item);
      const sessions = item.done?.sessions ?? 0;
      if (same && sessions >= (links.get(same.id)?.sessions ?? 0)) links.set(same.id, { id: item.id, title: item.title, type: item.type, sessions });
    }
    return { library: getLibrary(), links };
  }, [catalog, training]);
}

export function Progress({ at, count }: { at: number; count: number }) {
  const styles = useStyles();
  const local = useLocal();
  return (
    <View accessible accessibilityLabel={`Passo ${at + 1} de ${count}`} style={local.progress}>
      <Text style={styles.muted}>Passo {at + 1} de {count}</Text>
      <View style={local.segments}>{Array.from({ length: count }, (_, index) => <View key={index} style={[local.segment, index <= at && local.segmentOn]} />)}</View>
    </View>
  );
}

/** Opção grande com explicação embaixo. */
export function Option({ label, detail, on, radio, onPress }: { label: string; detail: string; on: boolean; radio?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole={radio ? 'radio' : 'checkbox'} accessibilityState={{ checked: on }} aria-checked={on} onPress={onPress} style={({ pressed }) => [styles.tile, on && styles.tileOn, pressed && styles.pressed]}>
      <View style={[styles.check, on && styles.checkOn]}>{on ? <Text style={styles.checkMark}>✓</Text> : null}</View>
      <View style={styles.rowLabel}><Text style={styles.cardTitle}>{label}</Text><Text style={styles.small}>{detail}</Text></View>
    </Pressable>
  );
}

/** Com `onEdit`, o treino faz parte de uma semana ainda não guardada: cada mudança volta para ela na hora. */
export function PlanView({ initial, saved, notice, onKeep, onEdit, onBack, onDelete }: { initial: WorkoutPlan; saved?: boolean; notice: string | null; onKeep?: (plan: WorkoutPlan) => Promise<void>; onEdit?: (plan: WorkoutPlan) => void; onBack: () => void; onDelete?: () => void }) {
  const styles = useStyles();
  const { training, snapshot } = useOrbe();
  const { catalog } = useCatalog();
  const tools = useTools(catalog, training);
  const { live, begin } = useLive();
  const [plan, setPlan] = useState(initial);
  const [kept, setKept] = useState(Boolean(saved));
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const edit = (next: WorkoutPlan | null) => {
    setError(next ? null : 'Não há outra opção parecida para trocar.');
    if (!next) return;
    setPlan(next);
    setKept(false);
    onEdit?.(next);
  };
  const keep = () => onKeep?.(plan).then(() => { setKept(true); setError(null); }, () => setError('Não foi possível guardar neste aparelho.'));
  const outside = snapshot?.source === 'cloud' && catalog ? plan.exercises.filter(({ id, libraryId }) => id === libraryId) : [];
  // A sequência de cuidado abre e fecha o treino, separada das outras partes.
  const has = (kind: string, care: boolean) => plan.exercises.some((exercise) => exercise.kind === kind && Boolean(exercise.care) === care);
  const sections = [
    { key: 'antes', value: 'mobilidade', label: 'Cuidado com o corpo: antes', what: 'Prepara a parte do corpo que você disse que incomoda. Faça devagar e pare se doer.', care: true },
    ...KINDS.map(({ value, label, what }) => ({ key: value as string, value: value as string, label, what, care: false })),
    { key: 'depois', value: 'alongamento', label: 'Cuidado com o corpo: depois', what: 'Alongamentos leves para terminar. Faça devagar e pare se doer.', care: true },
  ].filter(({ value, care }) => has(value, care));
  return (
    <Page title={plan.title} subtitle={`${minutesOf(plan.exercises)} minutos · ${plan.exercises.length} ${plan.exercises.length === 1 ? 'exercício' : 'exercícios'}`} onBack={onBack}
      footer={
        <>
          <Alert>{error}</Alert>
          {live ? <Button label="Continuar treino aberto" onPress={() => router.push('/treino')} /> : <Button label="Começar agora" disabled={live === undefined} onPress={() => { begin(startPlan(plan, training)); router.push('/treino'); }} />}
          {onEdit ? null : kept ? <Muted>Guardado neste aparelho, em Rotinas.</Muted> : <Button variant="quiet" label="Guardar treino" onPress={keep} />}
        </>
      }>
      {live ? <Muted>Conclua ou descarte “{live.title}” antes de começar outro.</Muted> : null}
      {notice ? <Card><Muted>{notice}</Muted></Card> : null}
      {cares(plan.answers.care) ? <CareWarning /> : null}
      {sections.map(({ key, value, label, what, care }) => (
        <Card key={key} title={label} help={what}>
          {plan.exercises.map((exercise, index) => (exercise.kind === value && Boolean(exercise.care) === care ? (
            <PlanRow key={exercise.libraryId} exercise={exercise} open={open === index} onOpen={() => setOpen(open === index ? null : index)}
              onSwap={value === 'endurance' || care ? undefined : () => edit(swapInPlan(plan, index, tools))}
              onRemove={plan.exercises.length > 1 ? () => { setOpen(null); edit(removeFromPlan(plan, index)); } : undefined} />
          ) : null))}
        </Card>
      ))}
      {plan.notes.length ? <Card title="Lembre-se">{plan.notes.map((note) => <Text key={note} style={styles.body}>{note}</Text>)}</Card> : null}
      {plan.rationale ? <Card title="Por que este treino"><Text style={styles.body}>{plan.rationale}</Text><Muted>Texto escrito por IA, que pode errar. Não substitui um profissional.</Muted></Card> : null}
      {outside.length ? <More label="O que não vai para o Hevy"><Card><Muted>Estes ainda não existem na sua conta do Hevy. Você faz normalmente, mas eles não entram no histórico: {outside.map(({ title }) => title).join(', ')}.</Muted></Card></More> : null}
      {plan.sources.length ? <More label="Estudos e referências"><Card><SourceList sources={plan.sources} /><Muted>As práticas de treinador são resumos. Os autores não participam do app.</Muted></Card></More> : null}
      {onDelete ? <ConfirmButton label="Apagar treino" confirm="Apagar" explanation="Este treino sai deste aparelho. Os treinos que você já fez continuam no histórico." onConfirm={onDelete} /> : null}
    </Page>
  );
}

function PlanRow({ exercise, open, onOpen, onSwap, onRemove }: { exercise: PlanExercise; open: boolean; onOpen: () => void; onSwap?: () => void; onRemove?: () => void }) {
  const styles = useStyles();
  const local = useLocal();
  const before = exercise.kind === 'musculacao' ? exercise.sets.filter(({ warmup }) => warmup) : [];
  const prep = before.filter(({ share }) => share && share > WARM_SHARE).length;
  const warm = before.length - prep;
  return (
    <View style={styles.section}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} onPress={onOpen} style={({ pressed }) => [styles.row, styles.checkRow, pressed && styles.pressed]}>
        {exercise.animation ? <Image source={exercise.animation} contentFit="contain" cachePolicy="disk" autoplay={open} style={local.thumb} /> : null}
        <View style={styles.rowLabel}>
          <Text style={styles.cardTitle}>{exercise.title}</Text>
          <Text style={styles.body}>{describeSets(exercise)}</Text>
          {before.length ? <Text style={styles.small}>Antes: {[warm ? 'aquecimento' : null, prep ? `${prep} ${prep === 1 ? 'preparatória' : 'preparatórias'}` : null].filter(Boolean).join(' e ')}</Text> : null}
        </View>
      </Pressable>
      {open ? (
        <>
          <Text style={styles.body}>{exercise.effort}</Text>
          {warm ? <Muted>Aquecimento: bem leve e tranquilo, só para esquentar.</Muted> : null}
          {prep ? <Muted>Preparatórias: poucas repetições, subindo a carga aos poucos até chegar na de trabalho.</Muted> : null}
          <Muted>{[exercise.rest ? `Descanso de ${exercise.rest} segundos` : null].filter(Boolean).join(' · ')}</Muted>
          <LinkButton label="Ver como se faz" onPress={() => router.push({ pathname: '/exercicio', params: { id: exercise.id, title: exercise.title } })} />
          {onSwap ? <Button variant="quiet" label="Trocar por outro" onPress={onSwap} /> : null}
          {onRemove ? <Button variant="quiet" label="Tirar do treino" onPress={onRemove} /> : null}
        </>
      ) : null}
    </View>
  );
}

const useLocal = themed((colors) => ({
  progress: { gap: spacing.sm },
  segments: { flexDirection: 'row', gap: spacing.xs },
  segment: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.border },
  segmentOn: { backgroundColor: colors.progress },
  thumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: '#ffffff' },
}));

import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Choice } from '@/components/form';
import { Stepper } from '@/components/stepper';
import { Alert, Button, Card, ConfirmButton, LinkButton, Muted, Screen, styles } from '@/components/ui';
import { buildSendScript } from '@/data/cloud-workouts';
import { useLive } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import {
  addSet, changeDuration, changeRest, clock, currentExercise, doneCount, elapsedSeconds, FIELD_LABELS, finish, payloadOf, removeExercise, removeSet, reopen, restLeft,
  setField, setKind, setRest, stepField, toggleSet, type LiveExercise, type LiveSet, type LiveWorkout,
} from '@/domain/live-workout';
import { outcomeOf, type SendOutcome } from '@/domain/training-catalog';
import { describeSet, SET_NAMES } from '@/domain/workouts';
import { colors, radius, spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const KINDS = [{ value: 'normal', label: 'Normal' }, ...Object.entries(SET_NAMES).map(([value, label]) => ({ value, label }))];
const KEPT = 'Seu treino continua guardado neste aparelho.';
const MESSAGES: Partial<Record<SendOutcome, string>> = {
  login: `Sua sessão terminou. ${KEPT} Entre de novo e salve.`,
  missing: `O servidor ainda não salva treinos. ${KEPT}`,
  rejected: `O Hevy não aceitou este treino. ${KEPT}`,
  unknown: `Não deu para confirmar se o Hevy salvou. ${KEPT} Pode tentar de novo: o app confere antes e não cria outro igual.`,
};

/** Relógio da tela, só enquanto há o que contar. */
function useNow(running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

export default function LiveScreen() {
  const { live, restOver, problem, update, discard, dismissRest } = useLive();
  const now = useNow(Boolean(live && !live.finishedAt));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = Boolean(live && !live.finishedAt);
  useEffect(() => {
    if (!running) return;
    activateKeepAwakeAsync('treino').catch(() => {});
    return () => {
      deactivateKeepAwake('treino').catch(() => {});
    };
  }, [running]);

  const change = (action: (live: LiveWorkout) => LiveWorkout) => {
    try {
      update(action);
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  if (saved) {
    return (
      <Screen title="Treino salvo" onBack={close}>
        <Card title="Muito bem!"><Muted>Seu treino já está no Hevy e entra no seu histórico aqui.</Muted><Button label="Ver meus treinos" onPress={() => router.dismissTo('/treinos')} /></Card>
      </Screen>
    );
  }
  if (live === undefined) return <Screen title="Treino" onBack={close}><ActivityIndicator color={colors.gold} /></Screen>;
  if (!live) {
    return (
      <Screen title="Treino" onBack={close}>
        <Card><Muted>Nenhum treino aberto agora.</Muted><Button label="Escolher uma rotina" onPress={() => router.replace('/rotinas')} /></Card>
      </Screen>
    );
  }
  const total = live.exercises.reduce((sum, { sets }) => sum + sets.length, 0);
  const done = live.exercises.reduce((sum, exercise) => sum + doneCount(exercise), 0);
  if (live.finishedAt) {
    return (
      <Screen title="Concluir treino" subtitle={live.title} onBack={() => update(reopen)}>
        <Finish live={live} done={done} left={total - done} onSaved={() => { setSaved(true); discard(); }} />
      </Screen>
    );
  }
  return (
    <View style={styles.screen}>
      <Screen title={live.title} onBack={close}>
        <Card>
          <View style={styles.row}>
            <View style={styles.rowLabel}><Text style={styles.big}>{clock(elapsedSeconds(live, now))}</Text><Muted>Tempo de treino</Muted></View>
            <View><Text style={[styles.big, local.right]}>{done}<Text style={styles.unit}> de {total}</Text></Text><Muted>séries feitas</Muted></View>
          </View>
          <View style={styles.barTrack}><View style={[styles.barFill, { backgroundColor: colors.goldSoft, width: `${total ? (done / total) * 100 : 0}%` }]} /></View>
        </Card>
        <Alert>{problem}</Alert>
        <Exercises live={live} error={error} change={change} />
        <Button variant="quiet" label="Adicionar exercício" onPress={() => router.push({ pathname: '/exercicios', params: { live: 'novo' } })} />
        <Button label="Concluir treino" onPress={() => change((current) => finish(current))} />
        <Alert>{error}</Alert>
        <ConfirmButton label="Descartar treino" confirm="Descartar" explanation="Tudo o que você anotou neste treino será apagado, e nada vai para o Hevy." onConfirm={() => { discard(); close(); }} />
      </Screen>
      {live.restUntil !== null || restOver ? <RestBar left={restLeft(live, now)} over={restOver} onChange={(seconds) => change((current) => changeRest(current, seconds))} onSkip={() => change((current) => ({ ...current, restUntil: null }))} onDismiss={dismissRest} /> : null}
    </View>
  );
}

/** Um exercício aberto por vez: o que está sendo feito ou o que a pessoa tocou. */
function Exercises({ live, error, change }: { live: LiveWorkout; error: string | null; change: (action: (live: LiveWorkout) => LiveWorkout) => void }) {
  // A escolha vale até o exercício ficar completo, quando o treino volta a guiar.
  const [chosen, setChosen] = useState<{ index: number; done: number } | null>(null);
  const done = live.exercises.reduce((sum, exercise) => sum + doneCount(exercise), 0);
  const picked = chosen ? live.exercises[chosen.index] : undefined;
  const open = chosen && picked && (chosen.done === done || doneCount(picked) < picked.sets.length) ? chosen.index : currentExercise(live);
  if (!live.exercises.length) return <Card><Muted>Escolha o primeiro exercício para começar.</Muted></Card>;
  return live.exercises.map((exercise, index) => {
    const count = doneCount(exercise);
    if (index !== open) {
      const complete = count === exercise.sets.length && count > 0;
      return (
        <Pressable key={index} accessibilityRole="button" accessibilityLabel={`Abrir ${exercise.title}, ${count} de ${exercise.sets.length} séries feitas`} onPress={() => setChosen({ index, done })} style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed]}>
          <View style={[styles.check, complete && styles.checkOn]}>{complete ? <Text style={styles.checkMark}>✓</Text> : null}</View>
          <View style={styles.rowLabel}><Text style={styles.cardTitle}>{exercise.title}</Text><Text style={styles.small}>{count} de {exercise.sets.length} {exercise.sets.length === 1 ? 'série' : 'séries'}</Text></View>
        </Pressable>
      );
    }
    return <OpenExercise key={`${index}:${exercise.templateId}`} exercise={exercise} index={index} error={error} change={change} />;
  });
}

const textOfSet = ({ fields }: LiveExercise, set: LiveSet) => {
  const value = (field: LiveExercise['fields'][number]) => (fields.includes(field) && set[field].trim() && Number.isFinite(Number(set[field].replace(',', '.'))) ? Number(set[field].replace(',', '.')) : null);
  return describeSet({ type: set.type, weightKg: value('weight'), reps: value('reps'), distanceMeters: value('distance'), durationSeconds: value('duration'), rpe: null });
};

function OpenExercise({ exercise, index, error, change }: { exercise: LiveExercise; index: number; error: string | null; change: (action: (live: LiveWorkout) => LiveWorkout) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const next = exercise.sets.findIndex(({ done }) => !done);
  const active = picked !== null && exercise.sets[picked] && !exercise.sets[picked].done ? picked : next;
  const tick = (set: number) => {
    setPicked(null);
    change((live) => toggleSet(live, index, set));
  };
  return (
    <View style={[styles.card, local.open]}>
      <Text accessibilityRole="header" style={styles.mealTitle}>{exercise.title}</Text>
      {exercise.sets.map((set, position) => {
        const name = set.type === 'normal' ? `Série ${position + 1}` : `Série ${position + 1} · ${SET_NAMES[set.type]}`;
        const last = exercise.last[position] ? describeSet(exercise.last[position]) : null;
        if (position !== active) {
          return (
            <Pressable
              key={position}
              accessibilityRole={set.done ? 'checkbox' : 'button'}
              accessibilityState={set.done ? { checked: true } : undefined}
              accessibilityLabel={`${name}, ${textOfSet(exercise, set) ?? 'sem valores'}${set.done ? ', feita. Toque para corrigir' : ''}`}
              onPress={() => { if (set.done) change((live) => toggleSet(live, index, position)); setPicked(position); }}
              style={({ pressed }) => [styles.row, styles.checkRow, pressed && styles.pressed]}>
              <View style={[styles.check, set.done && styles.checkOn]}>{set.done ? <Text style={styles.checkMark}>✓</Text> : null}</View>
              <Text style={[styles.body, styles.rowLabel]}>{name}</Text>
              <Text style={styles.value}>{textOfSet(exercise, set) ?? '—'}</Text>
            </Pressable>
          );
        }
        return (
          <View key={position} style={local.active}>
            <Text style={styles.cardTitle}>{name}</Text>
            {set.hint ? <Muted>{set.hint}</Muted> : null}
            {last ? <Muted>Última vez: {last}</Muted> : null}
            {exercise.fields.map((field) => (
              <View key={field} style={local.field}>
                <Text style={styles.muted}>{FIELD_LABELS[field]}</Text>
                <View style={local.controls}>
                  <Round icon="less" label={`Menos ${FIELD_LABELS[field]}`} onPress={() => change((live) => stepField(live, index, position, field, -1))} />
                  <TextInput
                    accessibilityLabel={`${FIELD_LABELS[field]} da ${name}`}
                    inputMode={field === 'weight' ? 'decimal' : 'numeric'}
                    maxLength={7}
                    onChangeText={(value) => change((live) => setField(live, index, position, field, value))}
                    selectTextOnFocus
                    style={[styles.input, local.input]}
                    value={set[field]}
                  />
                  <Round icon="more" label={`Mais ${FIELD_LABELS[field]}`} onPress={() => change((live) => stepField(live, index, position, field, 1))} />
                </View>
              </View>
            ))}
            <Alert>{error}</Alert>
            <Pressable accessibilityRole="button" onPress={() => tick(position)} style={({ pressed }) => [local.done, pressed && styles.pressed]}>
              <Text style={local.doneLabel}>✓  Série feita</Text>
            </Pressable>
            {more ? <Choice required label="Tipo da série" options={KINDS} value={set.type} onChange={(kind) => change((live) => setKind(live, index, position, kind as LiveSet['type']))} /> : null}
            <LinkButton label="Remover esta série" onPress={() => { setPicked(null); change((live) => (exercise.sets.length > 1 ? removeSet(live, index, position) : removeExercise(live, index))); }} />
          </View>
        );
      })}
      <Button variant="quiet" label="Adicionar série" onPress={() => change((live) => addSet(live, index))} />
      <View style={local.field}>
        <Text style={styles.muted}>Descanso entre as séries</Text>
        <Stepper label="descanso" value={exercise.restSeconds ? clock(exercise.restSeconds) : 'Sem descanso'} canLess={exercise.restSeconds > 0} onLess={() => change((live) => setRest(live, index, exercise.restSeconds - 15))} onMore={() => change((live) => setRest(live, index, exercise.restSeconds + 15))} />
      </View>
      <Button variant="quiet" label="Trocar exercício" onPress={() => router.push({ pathname: '/exercicios', params: { live: String(index), from: exercise.templateId, fromTitle: exercise.title } })} />
      {more ? <ConfirmButton label="Tirar do treino" confirm="Tirar exercício" explanation="O exercício e as séries dele saem deste treino. A rotina no Hevy não muda." onConfirm={() => change((live) => removeExercise(live, index))} /> : null}
      <LinkButton label={more ? 'Menos opções' : 'Mais opções'} onPress={() => setMore(!more)} />
    </View>
  );
}

function Round({ icon, label, onPress }: { icon: 'less' | 'more'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [local.round, pressed && styles.pressed]}>
      <SymbolView name={icon === 'more' ? { ios: 'plus', android: 'add', web: 'add' } : { ios: 'minus', android: 'remove', web: 'remove' }} tintColor={colors.text} size={28} />
    </Pressable>
  );
}

/** Fica preso embaixo para ser visto de longe. */
function RestBar({ left, over, onChange, onSkip, onDismiss }: { left: number; over: boolean; onChange: (seconds: number) => void; onSkip: () => void; onDismiss: () => void }) {
  const insets = useSafeAreaInsets();
  if (over) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="Descanso acabou. Hora da próxima série. Toque para fechar" onPress={onDismiss} style={[local.rest, local.over, { paddingBottom: insets.bottom + spacing.md }]}>
        <Text accessibilityRole="alert" style={local.overText}>Descanso acabou!</Text>
        <Text style={local.overSmall}>Hora da próxima série</Text>
      </Pressable>
    );
  }
  return (
    <View style={[local.rest, { paddingBottom: insets.bottom + spacing.md }]}>
      <View style={styles.row}>
        <View style={styles.rowLabel}><Text style={styles.muted}>Descanse</Text><Text accessibilityRole="timer" style={local.count}>{clock(left)}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Tirar 15 segundos" onPress={() => onChange(-15)} style={({ pressed }) => [local.round, pressed && styles.pressed]}><Text style={styles.value}>−15</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Somar 15 segundos" onPress={() => onChange(15)} style={({ pressed }) => [local.round, pressed && styles.pressed]}><Text style={styles.value}>+15</Text></Pressable>
        <LinkButton label="Pular" onPress={onSkip} />
      </View>
    </View>
  );
}

function Finish({ live, done, left, onSaved }: { live: LiveWorkout; done: number; left: number; onSaved: () => void }) {
  const { update } = useLive();
  const { readTraining, refreshTraining } = useOrbe();
  const [audience, setAudience] = useState('me');
  const [state, setState] = useState<'idle' | 'sending' | SendOutcome>('idle');
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const seconds = elapsedSeconds(live, 0);
  const save = async () => {
    if (sending.current) return;
    sending.current = true;
    setError(null);
    try {
      const content = payloadOf(live, audience === 'me');
      setState('sending');
      // O servidor confere no Hevy antes de gravar: pode levar mais que uma leitura.
      const outcome = outcomeOf(await readTraining(buildSendScript('workout/create', content), 40_000));
      setState(outcome);
      if (outcome === 'ok') {
        refreshTraining(true);
        onSaved();
      }
    } catch (cause) {
      setState('idle');
      setError(messageOf(cause));
    } finally {
      sending.current = false;
    }
  };
  const busy = state === 'sending';
  return (
    <Card>
      <Text style={styles.big}>{done} <Text style={styles.unit}>{done === 1 ? 'série feita' : 'séries feitas'}</Text></Text>
      {left ? <Muted>{left} {left === 1 ? 'série não marcada fica' : 'séries não marcadas ficam'} de fora.</Muted> : null}
      <View style={local.field}>
        <Text style={styles.muted}>Duração. Corrija se esqueceu o treino aberto.</Text>
        <Stepper label="5 minutos" value={`${Math.round(seconds / 60)} min`} canLess={!busy && seconds > 60} onLess={() => update((current) => changeDuration(current, -5))} onMore={() => { if (!busy) update((current) => changeDuration(current, 5)); }} />
      </View>
      <Choice required label="Quem pode ver no Hevy?" options={[{ value: 'me', label: 'Só eu' }, { value: 'all', label: 'Meus seguidores' }]} value={audience} onChange={setAudience} />
      <Alert>{error ?? (state === 'idle' || busy ? null : MESSAGES[state] ?? `Não foi possível salvar. ${KEPT}`)}</Alert>
      {busy ? <Muted>Salvando no Hevy…</Muted> : (
        <>
          {state === 'login' ? <Button label="Entrar de novo" onPress={() => router.push('/conectar')} /> : null}
          <Button label="Salvar no Hevy" onPress={save} />
          <Button variant="quiet" label="Voltar ao treino" onPress={() => update(reopen)} />
        </>
      )}
    </Card>
  );
}

const local = StyleSheet.create({
  right: { textAlign: 'right' },
  open: { borderColor: colors.goldSoft },
  active: { gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface },
  field: { gap: spacing.sm },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: { flex: 1, minWidth: 0, textAlign: 'center' },
  round: { width: 56, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple },
  done: { minHeight: 60, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft },
  doneLabel: { color: colors.background, fontSize: 18, fontWeight: '800' },
  rest: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: spacing.md, backgroundColor: colors.cardElevated, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  count: { color: colors.goldSoft, fontSize: 36, fontWeight: '800', fontVariant: ['tabular-nums'] },
  over: { backgroundColor: colors.goldSoft, alignItems: 'center' },
  overText: { color: colors.background, fontSize: 24, fontWeight: '800' },
  overSmall: { color: colors.background, fontSize: 16 },
});

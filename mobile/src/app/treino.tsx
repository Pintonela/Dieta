import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FeelingCard, StopCard } from '@/components/body-care';
import { Choice } from '@/components/form';
import { AdviceBox, RecordBox } from '@/components/load-advice';
import { Stepper } from '@/components/stepper';
import { Alert, Button, Card, ConfirmButton, LinkButton, More, Muted, Row, Screen, StateCard, useStyles } from '@/components/ui';
import { buildReadScript, buildSendScript } from '@/data/cloud-workouts';
import { useLive } from '@/data/live-provider';
import { useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { useCare } from '@/data/use-care';
import {
  addLadder, addSet, applyLoad, asksEffort, asksFeeling, changeDuration, changeRest, clock, currentExercise, doneCount, EFFORTS, effortText, elapsedSeconds, feltFine, feltWorse, FIELD_LABELS, finish, hintOf, lastOf, outsideHevy, payloadOf, readAlert, removeExercise, removeSet, reopen, restLeft,
  setBest, setEffort, setField, setKind, setRest, stepField, takesLadder, toggleSet, type LiveExercise, type LiveSet, type LiveWorkout,
} from '@/domain/live-workout';
import { LIBRARY_PREFIX } from '@/domain/exercise-library';
import { bestOf, recordOf } from '@/domain/load-advice';
import { localDateKey } from '@/domain/orbe-state';
import { parseHistory } from '@/domain/training';
import { outcomeOf, type SendOutcome } from '@/domain/training-catalog';
import { describeSet, SET_NAMES, setNames } from '@/domain/workouts';
import { useColors, themed, radius, spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const KINDS = [{ value: 'normal', label: 'Válida' }, ...Object.entries(SET_NAMES).map(([value, label]) => ({ value, label }))];
const KEPT = 'Seu treino continua guardado neste aparelho.';
const MESSAGES: Partial<Record<SendOutcome, string>> = {
  login: `Sua sessão terminou. ${KEPT} Entre de novo e salve.`,
  missing: `O servidor ainda não salva treinos. ${KEPT}`,
  rejected: `O Hevy não aceitou este treino. ${KEPT}`,
  unknown: `Não deu para confirmar se o Hevy salvou. ${KEPT} Pode tentar de novo: o app confere antes e não cria outro igual.`,
};

/** O erro aparece uma vez só, perto do que foi tocado: no exercício aberto ou no fim da tela. */
type Place = 'exercise' | 'end';
type Change = (action: (live: LiveWorkout) => LiveWorkout) => void;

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
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  const { live, problem, update, discard } = useLive();
  const now = useNow(Boolean(live && !live.finishedAt));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<{ place: Place; text: string } | null>(null);
  const running = Boolean(live && !live.finishedAt);
  useEffect(() => {
    if (!running) return;
    activateKeepAwakeAsync('treino').catch(() => {});
    return () => {
      deactivateKeepAwake('treino').catch(() => {});
    };
  }, [running]);

  const changeAt = (place: Place): Change => (action) => {
    try {
      update(action);
      setError(null);
    } catch (cause) {
      setError({ place, text: messageOf(cause) });
    }
  };
  const change = changeAt('end');
  const errorAt = (place: Place) => (error?.place === place ? error.text : null);

  if (saved) {
    return (
      <Screen mood="festa" title="Treino salvo" onBack={close}>
        <Card title="Muito bem!"><Muted>Seu treino já está no Hevy e entra no seu histórico aqui.</Muted><Button label="Ver meus treinos" onPress={() => router.dismissTo('/treinos')} /></Card>
      </Screen>
    );
  }
  if (live === undefined) return <Screen title="Treino" onBack={close}><StateCard busy text="Abrindo o treino…" /></Screen>;
  if (!live) {
    return (
      <Screen title="Treino" onBack={close}>
        <StateCard text="Nenhum treino aberto agora." action="Escolher uma rotina" onPress={() => router.replace('/rotinas')} />
      </Screen>
    );
  }
  const total = live.exercises.reduce((sum, { sets }) => sum + sets.length, 0);
  const done = live.exercises.reduce((sum, exercise) => sum + doneCount(exercise), 0);
  if (live.worse && !live.finishedAt) {
    const leave = () => {
      if (done) return change((current) => finish(readAlert(current)));
      discard();
      close();
    };
    return <Screen title="Cuidado" onBack={close}><StopCard area={live.worse} onEnd={leave} onGoOn={() => change(readAlert)} /></Screen>;
  }
  if (live.finishedAt) {
    return <Finish live={live} done={done} left={total - done} onSaved={() => { setSaved(true); discard(); }} onClose={() => { discard(); router.dismissTo('/treinos'); }} />;
  }
  return (
    <View style={styles.screen}>
      <Screen title={live.title} onBack={close}>
        <Card>
          <View style={styles.row}>
            <View style={styles.rowLabel}><Text style={styles.big}>{clock(elapsedSeconds(live, now))}</Text><Muted>Tempo de treino</Muted></View>
            <View><Text style={[styles.big, local.right]}>{done}<Text style={styles.unit}> de {total}</Text></Text><Muted>séries feitas</Muted></View>
          </View>
          <View style={styles.barTrack}><View style={[styles.barFill, { backgroundColor: colors.progress, width: `${total ? (done / total) * 100 : 0}%` }]} /></View>
        </Card>
        <Alert>{problem}</Alert>
        <Exercises live={live} error={errorAt('exercise')} change={changeAt('exercise')} />
        <Button variant="quiet" label="Adicionar exercício" onPress={() => router.push({ pathname: '/exercicios', params: { live: 'novo' } })} />
        <Alert>{errorAt('end')}</Alert>
        <Button variant={total && done === total ? 'primary' : 'quiet'} label="Concluir treino" onPress={() => change((current) => finish(current))} />
        <ConfirmButton label="Descartar treino" confirm="Descartar" explanation="Tudo o que você anotou neste treino será apagado, e nada vai para o Hevy." onConfirm={() => { discard(); close(); }} />
      </Screen>
      {live.restUntil !== null ? <RestBar left={restLeft(live, now)} onChange={(seconds) => change((current) => changeRest(current, seconds))} onSkip={() => change((current) => ({ ...current, restUntil: null }))} /> : null}
    </View>
  );
}

/** Busca a melhor marca do exercício aberto, uma vez. Sem o histórico do servidor não há recorde a anunciar. */
function useBest({ templateId, best, last }: LiveExercise) {
  const { training } = useOrbe();
  const { update } = useLive();
  const wanted = best === undefined && training?.sync && !templateId.startsWith(LIBRARY_PREFIX);
  const { data } = useTrainingRead(wanted ? buildReadScript(`exercise?id=${encodeURIComponent(templateId)}`) : null, parseHistory);
  const partial = Boolean(data?.more) || training?.sync?.done === false;
  useEffect(() => {
    // Vazio com treinos já conhecidos: o servidor ainda não importou o histórico, e não que seja a primeira vez.
    if (data && (data.sessions.length || !last.length)) update((current) => setBest(current, templateId, bestOf(data, partial)));
    // `update` muda a cada desenho; a marca só é gravada quando a leitura chega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, partial, templateId, last.length]);
}

/** Um exercício aberto por vez: o que está sendo feito ou o que a pessoa tocou. */
function Exercises({ live, error, change }: { live: LiveWorkout; error: string | null; change: Change }) {
  const styles = useStyles();
  // A escolha vale até o exercício ficar completo, quando o treino volta a guiar.
  const [chosen, setChosen] = useState<{ index: number; done: number } | null>(null);
  const { change: changeCare } = useCare();
  const worsen = (index: number) => {
    const area = live.exercises[index].care;
    if (area) changeCare((before) => ({ ...before, worse: { ...before.worse, [area]: localDateKey() } })).catch(() => {});
    change((current) => feltWorse(current, index));
  };
  const done = live.exercises.reduce((sum, exercise) => sum + doneCount(exercise), 0);
  const picked = chosen ? live.exercises[chosen.index] : undefined;
  const open = chosen && picked && (chosen.done === done || doneCount(picked) < picked.sets.length) ? chosen.index : currentExercise(live);
  if (!live.exercises.length) return <Card><Muted>Escolha o primeiro exercício para começar.</Muted></Card>;
  return live.exercises.map((exercise, index) => {
    const count = doneCount(exercise);
    if (asksFeeling(exercise)) return <FeelingCard key={index} title={exercise.title} onFine={() => change((current) => feltFine(current, index))} onWorse={() => worsen(index)} />;
    if (asksEffort(exercise) && exercise.effort === undefined) return <EffortCard key={index} exercise={exercise} onPick={(effort) => change((current) => setEffort(current, index, effort))} />;
    if (index !== open) {
      const complete = count === exercise.sets.length && count > 0;
      return (
        <Pressable key={index} accessibilityRole="button" accessibilityLabel={`Abrir ${exercise.title}, ${count} de ${exercise.sets.length} séries feitas`} onPress={() => setChosen({ index, done })} style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed]}>
          <View style={[styles.check, complete && styles.checkOn]}>{complete ? <Text style={styles.checkMark}>✓</Text> : null}</View>
          <View style={styles.rowLabel}><Text style={styles.cardTitle}>{exercise.title}</Text><Text style={styles.small}>{count} de {exercise.sets.length} {exercise.sets.length === 1 ? 'série' : 'séries'}{exercise.effort ? ` · ${effortText(exercise.effort)}` : ''}{recordOf(exercise) ? ' · Recorde' : ''}</Text></View>
        </Pressable>
      );
    }
    return <OpenExercise key={`${index}:${exercise.templateId}`} exercise={exercise} index={index} error={error} change={change} onWorse={() => worsen(index)} />;
  });
}

/** Ao terminar o exercício: a pessoa diz quantas repetições ainda sairiam, e o app dá a nota. */
function EffortCard({ exercise, onPick }: { exercise: LiveExercise; onPick: (effort: number | null) => void }) {
  const styles = useStyles();
  const local = useLocal();
  return (
    <Card title={exercise.title} help="A nota de esforço (RPE) vai de 0 a 10 e fala da última série. 10 é não sair mais nenhuma repetição; 7 é sobrarem 3. Para ganhar músculo, de 7 a 10 costuma bastar: não precisa falhar sempre.">
      <RecordBox exercise={exercise} />
      <Text style={styles.body}>Na última série, quantas repetições ainda sairiam?</Text>
      <View style={local.efforts}>
        {EFFORTS.map(({ value, label }) => (
          <Pressable key={value} accessibilityRole="button" accessibilityLabel={`${label}. ${effortText(value)}`} onPress={() => onPick(value)} style={({ pressed }) => [local.effort, pressed && styles.pressed]}>
            <Text style={styles.cardTitle}>{label}</Text>
            <Text style={styles.small}>Nota {String(value).replace('.', ',')}</Text>
          </Pressable>
        ))}
      </View>
      <LinkButton label="Não sei, pular" onPress={() => onPick(null)} />
    </Card>
  );
}

const textOfSet = ({ fields }: LiveExercise, set: LiveSet) => {
  const value = (field: LiveExercise['fields'][number]) => (fields.includes(field) && set[field].trim() && Number.isFinite(Number(set[field].replace(',', '.'))) ? Number(set[field].replace(',', '.')) : null);
  return describeSet({ type: set.type, weightKg: value('weight'), reps: value('reps'), distanceMeters: value('distance'), durationSeconds: value('duration'), rpe: null });
};

function OpenExercise({ exercise, index, error, change, onWorse }: { onWorse: () => void; exercise: LiveExercise; index: number; error: string | null; change: Change }) {
  const styles = useStyles();
  const local = useLocal();
  useBest(exercise);
  const [picked, setPicked] = useState<number | null>(null);
  const next = exercise.sets.findIndex(({ done }) => !done);
  const active = picked !== null && exercise.sets[picked] && !exercise.sets[picked].done ? picked : next;
  const target = exercise.sets[active];
  const only = exercise.sets.length === 1;
  const count = doneCount(exercise);
  const names = setNames(exercise.sets);
  const hint = target ? hintOf(exercise, target) : '';
  const before = target ? lastOf(exercise, active) : undefined;
  const values = target ? textOfSet(exercise, target) : null;
  const lost = values ? `Os valores dela (${values}) serão perdidos` : 'Ela sai deste treino';
  const tick = (set: number) => {
    setPicked(null);
    change((live) => toggleSet(live, index, set));
  };
  return (
    <View style={[styles.card, local.open]}>
      <Text accessibilityRole="header" style={styles.mealTitle}>{exercise.title}</Text>
      <AdviceBox exercise={exercise} onUse={(weight) => change((live) => applyLoad(live, index, weight))} />
      <RecordBox exercise={exercise} />
      {exercise.sets.map((set, position) => {
        const name = names[position];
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
            {hint ? <Muted>{hint}</Muted> : null}
            {before && describeSet(before) ? <Muted>Última vez: {describeSet(before)}{before.rpe ? `, ${effortText(before.rpe)}` : ''}</Muted> : null}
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
          </View>
        );
      })}
      {target ? null : <Alert>{error}</Alert>}
      {exercise.stretch || exercise.care ? <Button variant="quiet" label="Está doendo ou piorou" onPress={onWorse} /> : null}
      {!target && exercise.effort !== undefined && asksEffort(exercise) ? <LinkButton label={exercise.effort ? `Mudar a nota: ${effortText(exercise.effort)}` : 'Dar nota de esforço'} onPress={() => change((live) => setEffort(live, index, undefined))} /> : null}
      <Button variant="quiet" label="Adicionar série" onPress={() => change((live) => addSet(live, index))} />
      <More label="Mais opções">
        <View style={local.field}>
          <Text style={styles.muted}>Descanso entre as séries</Text>
          <Stepper label="descanso" value={exercise.restSeconds ? clock(exercise.restSeconds) : 'Sem descanso'} canLess={exercise.restSeconds > 0} onLess={() => change((live) => setRest(live, index, exercise.restSeconds - 15))} onMore={() => change((live) => setRest(live, index, exercise.restSeconds + 15))} />
        </View>
        {target ? <Choice required label={`Tipo: ${names[active]}`} options={KINDS} value={target.type} onChange={(kind) => change((live) => setKind(live, index, active, kind as LiveSet['type']))} /> : null}
        {takesLadder(exercise) ? (
          <>
            <Muted>Se for o primeiro exercício deste músculo hoje, comece pelo aquecimento.</Muted>
            <Button variant="quiet" label="Pôr aquecimento e preparatórias" onPress={() => { setPicked(null); change((live) => addLadder(live, index, true)); }} />
            <Button variant="quiet" label="Pôr só as preparatórias" onPress={() => { setPicked(null); change((live) => addLadder(live, index, false)); }} />
          </>
        ) : null}
        <Button variant="quiet" label="Trocar exercício" onPress={() => router.push({ pathname: '/exercicios', params: { live: String(index), from: exercise.templateId, fromTitle: exercise.title } })} />
        {/* A chave desfaz o pedido de confirmação quando a série aberta muda. */}
        {target ? (
          <ConfirmButton
            key={`${active}:${exercise.sets.length}`}
            label={`Remover ${names[active].toLowerCase()}`}
            confirm={only ? 'Remover série e exercício' : `Remover ${names[active].toLowerCase()}`}
            explanation={only ? `É a única série: ${exercise.title} sai inteiro deste treino. ${lost}.` : `${lost}.`}
            onConfirm={() => { setPicked(null); change((live) => (only ? removeExercise(live, index) : removeSet(live, index, active))); }}
          />
        ) : null}
        <ConfirmButton label="Tirar do treino" confirm="Tirar exercício" explanation={`${exercise.title} sai deste treino${count ? ` e você perde ${count} ${count === 1 ? 'série feita' : 'séries feitas'}` : ', com todas as séries dele'}. A rotina no Hevy não muda.`} onConfirm={() => change((live) => removeExercise(live, index))} />
      </More>
    </View>
  );
}

function Round({ icon, label, onPress }: { icon: 'less' | 'more'; label: string; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [local.round, pressed && styles.pressed]}>
      <SymbolView name={icon === 'more' ? { ios: 'plus', android: 'add', web: 'add' } : { ios: 'minus', android: 'remove', web: 'remove' }} tintColor={colors.onPurple} size={28} />
    </Pressable>
  );
}

/** Fica preso embaixo para ser visto de longe. */
function RestBar({ left, onChange, onSkip }: { left: number; onChange: (seconds: number) => void; onSkip: () => void }) {
  const styles = useStyles();
  const local = useLocal();
  const insets = useSafeAreaInsets();
  return (
    <View style={[local.rest, { paddingBottom: insets.bottom + spacing.md }]}>
      <View style={styles.row}>
        <View style={styles.rowLabel}><Text style={styles.muted}>Descanse</Text><Text accessibilityRole="timer" style={local.count}>{clock(left)}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Tirar 15 segundos" onPress={() => onChange(-15)} style={({ pressed }) => [local.round, pressed && styles.pressed]}><Text style={[styles.value, local.onRound]}>−15</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Somar 15 segundos" onPress={() => onChange(15)} style={({ pressed }) => [local.round, pressed && styles.pressed]}><Text style={[styles.value, local.onRound]}>+15</Text></Pressable>
        <LinkButton label="Pular" onPress={onSkip} />
      </View>
    </View>
  );
}

function Finish({ live, done, left, onSaved, onClose }: { live: LiveWorkout; done: number; left: number; onSaved: () => void; onClose: () => void }) {
  const styles = useStyles();
  const local = useLocal();
  const records = live.exercises.flatMap((exercise) => { const record = recordOf(exercise); return record ? [{ title: exercise.title, record }] : []; });
  const outside = outsideHevy(live);
  const nothing = outside.length > 0 && outside.length === live.exercises.filter(doneCount).length;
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
    <Screen
      title="Concluir treino"
      mood={records.length ? 'festa' : undefined}
      subtitle={live.title}
      onBack={() => update(reopen)}
      footer={
        <>
          <Alert>{error ?? (state === 'idle' || busy ? null : MESSAGES[state] ?? `Não foi possível salvar. ${KEPT}`)}</Alert>
          {state === 'login' ? <Button label="Entrar de novo" onPress={() => router.push('/conectar')} /> : null}
          {nothing ? <Button label="Terminar sem guardar" onPress={onClose} /> : <Button variant={state === 'login' ? 'quiet' : 'primary'} busy={busy} label={busy ? 'Salvando no Hevy…' : 'Salvar no Hevy'} onPress={save} />}
        </>
      }>
      <Card>
        <Text style={styles.big}>{done} <Text style={styles.unit}>{done === 1 ? 'série feita' : 'séries feitas'}</Text></Text>
        {left ? <Muted>{left} {left === 1 ? 'série não marcada fica' : 'séries não marcadas ficam'} de fora.</Muted> : null}
        <View style={local.field}>
          <Text style={styles.muted}>Duração. Corrija se esqueceu o treino aberto.</Text>
          <Stepper label="5 minutos" value={`${Math.round(seconds / 60)} min`} canLess={!busy && seconds > 60} onLess={() => update((current) => changeDuration(current, -5))} onMore={() => { if (!busy) update((current) => changeDuration(current, 5)); }} />
        </View>
        {outside.length ? <Text style={styles.body}>{nothing ? 'O Hevy ainda não tem estes exercícios, e por isso este treino não entra no histórico' : 'Não vão para o Hevy, porque ainda não existem lá'}: {outside.map(({ title }) => title).join(', ')}.</Text> : null}
        {nothing ? null : <Choice required label="Quem pode ver no Hevy?" options={[{ value: 'me', label: 'Só eu' }, { value: 'all', label: 'Meus seguidores' }]} value={audience} onChange={setAudience} />}
      </Card>
      {records.length ? (
        <Card title={records.length === 1 ? 'Um recorde hoje' : `${records.length} recordes hoje`}>
          {records.map(({ title, record }, index) => <Row key={index} label={title} detail={`Antes: ${record.before}`} value={record.now} />)}
        </Card>
      ) : null}
      {busy ? null : <Button variant="quiet" label="Voltar ao treino" onPress={() => update(reopen)} />}
    </Screen>
  );
}

const useLocal = themed((colors) => ({
  efforts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  effort: { flexGrow: 1, flexBasis: '30%', minHeight: 64, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.sm },
  right: { textAlign: 'right' },
  open: { borderColor: colors.goldSoft },
  active: { gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface },
  field: { gap: spacing.sm },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: { flex: 1, minWidth: 0, textAlign: 'center' },
  round: { width: 56, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple },
  onRound: { color: colors.onPurple },
  done: { minHeight: 60, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.action },
  doneLabel: { color: colors.onAction, fontSize: 18, fontWeight: '800' },
  rest: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: spacing.md, backgroundColor: colors.cardElevated, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  count: { color: colors.goldSoft, fontSize: 36, fontWeight: '800', fontVariant: ['tabular-nums'] },
}));

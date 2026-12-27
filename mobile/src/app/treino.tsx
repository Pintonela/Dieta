import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { SymbolView } from '@/components/symbol';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { FeelingCard, StopCard } from '@/components/body-care';
import { EnergyToday } from '@/components/energy-today';
import { ExerciseGuide } from '@/components/exercise-guide-live';
import { TextField, Choice } from '@/components/form';
import { AdviceBox, RecordBox } from '@/components/load-advice';
import { NorbiScene } from '@/components/norbi-scene';
import { Stepper } from '@/components/stepper';
import { Alert, Button, Card, ConfirmButton, LinkButton, More, Muted, Row, Screen, StateCard, useStyles } from '@/components/ui';
import { restNoticeSupported, useRestNotice } from '@/data/rest-notice';
import { buildReadScript, buildSendScript } from '@/data/cloud-workouts';
import { WatchWorkout } from '@/components/watch-workout';
import { tap } from '@/data/touch-feedback';
import { useLive } from '@/data/live-provider';
import { useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { useCare } from '@/data/use-care';
import { useMuscles } from '@/data/use-muscles';
import { ZONES, zoneOf } from '@/domain/cardio';
import {
  addLadder, addSet, applyLoad, asksEffort, asksFeeling, backoffCut, changeDuration, setDuration, clock, currentExercise, doneCount, EFFORTS, effortText, elapsedSeconds, feltFine, feltWorse, FIELD_LABELS, finish, forgotten, hintOf, lastOf, offersBackoff, payloadOf, pendingEffort, rateSet, readAlert, removeExercise, removeSet, reopen,
  setBest, setEffort, setField, setKind, setRest, setZone, stepField, takesLadder, toBackoff, toggleSet, volumeOf, type LiveExercise, type LiveSet, type LiveWorkout,
} from '@/domain/live-workout';
import { bestOf, recordOf } from '@/domain/load-advice';
import { latestAssessment } from '@/domain/latest-assessment';
import { localDateKey } from '@/domain/orbe-state';
import { parseHistory } from '@/domain/training';
import { MUSCLES, outcomeOf, type SendOutcome } from '@/domain/training-catalog';
import { describeSet, SET_NAMES, setNames } from '@/domain/workouts';
import { useColors, themed, radius, spacing } from '@/theme';

/** Direto à aba Treino: voltar uma tela por vez passaria de novo pelas perguntas que montaram o treino. */
const close = () => router.dismissTo('/treinos');
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const KINDS = [{ value: 'normal', label: 'Válida' }, ...Object.entries(SET_NAMES).map(([value, label]) => ({ value, label }))];
const KEPT = 'Seu treino continua guardado neste aparelho.';
const MESSAGES: Partial<Record<SendOutcome, string>> = {
  login: `Sua sessão terminou. ${KEPT} Entre de novo e salve.`,
  missing: `O servidor ainda não salva treinos. ${KEPT}`,
  rejected: `O servidor não aceitou este treino. ${KEPT}`,
  unknown: `Não deu para confirmar se o treino foi salvo. ${KEPT} Pode tentar de novo: ele não fica repetido.`,
};

/** O erro aparece uma vez só, perto do que foi tocado: no exercício aberto ou no fim da tela. */
type Place = 'exercise' | 'end';
/** Repetições que ainda sairiam, em botões pequenos: a nota completa fica para a última série. */
const LEFT = [{ value: 10, label: '0' }, { value: 9, label: '1' }, { value: 8, label: '2' }, { value: 7, label: '3' }, { value: 6, label: '4' }, { value: 5, label: '5+' }];
type Change = (action: (live: LiveWorkout) => LiveWorkout) => void;

/** Separado da tela: a cada segundo, só este número é redesenhado, e não o treino inteiro. */
function Elapsed({ live }: { live: LiveWorkout }) {
  const styles = useStyles();
  const [seconds, setSeconds] = useState(() => elapsedSeconds(live, Date.now()));
  useEffect(() => {
    const timer = setInterval(() => setSeconds(elapsedSeconds(live, Date.now())), 500);
    return () => clearInterval(timer);
  }, [live]);
  return <Text style={styles.big}>{clock(seconds)}</Text>;
}

export default function LiveScreen() {
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  const { live, problem, update, discard, saved } = useLive();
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

  if (saved && !live) {
    return (
      <Screen mood="festa" title="Treino salvo" onBack={close}>
        <Card title="Muito bem!"><Muted>Seu treino está guardado no Norbi e já conta na sua evolução.</Muted><Button label="Ver meus treinos" onPress={() => router.dismissTo('/treinos')} /></Card>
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
    return <Finish live={live} done={done} left={total - done} onSaved={discard} />;
  }
  return (
    <View style={styles.screen}>
      <Screen title={live.title} onBack={close}>
        <Card>
          <View style={styles.row}>
            <View style={styles.rowLabel}><Elapsed live={live} /><Muted>Tempo de treino</Muted></View>
            <View><Text style={[styles.big, local.right]}>{done}<Text style={styles.unit}> de {total}</Text></Text><Muted>séries feitas</Muted></View>
          </View>
          <View style={styles.barTrack}><View style={[styles.barFill, { backgroundColor: colors.progress, width: `${total ? (done / total) * 100 : 0}%` }]} /></View>
        </Card>
        <Alert>{problem}</Alert>
        {done ? null : <EnergyToday />}
        {restNoticeSupported ? <RestNotice /> : null}
        <Exercises live={live} error={errorAt('exercise')} change={changeAt('exercise')} />
        <Button variant="quiet" label="Adicionar exercício" onPress={() => router.push({ pathname: '/exercicios', params: { live: 'novo' } })} />
        <Alert>{errorAt('end')}</Alert>
        <Button variant={total && done === total ? 'primary' : 'quiet'} label="Concluir treino" onPress={() => change((current) => finish(current))} />
        <ConfirmButton label="Descartar treino" confirm="Descartar" explanation="Tudo o que você anotou neste treino será apagado e não entra no histórico." onConfirm={() => { discard(); close(); }} />
      </Screen>
    </View>
  );
}

/** Pede uma vez a permissão para avisar o fim do descanso com outro app na frente. */
function RestNotice() {
  const { state, ask } = useRestNotice();
  if (state !== 'ask') return null;
  return (
    <Card title="Avisar fora do app?">
      <Muted>Assim, com outro app aberto ou a tela apagada, o celular avisa quando o descanso acabar.</Muted>
      <Button variant="quiet" label="Ligar o aviso" onPress={ask} />
    </Card>
  );
}

/** Busca a melhor marca do exercício aberto, uma vez. Sem o histórico do servidor não há recorde a anunciar. */
function useBest({ templateId, best, last }: LiveExercise) {
  const { training } = useOrbe();
  const { update } = useLive();
  const wanted = best === undefined && training?.sync;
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
  const { snapshot } = useOrbe();
  const cut = backoffCut(snapshot && latestAssessment(snapshot)?.focus?.trainingLevel);
  const pending = pendingEffort(exercise);
  const cardio = useMuscles()(exercise) === 'cardio';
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
    tap();
    setPicked(null);
    change((live) => toggleSet(live, index, set));
  };
  return (
    <View style={[styles.card, local.open]}>
      <Text accessibilityRole="header" style={styles.mealTitle}>{exercise.title}</Text>
      <ExerciseGuide exercise={exercise} />
      <AdviceBox key={index} exercise={exercise} onUse={(weight) => change((live) => applyLoad(live, index, weight))} />
      <RecordBox exercise={exercise} />
      {cardio ? (
        <>
          <View style={{ alignItems: 'center' }}><NorbiScene scene="bike" size={150} /></View>
          <Choice label="Em qual zona você está fazendo?" options={ZONES.map(({ zone, name }) => ({ value: String(zone), label: `${zone} · ${name.split(',')[0]}` }))} value={String(exercise.zone ?? '')} onChange={(zone) => change((live) => setZone(live, index, Number(zone) || exercise.zone!))} />
          <Muted>{exercise.zone ? zoneOf(exercise.zone).feel : 'Assim ele entra no volume de cardio da semana.'}</Muted>
        </>
      ) : null}
      {exercise.sets.map((set, position) => {
        const name = names[position];
        if (position !== active) {
          return (
            <Pressable
              key={position}
              accessibilityRole={set.done ? 'checkbox' : 'button'}
              accessibilityState={set.done ? { checked: true } : undefined}
              aria-checked={set.done ? true : undefined}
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
            {pending >= 0 ? (
              <View style={local.field}>
                <Muted>{names[pending]}: quantas repetições ainda sairiam? (opcional)</Muted>
                <View style={local.lefts}>
                  {LEFT.map(({ value, label }) => (
                    <Pressable key={value} accessibilityRole="button" accessibilityLabel={`${label === '5+' ? '5 ou mais' : label}. ${effortText(value)}`} onPress={() => change((live) => rateSet(live, index, pending, value))} style={({ pressed }) => [local.left, pressed && styles.pressed]}><Text style={styles.cardTitle}>{label}</Text></Pressable>
                  ))}
                </View>
              </View>
            ) : null}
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
            {offersBackoff(exercise, position) ? <Button variant="quiet" label={`Fazer back-off (−${cut}%)`} onPress={() => change((live) => toBackoff(live, index, position, cut))} /> : null}
            <Alert>{error}</Alert>
            <Pressable accessibilityRole="button" onPress={() => tick(position)} style={({ pressed }) => [local.done, pressed && styles.pressed]}>
              <Text style={local.doneLabel}>✓  Série feita</Text>
            </Pressable>
            <More key={`tipo-${position}`} label="Editar esta série">
              <Choice required label="Tipo da série" options={KINDS} value={set.type} onChange={(kind) => change((live) => (kind === 'backoff' ? toBackoff(live, index, position, cut) : setKind(live, index, position, kind as LiveSet['type'])))} />
              <Muted>Back-off: depois das séries pesadas, a carga cai {cut}% para você fazer mais repetições. Drop set: baixa a carga e continua sem descansar.</Muted>
            </More>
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
        <ConfirmButton label="Tirar do treino" confirm="Tirar exercício" explanation={`${exercise.title} sai deste treino${count ? ` e você perde ${count} ${count === 1 ? 'série feita' : 'séries feitas'}` : ', com todas as séries dele'}. A sua rotina guardada não muda.`} onConfirm={() => change((live) => removeExercise(live, index))} />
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

function Finish({ live, done, left, onSaved }: { live: LiveWorkout; done: number; left: number; onSaved: (sent: LiveWorkout) => void }) {
  const styles = useStyles();
  const local = useLocal();
  const records = live.exercises.flatMap((exercise) => { const record = recordOf(exercise); return record ? [{ title: exercise.title, record }] : []; });
  const { update } = useLive();
  const { readTraining, refreshTraining } = useOrbe();
  const [state, setState] = useState<'idle' | 'sending' | SendOutcome>('idle');
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  /** O fim antes de a pessoa digitar: apagar o campo volta para ele. */
  const [before, setBefore] = useState<string | null>(null);
  const sending = useRef(false);
  const seconds = elapsedSeconds(live, 0);
  const volume = volumeOf(live, useMuscles());
  const save = async () => {
    if (sending.current) return;
    sending.current = true;
    setError(null);
    try {
      const content = payloadOf(live);
      setState('sending');
      const outcome = outcomeOf(await readTraining(buildSendScript('workout/save', content)));
      setState(outcome);
      if (outcome === 'ok') {
        refreshTraining(true);
        onSaved(live);
      }
    } catch (cause) {
      setState('idle');
      setError(messageOf(cause));
    } finally {
      sending.current = false;
    }
  };
  const busy = state === 'sending';
  const lengthen = (minutes: number) => { setTyped(''); update((current) => changeDuration(current, minutes)); };
  const typeMinutes = (text: string) => {
    if (busy) return;
    const digits = text.replace(/\D/g, '');
    const start = typed ? before : live.finishedAt;
    if (!typed) setBefore(start);
    setTyped(digits);
    update((current) => (Number(digits) ? setDuration(current, Number(digits)) : { ...current, finishedAt: start }));
  };
  return (
    <Screen
      title="Concluir treino"
      mood={records.length ? 'festa' : undefined}
      subtitle={live.title}
      onBack={() => { if (!busy) update(reopen); }}
      footer={
        <>
          <Alert>{error ?? (state === 'idle' || busy ? null : MESSAGES[state] ?? `Não foi possível salvar. ${KEPT}`)}</Alert>
          {state === 'login' ? <Button label="Entrar de novo" onPress={() => router.push('/conectar')} /> : null}
          <Button variant={state === 'login' ? 'quiet' : 'primary'} busy={busy} label={busy ? 'Salvando…' : 'Salvar treino'} onPress={save} />
        </>
      }>
      <Card>
        <Text style={styles.big}>{done} <Text style={styles.unit}>{done === 1 ? 'série feita' : 'séries feitas'}</Text></Text>
        {left ? <Muted>{left} {left === 1 ? 'série não marcada fica' : 'séries não marcadas ficam'} de fora.</Muted> : null}
        <View style={local.field}>
          <Text style={styles.muted}>{forgotten(live) ? 'Duração até a última série marcada, porque o treino ficou aberto. Corrija se precisar.' : 'Duração. Corrija se precisar.'}</Text>
          <Stepper label="5 minutos" value={`${Math.round(seconds / 60)} min`} canLess={!busy && seconds > 60} onLess={() => lengthen(-5)} onMore={() => { if (!busy) lengthen(5); }} />
          <TextField label="Ou digite os minutos" value={typed} onChange={typeMinutes} numeric maxLength={4} />
          {Number(typed) > Math.round(seconds / 60) ? <Muted>{`O máximo é ${Math.round(seconds / 60)} min: é o tempo desde que o treino começou.`}</Muted> : null}
        </View>
      </Card>
      {volume.sets ? (
        <Card title="Volume do treino" help="Séries válidas, sem aquecimento. A carga total soma os quilos vezes as repetições; peso do corpo e exercícios assistidos entram só nas séries.">
          {volume.load ? <Text style={styles.big}>{volume.load.toLocaleString('pt-BR')} <Text style={styles.unit}>kg no total</Text></Text> : null}
          {volume.rows.map(({ muscle, sets, load }) => <Row key={muscle} label={MUSCLES[muscle] ?? muscle} detail={load ? `${Math.round(load).toLocaleString('pt-BR')} kg` : undefined} value={`${sets} ${sets === 1 ? 'série' : 'séries'}`} />)}
          {volume.unknown ? <Muted>{volume.unknown} {volume.unknown === 1 ? 'série entra' : 'séries entram'} só no total: o músculo do exercício não é conhecido.</Muted> : null}
        </Card>
      ) : null}
      {live.finishedAt ? <WatchWorkout fresh from={Date.parse(live.startedAt)} to={Date.parse(live.finishedAt)} /> : null}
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
  lefts: { flexDirection: 'row', gap: 6 },
  left: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  open: { borderColor: colors.goldSoft },
  active: { gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface },
  field: { gap: spacing.sm },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: { flex: 1, minWidth: 0, textAlign: 'center' },
  round: { width: 56, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple },
  done: { minHeight: 60, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.action },
  doneLabel: { color: colors.onAction, fontSize: 18, fontWeight: '800' },
}));

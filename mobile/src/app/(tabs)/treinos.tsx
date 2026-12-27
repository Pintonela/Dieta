import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Alert, Button, Card, ConfirmButton, Heading, formatNumber, LinkButton, MenuTile, More, Muted, Row, Screen, StateCard, TileGrid, useStyles, WithSnapshot, UNDER_BAR } from '@/components/ui';
import { buildReadScript, buildSendScript } from '@/data/cloud-workouts';
import { useOpenWorkout } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { useTiredness } from '@/data/use-health';
import { WatchWorkout } from '@/components/watch-workout';
import { activeWeek, asksReason, stayQuiet } from '@/domain/light-week';
import { startEmpty } from '@/domain/live-workout';
import { DAYS, dayIdOf, formatDate, localDateKey } from '@/domain/orbe-state';
import { useSaved } from '@/data/use-saved';
import { todaySession } from '@/domain/today-session';
import { exerciseKey } from '@/domain/training';
import { outcomeOf } from '@/domain/training-catalog';
import { describeSet, type Exercise, isOwn, joinWorkouts, lastSevenDays, parseTraining, previousTop, setNames, setsOf, topSet, type Training, type Workout } from '@/domain/workouts';
import { useColors, themed, spacing } from '@/theme';

const minutes = (seconds: number | null) => (seconds === null ? '—' : `${formatNumber(Math.floor(seconds / 60))} min`);
const clock = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
const moment = (time: string) => `${formatDate(localDateKey(new Date(time)))}, às ${clock(new Date(time))}`;

/** Páginas antigas, só na memória. `key` diz de qual lista recente elas são a continuação. */
type Older = { key: string; workouts: Workout[]; next: string | null; failed: boolean };

export default function TrainingScreen() {
  const styles = useStyles();
  const local = useLocal();
  const { loading, snapshot, training, trainingStatus, refreshTraining, readTraining } = useOrbe();
  const { live, begin, light, changeLight } = useOpenWorkout();
  const insets = useSafeAreaInsets();
  const [stored, setStored] = useState<Older | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));

  // Treino novo ou excluído muda a lista recente: as páginas antigas são lidas de novo, sem buraco nem repetição.
  const key = `${training?.next}|${training?.sync?.stored}|${training?.sync?.own}`;
  const older = stored?.key === key ? stored : null;
  const workouts = training ? joinWorkouts(training.workouts, older?.workouts ?? []) : [];
  const next = older ? older.next : training?.next ?? null;
  const importing = trainingStatus === 'loading' && Boolean(training?.sync && !training.sync.done);
  const canRead = next !== null && !importing && snapshot?.source === 'cloud';

  async function readOlder() {
    if (next === null || !canRead || reading === key) return;
    setReading(key);
    const known = older?.workouts ?? [];
    const result = await readTraining(buildReadScript(`workouts?limit=20&before=${encodeURIComponent(next)}`));
    let page: Training | null = null;
    try {
      if (result.type === 'loaded') page = parseTraining(result.body);
    } catch {
      // Resposta inválida conta como falha, com botão para tentar de novo.
    }
    setStored(page
      ? { key, workouts: [...known, ...page.workouts], next: page.next ?? null, failed: false }
      : { key, workouts: known, next, failed: true });
    setReading(null);
  }

  const cloud = snapshot?.source === 'cloud';
  const { plans, routines, synced } = useSaved();
  /** Sem nada guardado, a lista de rotinas abriria vazia: vai direto montar o primeiro treino. */
  const none = synced && plans?.length === 0 && routines?.length === 0;
  const session = cloud && snapshot && plans ? todaySession(snapshot, undefined, plans) : null;
  const lightWeek = light ? activeWeek(light) : null;
  const tired = useTiredness();
  const asks = light && cloud && training ? asksReason(training.workouts, light, undefined, tired) : null;
  const sync = training?.sync;
  // Falha, login ou histórico incompleto aparecem no alto; com tudo em dia, a situação fica no fim.
  const attention = !cloud || !training || trainingStatus === 'login' || trainingStatus === 'failed' || Boolean(sync && (!sync.done || (sync.paused && trainingStatus === 'idle')));

  if (loading || !snapshot) return <Screen title="Treino" subtitle="Seus treinos e a sua evolução"><WithSnapshot>{() => null}</WithSnapshot></Screen>;
  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + UNDER_BAR }, { paddingTop: insets.top + spacing.md }]}
      data={workouts}
      keyExtractor={(workout) => workout.id}
      initialNumToRender={6}
      // Puxar para baixo atualiza, já que o fim da lista pode estar longe.
      onRefresh={cloud ? () => refreshTraining(true) : undefined}
      refreshing={false}
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (!older?.failed) readOlder();
      }}
      renderItem={({ item, index }) => {
        const month = monthOf(item);
        return (
          <View style={local.stack}>
            {index === 0 || monthOf(workouts[index - 1]) !== month ? <Text accessibilityRole="header" style={styles.cardTitle}>{month}</Text> : null}
            <WorkoutCard previousIn={workouts} workout={item} />
          </View>
        );
      }}
      ListHeaderComponent={
        <View style={local.stack}>
          <Heading brand scene="agacho" title="Treino" subtitle="Seus treinos e a sua evolução" />
          {live ? (
            <Card title="Treino em andamento">
              <Muted>{live.title}</Muted>
              <Button icon={PLAY} label="Continuar treino" onPress={() => router.push('/treino')} />
            </Card>
          ) : cloud ? (
            <Card title={session && session !== 'descanso' ? `Hoje: ${session.name}` : 'Vamos treinar?'}>
              {session === 'descanso' ? <Muted>Hoje é descanso na sua semana. Se quiser treinar, tudo bem.</Muted> : null}
              <Button icon={PLAY} label="Começar treino" onPress={() => router.push(none ? '/novo-treino' : '/rotinas')} />
              {none ? <Muted>Você ainda não tem treino guardado. O Norbi monta o primeiro com você.</Muted> : null}
              {live === null ? <Button variant="quiet" label="Treino livre, sem rotina" onPress={() => { begin(startEmpty()); router.push('/treino'); }} /> : null}
            </Card>
          ) : null}
          <MenuTile highlight icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} label="Criar treino com o Norbi" detail="Musculação, cardio, mobilidade e mais" onPress={() => router.push('/novo-treino')} />
          {attention ? <Status cloud={cloud} /> : trainingStatus === 'loading' ? <Muted>Buscando treinos novos…</Muted> : null}
          {lightWeek ? <MenuTile icon={LIGHT} label="Semana leve" detail={`Menos séries até ${formatDate(lightWeek.until)}`} onPress={() => router.push('/semana-leve')} />
            : asks ? (
              <Card title={asks === 'relogio' ? 'O seu corpo parece cansado' : 'Seu rendimento caiu um pouco'}>
                {asks === 'relogio' && tired ? <Muted>{`O relógio mostrou energia baixa em ${tired.low} dos ${tired.measured} dias medidos nesta semana.`}</Muted> : null}
                <Muted>Isso acontece. Conte o que houve e o Norbi diz se vale ter uma semana mais leve.</Muted>
                <Button label="Contar o que houve" onPress={() => router.push('/semana-leve')} />
                <LinkButton label="Agora não" onPress={() => changeLight(stayQuiet(light!))} />
              </Card>
            ) : null}
          {training?.workouts.length ? <Week training={training} /> : null}
          {cloud ? (
            <TileGrid tiles={[
              { icon: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }, label: 'Minha semana', onPress: () => router.push('/semana') },
              { icon: { ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }, label: 'Exercícios', onPress: () => router.push('/exercicios') },
              { icon: { ios: 'list.bullet', android: 'list_alt', web: 'list_alt' }, label: 'Rotinas', onPress: () => router.push('/rotinas') },
            ]} />
          ) : null}
          {cloud ? <More label="Avançado"><MenuTile icon={{ ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' }} label="Volume da semana" detail="Séries por músculo" onPress={() => router.push('/volume')} /></More> : null}
          {training && !training.workouts.length ? <StateCard text="Nenhum treino guardado ainda. Comece o primeiro!" /> : null}
        </View>
      }
      ListFooterComponent={
        <View style={local.stack}>
          {canRead && reading === key ? <Muted>Buscando treinos mais antigos…</Muted> : null}
          {canRead && reading !== key ? (
            <>
              {older?.failed ? <Muted>Não foi possível buscar os treinos mais antigos.</Muted> : null}
              <Button variant="quiet" label="Ver treinos mais antigos" onPress={readOlder} />
            </>
          ) : null}
          {training?.sync?.done && next === null && workouts.length ? <Muted>Este é o começo do seu histórico.</Muted> : null}
          {training?.more && !training.sync && workouts.length ? <Muted>Estes são os {workouts.length} treinos mais recentes.</Muted> : null}
          {attention || !workouts.length ? null : <Status cloud={cloud} />}
        </View>
      }
    />
  );
}

const LIGHT = { ios: 'leaf', android: 'spa', web: 'spa' } as const;
const PLAY = { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' } as const;
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const monthOf = (workout: Workout) => {
  const start = new Date(workout.startTime);
  return `${MONTHS[start.getMonth()]} de ${start.getFullYear()}`;
};

/** De onde vêm os treinos, até onde a importação chegou e o que fazer se parou. */
function Status({ cloud }: { cloud: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const { training, trainingStatus, refreshTraining } = useOrbe();
  const sync = training?.sync;
  const partial = sync && !sync.done;
  return (
    <Card title={partial ? 'Trazendo seu histórico' : undefined}>
      {partial ? (
        <>
          <Text style={styles.body}>{formatNumber(sync.stored)}{sync.expected ? ` de ${formatNumber(sync.expected)}` : ''} treinos guardados</Text>
          {sync.expected ? <View style={styles.barTrack}><View style={[styles.barFill, { backgroundColor: colors.progress, width: `${Math.min(100, (sync.stored / sync.expected) * 100)}%` }]} /></View> : null}
          <Muted>{trainingStatus === 'loading' ? 'Você pode continuar usando o app.' : 'A importação parou no meio e continua daqui quando você atualizar.'}</Muted>
        </>
      ) : trainingStatus === 'loading' ? <Muted>Buscando os treinos…</Muted> : null}
      {trainingStatus === 'failed' || (sync?.paused && trainingStatus === 'idle') ? <Muted>Não foi possível buscar treinos novos agora.</Muted> : null}
      {trainingStatus === 'login' ? <Muted>Sua sessão terminou. Entre de novo para buscar os treinos.</Muted> : null}
      {training && !partial ? (
        <Muted>
          {sync ? `${formatNumber(sync.stored + (sync.own ?? 0))} ${sync.stored + (sync.own ?? 0) === 1 ? 'treino guardado' : 'treinos guardados'}. ` : ''}
          Atualizado em {moment(sync?.syncedAt ?? training.fetchedAt)}.
        </Muted>
      ) : null}
      {cloud ? null : <Muted>Entre para buscar seus treinos.</Muted>}
      {!cloud || trainingStatus === 'login'
        ? <Button variant={cloud ? 'quiet' : 'primary'} label="Entrar e buscar" onPress={() => router.push('/conectar')} />
        : trainingStatus !== 'loading' ? <Button variant="quiet" label="Atualizar treinos" onPress={() => refreshTraining(true)} /> : null}
    </Card>
  );
}

function Week({ training }: { training: Training }) {
  const styles = useStyles();
  const local = useLocal();
  const week = lastSevenDays(training);
  const days = `${week.trainedDays} ${week.trainedDays === 1 ? 'dia' : 'dias'}`;
  return (
    <Card>
      <View>
        <Text style={styles.big}>{week.known ? days : '—'} <Text style={styles.unit}>com treino</Text></Text>
        <Muted>Últimos 7 dias{week.staleSince ? ` · lidos até ${formatDate(week.staleSince)}` : week.complete ? '' : ' · pode haver mais treinos nesse período'}</Muted>
      </View>
      <View accessible accessibilityLabel={week.known ? `${days} com treino nos últimos 7 dias` : 'Treinos dos últimos 7 dias ainda não lidos'} style={local.week}>
        {week.days.map((day) => (
          <View key={day.key} style={local.day}>
            <View style={[local.planet, day.trained && local.planetOn]} />
            <Text maxFontSizeMultiplier={1.3} style={styles.small}>{DAYS.find((entry) => entry.id === dayIdOf(day.date))?.short}</Text>
          </View>
        ))}
      </View>
      <View style={styles.macros}>
        {[
          { label: 'Treinos', value: week.known ? formatNumber(week.sessions) : '—' },
          { label: 'Duração', value: minutes(week.durationSeconds) },
          { label: 'Séries', value: week.sets === null || !week.known ? '—' : formatNumber(week.sets) },
        ].map((entry) => (
          <View key={entry.label} style={styles.macro}>
            <Text maxFontSizeMultiplier={1.2} style={styles.small}>{entry.label}</Text>
            <Text maxFontSizeMultiplier={1.2} style={styles.value}>{entry.value}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Só para treino guardado pelo Norbi: o que veio do Hevy voltaria na próxima leitura. */
function DeleteWorkout({ id }: { id: string }) {
  const { readTraining, refreshTraining } = useOrbe();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    const outcome = outcomeOf(await readTraining(buildSendScript('workout/delete', { id })));
    setBusy(false);
    setFailed(outcome !== 'ok');
    if (outcome === 'ok') refreshTraining(true);
  };
  return (
    <>
      <Alert>{failed ? 'Não foi possível apagar agora. Tente de novo.' : null}</Alert>
      {busy ? <Button variant="quiet" busy label="Apagando…" onPress={() => {}} /> : <ConfirmButton label="Apagar treino" confirm="Apagar" explanation="Este treino sai do seu histórico e da sua evolução." onConfirm={() => { remove(); }} />}
    </>
  );
}

function WorkoutCard({ previousIn, workout }: { previousIn: Workout[]; workout: Workout }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const start = new Date(workout.startTime);
  const sets = setsOf(workout);
  const count = workout.exercises.length;
  const when = `${DAYS.find((entry) => entry.id === dayIdOf(start))?.short}, ${formatDate(localDateKey(start))} às ${clock(start)}`;
  const details = [
    workout.durationSeconds === null ? null : minutes(workout.durationSeconds),
    count ? `${count} ${count === 1 ? 'exercício' : 'exercícios'}` : null,
    sets === null ? null : `${sets} ${sets === 1 ? 'série' : 'séries'}`,
  ].filter(Boolean).join(' · ');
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
          <Text style={styles.cardTitle}>{workout.title}</Text>
          <Text style={styles.small}>{when}</Text>
          {details ? <Text style={styles.small}>{details}</Text> : null}
        </View>
        {count ? <Text style={styles.linkLabel}>{open ? 'Fechar' : 'Ver'}</Text> : null}
      </Pressable>
      {open ? workout.exercises.map((exercise, index) => (
        <ExerciseSets key={index} exercise={exercise} previous={previousTop({ workouts: previousIn }, workout, exercise.title)} />
      )) : null}
      {open && workout.durationSeconds ? <WatchWorkout from={start.getTime()} to={start.getTime() + workout.durationSeconds * 1000} /> : null}
      {open && isOwn(workout) ? <DeleteWorkout id={workout.id} /> : null}
    </Card>
  );
}

function ExerciseSets({ exercise, previous }: { exercise: Exercise; previous: ReturnType<typeof previousTop> }) {
  const styles = useStyles();
  const count = exercise.sets === null ? '—' : `${exercise.sets} ${exercise.sets === 1 ? 'série' : 'séries'}`;
  const best = topSet(exercise);
  const names = setNames(exercise.details ?? []);
  return (
    <View style={styles.section}>
      <Row strong label={exercise.title} value={count} hint="Abre a evolução do exercício" onPress={() => router.push({ pathname: '/exercicio', params: { id: exerciseKey(exercise), title: exercise.title } })} />
      {exercise.details?.map((set, index) => (
        <Row
          key={index}
          label={names[index]}
          detail={set.rpe === null ? undefined : `esforço ${String(set.rpe).replace('.', ',')} de 10`}
          value={describeSet(set) ?? '—'}
        />
      ))}
      {best && previous ? <Text style={styles.small}>Maior carga: {describeSet(best)}. Antes, em {formatDate(localDateKey(new Date(previous.startTime)))}: {describeSet(previous.set)}.</Text> : null}
    </View>
  );
}

const useLocal = themed((colors) => ({
  stack: { gap: spacing.md },
  week: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: spacing.xs },
  planet: { width: 26, height: 26, borderRadius: 13, borderWidth: 3, borderColor: colors.track },
  planetOn: { backgroundColor: colors.progress, borderColor: colors.progress },
}));

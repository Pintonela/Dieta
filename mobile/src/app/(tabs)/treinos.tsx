import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, formatNumber, Muted, Row, Screen, styles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { DAYS, dayIdOf, formatDate, localDateKey } from '@/domain/orbe-state';
import { describeSet, type Exercise, lastSevenDays, previousTop, setsOf, topSet, type Training, type Workout } from '@/domain/workouts';
import { colors, spacing } from '@/theme';

const minutes = (seconds: number | null) => (seconds === null ? '—' : `${formatNumber(Math.floor(seconds / 60))} min`);
const clock = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

export default function TrainingScreen() {
  const { training, trainingStatus, refreshTraining } = useOrbe();
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));
  return (
    <Screen title="Treinos" subtitle="Seus treinos do Hevy">
      <WithSnapshot>
        {(snapshot) => (
          <>
            {training ? <Week training={training} /> : null}
            <Card>
              {trainingStatus === 'loading' ? <Muted>Buscando os treinos…</Muted> : null}
              {trainingStatus === 'failed' ? <Muted>Não foi possível buscar os treinos agora.</Muted> : null}
              {trainingStatus === 'login' ? <Muted>Sua sessão terminou. Entre de novo para buscar os treinos.</Muted> : null}
              {training ? <Muted>Atualizado em {formatDate(localDateKey(new Date(training.fetchedAt)))}, às {clock(new Date(training.fetchedAt))}.</Muted> : null}
              {snapshot.source !== 'cloud' || trainingStatus === 'login'
                ? <Button label="Entrar e buscar" onPress={() => router.push('/conectar')} />
                : trainingStatus !== 'loading' ? <Button variant="quiet" label="Atualizar treinos" onPress={() => refreshTraining(true)} /> : null}
            </Card>
            {training && !training.workouts.length ? <Card><Muted>Nenhum treino encontrado no Hevy.</Muted></Card> : null}
            {training?.workouts.map((workout) => <WorkoutCard key={workout.id} training={training} workout={workout} />)}
            {training?.more && training.workouts.length ? <Muted>Estes são os {training.workouts.length} treinos mais recentes.</Muted> : null}
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}

function Week({ training }: { training: Training }) {
  const week = lastSevenDays(training);
  const days = `${week.trainedDays} ${week.trainedDays === 1 ? 'dia' : 'dias'}`;
  return (
    <Card>
      <View>
        <Text style={styles.big}>{days} <Text style={styles.unit}>com treino</Text></Text>
        <Muted>Últimos 7 dias{week.complete ? '' : ' · pode haver mais treinos nesse período'}</Muted>
      </View>
      <View accessible accessibilityLabel={`${days} com treino nos últimos 7 dias`} style={local.week}>
        {week.days.map((day) => (
          <View key={day.key} style={local.day}>
            <View style={[local.planet, day.trained && local.planetOn]} />
            <Text maxFontSizeMultiplier={1.3} style={styles.small}>{DAYS.find((entry) => entry.id === dayIdOf(day.date))?.short}</Text>
          </View>
        ))}
      </View>
      <View style={styles.macros}>
        {[
          { label: 'Treinos', value: formatNumber(week.sessions) },
          { label: 'Duração', value: minutes(week.durationSeconds) },
          { label: 'Séries', value: week.sets === null ? '—' : formatNumber(week.sets) },
        ].map((entry) => (
          <View key={entry.label} style={styles.macro}>
            <Text style={styles.small}>{entry.label}</Text>
            <Text style={styles.value}>{entry.value}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

function WorkoutCard({ training, workout }: { training: Training; workout: Workout }) {
  const [open, setOpen] = useState(false);
  const start = new Date(workout.startTime);
  const sets = setsOf(workout);
  const count = workout.exercises.length;
  const details = [
    `${DAYS.find((entry) => entry.id === dayIdOf(start))?.short}, ${formatDate(localDateKey(start))} às ${clock(start)}`,
    workout.durationSeconds === null ? null : minutes(workout.durationSeconds),
    count ? `${count} ${count === 1 ? 'exercício' : 'exercícios'}` : null,
    sets === null ? null : `${sets} ${sets === 1 ? 'série' : 'séries'}`,
  ].filter(Boolean).join(' · ');
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        disabled={!count}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.row, styles.checkRow, pressed && styles.pressed]}>
        <View style={styles.rowLabel}>
          <Text style={styles.cardTitle}>{workout.title}</Text>
          <Text style={styles.small}>{details}</Text>
        </View>
        {count ? <Text style={local.toggle}>{open ? 'Fechar' : 'Ver'}</Text> : null}
      </Pressable>
      {open ? workout.exercises.map((exercise, index) => (
        <ExerciseSets key={index} exercise={exercise} previous={previousTop(training, workout, exercise.title)} />
      )) : null}
    </Card>
  );
}

const SET_NAMES = { warmup: 'Aquecimento', dropset: 'Drop set', failure: 'Até a falha' };

function ExerciseSets({ exercise, previous }: { exercise: Exercise; previous: ReturnType<typeof previousTop> }) {
  const count = exercise.sets === null ? '—' : `${exercise.sets} ${exercise.sets === 1 ? 'série' : 'séries'}`;
  const best = topSet(exercise);
  return (
    <View style={styles.section}>
      <Row strong label={exercise.title} value={count} />
      {exercise.details?.map((set, index) => (
        <Row
          key={index}
          label={`Série ${index + 1}`}
          detail={[set.type && set.type !== 'normal' ? SET_NAMES[set.type] : null, set.rpe === null ? null : `esforço ${String(set.rpe).replace('.', ',')} de 10`].filter(Boolean).join(' · ') || undefined}
          value={describeSet(set) ?? '—'}
        />
      ))}
      {best && previous ? <Text style={styles.small}>Maior carga: {describeSet(best)}. Antes, em {formatDate(localDateKey(new Date(previous.startTime)))}: {describeSet(previous.set)}.</Text> : null}
    </View>
  );
}

const local = StyleSheet.create({
  week: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: spacing.xs },
  planet: { width: 26, height: 26, borderRadius: 13, borderWidth: 3, borderColor: colors.track },
  planetOn: { backgroundColor: colors.goldSoft, borderColor: colors.goldSoft },
  toggle: { color: colors.purpleBright, fontSize: 14, fontWeight: '700' },
});

import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { TrendChart } from '@/components/trend-chart';
import { Button, Card, formatNumber, Muted, Row, Screen, styles, WithSnapshot } from '@/components/ui';
import { buildReadScript } from '@/data/cloud-workouts';
import { useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { formatDate } from '@/domain/orbe-state';
import { describeReadFailure, historyOf, parseHistory, progressOf, sessionDay, type ExerciseHistory } from '@/domain/training';
import { EQUIPMENT, EXERCISE_TYPES, labelOf, MUSCLES, type CatalogExercise } from '@/domain/training-catalog';
import { describeSet } from '@/domain/workouts';
import { radius } from '@/theme';

const FIRST = 10;
const close = () => (router.canGoBack() ? router.back() : router.replace('/exercicios'));

export default function ExerciseScreen() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { training, catalog, loadCatalog } = useOrbe();
  const read = useTrainingRead(training?.sync && id ? buildReadScript(`exercise?id=${encodeURIComponent(id)}`) : null, parseHistory);
  useFocusEffect(useCallback(() => loadCatalog(), [loadCatalog]));
  const history = read.data ?? (training && !training.sync ? historyOf(training.workouts, id) : null);
  const failure = read.failure ? describeReadFailure(read.failure) : null;
  const about = catalog?.exercises.find((entry) => entry.id === id);
  const name = about?.title ?? history?.title ?? title ?? 'Exercício';
  return (
    <Screen title={name} subtitle="Sua evolução nos treinos do Hevy">
      <WithSnapshot>
        {() => (
          <>
            {history ? <History history={history} assisted={about ? about.type === 'bodyweight_assisted_reps' : /assist/i.test(name)} /> : (
              <Card>
                <Muted>{failure?.message ?? (read.loading ? 'Buscando a evolução…' : 'Abra Treinos para buscar do Hevy.')}</Muted>
                {failure?.action ? <Button label={failure.action} onPress={read.failure === 'login' ? () => router.push('/conectar') : read.retry} /> : null}
              </Card>
            )}
            {training && !training.sync ? <Muted>Só entre os {training.workouts.length} treinos mais recentes: o servidor ainda não guarda o histórico completo.</Muted> : null}
            {training?.sync && !training.sync.done ? <Muted>O histórico ainda está sendo importado: pode haver treinos mais antigos.</Muted> : null}
            {read.data?.more ? <Muted>Mostra as vezes mais recentes; há outras mais antigas.</Muted> : null}
            {about ? <About exercise={about} /> : null}
            <Button variant="quiet" label="Voltar" onPress={close} />
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}

function About({ exercise }: { exercise: CatalogExercise }) {
  return (
    <Card title="Sobre o exercício">
      {exercise.image ? <Image accessibilityLabel={`Imagem de ${exercise.title}`} source={exercise.image} contentFit="contain" style={local.image} /> : null}
      <Row label="Músculo principal" value={labelOf(MUSCLES, exercise.muscle) ?? '—'} />
      {exercise.otherMuscles.length ? <Row label="Também trabalha" detail={exercise.otherMuscles.map((muscle) => labelOf(MUSCLES, muscle)).join(', ')} value="" /> : null}
      <Row label="Equipamento" value={labelOf(EQUIPMENT, exercise.equipment) ?? '—'} />
      <Row label="O que se anota" value={labelOf(EXERCISE_TYPES, exercise.type) ?? '—'} />
      <Muted>{exercise.custom ? 'Criado por você no Hevy.' : 'Do catálogo do Hevy.'}</Muted>
    </Card>
  );
}

function History({ history, assisted }: { history: ExerciseHistory; assisted: boolean }) {
  const [all, setAll] = useState(false);
  const { sessions } = history;
  const progress = progressOf(history);
  if (!sessions.length) return <Card><Muted>Você ainda não fez este exercício. A evolução aparece depois do primeiro treino.</Muted></Card>;
  const change = progress?.difference ?? null;
  return (
    <>
      {progress ? (
        <Card>
          <View>
            <Muted>{progress.label} mais recente · {formatDate(sessionDay(progress.latest.session))}</Muted>
            <Text style={styles.big}>{describeSet(progress.latest.set)}</Text>
          </View>
          {change === null ? null : (
            <Text style={styles.body}>
              {Math.abs(change) < 0.05 ? 'Igual à primeira vez' : `${change > 0 ? '+' : '−'}${formatNumber(Math.abs(change), 1)} ${progress.unit} desde a primeira vez`}, em {formatDate(sessionDay(progress.first.session))}
            </Text>
          )}
          {assisted && progress.label === 'Carga'
            ? <Muted>Aqui a carga é a ajuda da máquina: quanto menor, mais força.</Muted>
            : <Row label="Maior marca" detail={formatDate(sessionDay(progress.record.session))} value={describeSet(progress.record.set) ?? '—'} />}
        </Card>
      ) : <Card><Muted>O Hevy não tem carga, repetições, distância nem tempo registrados neste exercício.</Muted></Card>}
      {progress ? (
        <Card title={`${progress.label} ao longo do tempo`}>
          {progress.points.length > 1
            ? <TrendChart points={progress.points} unit={progress.unit} label={progress.label} />
            : <Muted>O gráfico aparece a partir do segundo dia com este exercício.</Muted>}
          <Muted>Cada ponto é {progress.explanation}, sem contar aquecimento, como você registrou no Hevy. Dias sem registro ficam de fora.</Muted>
        </Card>
      ) : null}
      <Card title="Vez a vez">
        {(all ? sessions : sessions.slice(0, FIRST)).map((session) => {
          const mark = progress?.marks.find((entry) => entry.session.workoutId === session.workoutId);
          return <Row key={session.workoutId} label={formatDate(sessionDay(session))} detail={session.workoutTitle} value={(mark && describeSet(mark.set)) ?? '—'} />;
        })}
        {!all && sessions.length > FIRST ? <Button variant="quiet" label={`Ver as ${sessions.length} vezes`} onPress={() => setAll(true)} /> : null}
      </Card>
    </>
  );
}

const local = StyleSheet.create({
  image: { width: '100%', height: 180, borderRadius: radius.md, backgroundColor: '#ffffff' },
});

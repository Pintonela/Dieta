import { Image } from 'expo-image';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TrendChart } from '@/components/trend-chart';
import { Alert, Button, Card, ConfirmButton, formatNumber, More, Muted, Row, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { buildReadScript } from '@/data/cloud-workouts';
import { useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { useCatalog } from '@/data/use-catalog';
import { useSaved } from '@/data/use-saved';
import { findInLibrary, getLibrary } from '@/data/use-library';
import { LIBRARY_CREDIT, LIBRARY_PREFIX, type LibraryExercise } from '@/domain/exercise-library';
import { formatDate } from '@/domain/orbe-state';
import { isOwnExercise } from '@/domain/own-exercises';
import { describeReadFailure, historyOf, parseHistory, progressOf, sessionDay, type ExerciseHistory } from '@/domain/training';
import { EQUIPMENT, EXERCISE_TYPES, labelOf, MUSCLES, type CatalogExercise } from '@/domain/training-catalog';
import { describeSet } from '@/domain/workouts';
import { radius } from '@/theme';

const FIRST = 10;
const close = () => (router.canGoBack() ? router.back() : router.replace('/exercicios'));

export default function ExerciseScreen() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { training } = useOrbe();
  const { catalog } = useCatalog();
  const open = id?.startsWith(LIBRARY_PREFIX) ? getLibrary().find((entry) => entry.id === id) ?? null : null;
  const read = useTrainingRead(training?.sync && id ? buildReadScript(`exercise?id=${encodeURIComponent(id)}`) : null, parseHistory);
  const history = read.data ?? (training && !training.sync ? historyOf(training.workouts, id) : null);
  const failure = read.failure ? describeReadFailure(read.failure) : null;
  const about = open ?? catalog?.exercises.find((entry) => entry.id === id);
  const guide = open ?? findInLibrary({ title: about?.title ?? history?.title ?? title ?? '', equipment: about?.equipment ?? null });
  const name = about?.title ?? history?.title ?? title ?? 'Exercício';
  const assisted = about ? about.type === 'bodyweight_assisted_reps' : /assist/i.test(name);
  return (
    <Screen title={name} subtitle="Como fazer e a sua evolução" onBack={close}>
      <WithSnapshot>
        {() => (
          <>
            {history?.sessions.length ? <Summary history={history} assisted={assisted} /> : null}
            {guide ? <Guide guide={guide} /> : null}
            {history ? <Timeline history={history} /> : (
              <StateCard
                busy={!failure && read.loading}
                text={failure?.message ?? (read.loading ? 'Buscando a evolução…' : 'Abra a aba Treino para buscar seu histórico.')}
                action={failure?.action ?? undefined}
                onPress={read.failure === 'login' ? () => router.push('/conectar') : read.retry}
              />
            )}
            {training && !training.sync ? <Muted>Só entre os {training.workouts.length} treinos mais recentes: o servidor ainda não guarda o histórico completo.</Muted> : null}
            {training?.sync && !training.sync.done ? <Muted>O histórico ainda está sendo importado: pode haver treinos mais antigos.</Muted> : null}
            {read.data?.more ? <Muted>Mostra as vezes mais recentes; há outras mais antigas.</Muted> : null}
            {about ? (guide ? <More label="Sobre o exercício"><About exercise={about} /></More> : <About exercise={about} />) : null}
            {about && isOwnExercise(about.id) ? <Mine exercise={about} /> : null}
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}

function Guide({ guide }: { guide: LibraryExercise }) {
  const styles = useStyles();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  return (
    <Card title="Como fazer">
      {guide.animation && !failed ? (
        <Image accessibilityLabel={`Animação de ${guide.title}`} source={guide.animation} contentFit="contain" cachePolicy="disk" onLoad={() => setReady(true)} onError={() => setFailed(true)} style={local.animation} />
      ) : null}
      {guide.animation && !ready && !failed ? <Muted>Carregando a animação…</Muted> : null}
      {failed ? <Muted>A animação precisa de internet para abrir.</Muted> : null}
      <Muted>Instruções em inglês, como na lista original.</Muted>
      {guide.steps.map((step, index) => <Text key={step} style={styles.body}>{index + 1}. {step}</Text>)}
      {guide.tips.length ? <More label="Ver dicas">{guide.tips.map((tip) => <Muted key={tip}>{tip}</Muted>)}</More> : null}
      {/* Crédito exigido pela licença: fica sempre à vista. */}
      <Text style={styles.small}>{LIBRARY_CREDIT.text}</Text>
      <View style={local.links}>
        <Link href={LIBRARY_CREDIT.source} asChild><Pressable accessibilityRole="link" style={local.link}><Text style={[styles.small, local.linkLabel]}>Ver a fonte</Text></Pressable></Link>
        <Link href={LIBRARY_CREDIT.license} asChild><Pressable accessibilityRole="link" style={local.link}><Text style={[styles.small, local.linkLabel]}>Ver a licença</Text></Pressable></Link>
      </View>
    </Card>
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
      <Muted>{exercise.id.startsWith(LIBRARY_PREFIX) ? 'Da lista aberta de exercícios.' : exercise.custom ? 'Criado por você.' : 'Guardado na sua conta.'}</Muted>
    </Card>
  );
}

function Mine({ exercise }: { exercise: CatalogExercise }) {
  const { changeExercises } = useSaved();
  const [error, setError] = useState<string | null>(null);
  const remove = () => {
    changeExercises((list) => list.filter(({ id }) => id !== exercise.id)).then(close, () => setError('Não foi possível apagar agora.'));
  };
  return (
    <Card title="Este exercício é seu">
      <Button variant="quiet" label="Editar" onPress={() => router.push({ pathname: '/novo-exercicio', params: { editar: exercise.id } })} />
      <ConfirmButton label="Apagar exercício" confirm="Apagar de vez" explanation="Ele sai da sua lista. Os treinos e as rotinas em que já está continuam como estão." onConfirm={remove} />
      <Alert>{error}</Alert>
    </Card>
  );
}

function Summary({ history, assisted }: { history: ExerciseHistory; assisted: boolean }) {
  const styles = useStyles();
  const progress = progressOf(history);
  if (!progress) return <Card title="Sua evolução"><Muted>Não há carga, repetições, distância nem tempo registrados neste exercício.</Muted></Card>;
  const change = progress.difference;
  return (
    <Card title="Sua evolução">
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
  );
}

function Timeline({ history }: { history: ExerciseHistory }) {
  const [all, setAll] = useState(false);
  const { sessions } = history;
  const progress = progressOf(history);
  if (!sessions.length) return <StateCard text="Você ainda não fez este exercício. A evolução aparece depois do primeiro treino." />;
  return (
    <>
      {progress ? (
        <Card title={`${progress.label} ao longo do tempo`} help={`Cada ponto é ${progress.explanation}, sem contar aquecimento. Dias sem registro ficam de fora.`}>
          {progress.points.length > 1
            ? <TrendChart points={progress.points} unit={progress.unit} label={progress.label} />
            : <Muted>O gráfico aparece a partir do segundo dia com este exercício.</Muted>}
        </Card>
      ) : null}
      <More label="Ver treino por treino">
        <Card>
          {(all ? sessions : sessions.slice(0, FIRST)).map((session) => {
            const mark = progress?.marks.find((entry) => entry.session.workoutId === session.workoutId);
            return <Row key={session.workoutId} label={formatDate(sessionDay(session))} detail={session.workoutTitle} value={(mark && describeSet(mark.set)) ?? '—'} />;
          })}
          {!all && sessions.length > FIRST ? <Button variant="quiet" label={`Ver as ${sessions.length} vezes`} onPress={() => setAll(true)} /> : null}
        </Card>
      </More>
    </>
  );
}

const local = StyleSheet.create({
  animation: { width: '100%', height: 260, borderRadius: radius.md, backgroundColor: '#ffffff' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 24 },
  link: { minHeight: 48, minWidth: 48, justifyContent: 'center' },
  linkLabel: { textDecorationLine: 'underline' },
  image: { width: '100%', height: 180, borderRadius: radius.md, backgroundColor: '#ffffff' },
});

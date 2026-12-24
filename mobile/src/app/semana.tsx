import { router } from 'expo-router';
import { useEffect } from 'react';

import { Button, Card, Muted, Row, Screen, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { goalLabels, goalsOf } from '@/domain/goals';
import { latestAssessment } from '@/domain/nutri-draft';
import { formatDate } from '@/domain/orbe-state';
import { exercisesOf } from '@/domain/training';
import { labelOf, mergeExercises, MUSCLES } from '@/domain/training-catalog';
import { planWeek } from '@/domain/training-week';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

export default function WeekScreen() {
  const { snapshot, training, catalog, loadCatalog } = useOrbe();
  const cloud = snapshot?.source === 'cloud';
  useEffect(() => {
    if (cloud) loadCatalog();
  }, [cloud, loadCatalog]);
  return (
    <Screen title="Semana de treinos" subtitle="Sugerida pela sua avaliação">
      <WithSnapshot>
        {(data) => {
          const assessment = latestAssessment(data);
          if (!assessment) return <Card><Muted>Faça uma avaliação para o app sugerir a sua semana.</Muted><Button label="Fazer avaliação" onPress={() => router.push('/avaliar')} /></Card>;
          const result = planWeek(assessment, catalog ? mergeExercises(catalog.exercises, exercisesOf(training?.workouts ?? [])) : []);
          if ('missing' in result) return <Card title={`Avaliação de ${formatDate(assessment.date)}`}><Muted>{result.missing}</Muted><Button label="Nova avaliação" onPress={() => router.push('/avaliar')} /></Card>;
          const { plan } = result;
          const goals = goalsOf(assessment.focus);
          return (
            <>
              <Card title={`Avaliação de ${formatDate(assessment.date)}`}>
                {goals.length ? <Muted>Objetivos: {goalLabels(goals)}</Muted> : null}
                <Row label="Séries por músculo grande na semana" detail={plan.level ? `Nível ${plan.level}` : 'Nível não informado'} value={`${plan.weeklySets}`} />
                <Muted>É um ponto de partida: se a carga parar de subir por algumas semanas e você estiver descansando bem, acrescente séries aos poucos.</Muted>
                <Muted>Costas altas, braços, glúteos, panturrilhas e abdômen recebem menos séries, porque já trabalham junto nos exercícios grandes.</Muted>
                {plan.guessedDays ? <Muted>Você disse quantos dias treina, mas não quais. Distribuí com descanso entre eles.</Muted> : null}
                {plan.notes.map((note) => <Muted key={note}>{note}</Muted>)}
              </Card>
              {plan.days.map(({ day, name, session }) => (session ? (
                <Card key={day} title={`${name}: ${session.name}`}>
                  {session.muscles.map((muscle) => <Row key={muscle.id} label={labelOf(MUSCLES, muscle.id) ?? ''} detail={muscle.exercise ? `Você costuma fazer: ${muscle.exercise}` : undefined} value={`${muscle.sets} séries`} />)}
                </Card>
              ) : <Card key={day}><Row label={name} value="Descanso" /></Card>))}
              <Card>
                <Muted>Sugestão montada por regras, com base em estudos sobre volume e frequência. Com dor, lesão ou doença, fale antes com um profissional.</Muted>
                <Button variant="quiet" label="Ver os estudos" onPress={() => router.push({ pathname: '/nutri', params: { aba: 'studies' } })} />
                <Button variant="quiet" label="Minhas rotinas do Hevy" onPress={() => router.push('/rotinas')} />
                <Button variant="quiet" label="Voltar" onPress={close} />
              </Card>
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

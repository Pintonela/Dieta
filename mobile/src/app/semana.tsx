import { router } from 'expo-router';

import { Button, Card, More, Muted, Row, Screen, StateCard, WithSnapshot } from '@/components/ui';
import { useOpenWorkout } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { useCatalog } from '@/data/use-catalog';
import { goalLabels, goalsOf } from '@/domain/goals';
import { latestAssessment } from '@/domain/latest-assessment';
import { dayIdOf, formatDate } from '@/domain/orbe-state';
import { exercisesOf } from '@/domain/training';
import { labelOf, mergeExercises, MUSCLES } from '@/domain/training-catalog';
import { planWeek, type WeekPlan } from '@/domain/training-week';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

type Session = NonNullable<WeekPlan['days'][number]['session']>;
const Muscles = ({ session }: { session: Session }) => session.muscles.map((muscle) => (
  <Row key={muscle.id} label={labelOf(MUSCLES, muscle.id) ?? ''} detail={muscle.exercise ? `Você costuma fazer: ${muscle.exercise}` : undefined} value={`${muscle.sets} séries`} />
));

export default function WeekScreen() {
  const { training } = useOrbe();
  const { catalog } = useCatalog();
  const { live } = useOpenWorkout();
  return (
    <Screen title="Minha semana" subtitle="Sugerida pela sua avaliação" onBack={close}>
      <WithSnapshot>
        {(data) => {
          const assessment = latestAssessment(data);
          if (!assessment) return <StateCard text="Faça uma avaliação para o app sugerir a sua semana." action="Fazer avaliação" onPress={() => router.push('/avaliar')} />;
          const result = planWeek(assessment, catalog ? mergeExercises(catalog.exercises, exercisesOf(training?.workouts ?? [])) : []);
          if ('missing' in result) return <Card title={`Avaliação de ${formatDate(assessment.date)}`}><Muted>{result.missing}</Muted><Button label="Nova avaliação" onPress={() => router.push('/avaliar')} /></Card>;
          const { plan } = result;
          const goals = goalsOf(assessment.focus);
          // A semana começa em hoje; o primeiro dia com treino é o próximo.
          const today = plan.days.findIndex(({ day }) => day === dayIdOf(new Date()));
          const days = [...plan.days.slice(today), ...plan.days.slice(0, today)].map((entry, index) => ({ ...entry, when: index === 0 ? 'Hoje' : index === 1 ? 'Amanhã' : entry.name }));
          const next = days.find(({ session }) => session);
          return (
            <>
              {next?.session ? (
                <Card title={next === days[0] ? `Hoje: ${next.session.name}` : `Próximo treino: ${next.session.name}`}>
                  {next === days[0] ? null : <Muted>{next.when}. Hoje é descanso.</Muted>}
                  <Muscles session={next.session} />
                  <Button icon={{ ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' }} label={live ? 'Continuar treino' : 'Escolher rotina e começar'} onPress={() => router.push(live ? '/treino' : '/rotinas')} />
                </Card>
              ) : null}
              <Muted>Com dor, lesão ou doença, fale antes com um profissional.</Muted>
              <Card title="Próximos dias">
                {days.filter((entry) => entry !== next).map(({ day, when, session }) => (session
                  ? <More key={day} label={`${when}: ${session.name}`}><Muscles session={session} /></More>
                  : <Row key={day} label={when} value="Descanso" />))}
              </Card>
              <Card title="Como esta semana foi montada" help="Sugestão montada por regras, com base em estudos sobre volume e frequência. É um ponto de partida: se a carga parar de subir por algumas semanas e você estiver descansando bem, acrescente séries aos poucos. Costas altas, braços, glúteos, panturrilhas e abdômen recebem menos séries, porque já trabalham junto nos exercícios grandes.">
                <Row label="Avaliação usada" detail={goals.length ? `Objetivos: ${goalLabels(goals)}` : undefined} value={formatDate(assessment.date)} />
                <Row label="Séries por músculo grande na semana" detail={plan.level ? `Nível ${plan.level}` : 'Nível não informado'} value={`${plan.weeklySets}`} />
                {plan.guessedDays ? <Muted>Você disse quantos dias treina, mas não quais. Distribuí com descanso entre eles.</Muted> : null}
                {plan.notes.map((note) => <Muted key={note}>{note}</Muted>)}
                <Button variant="quiet" label="Ver os estudos" onPress={() => router.push({ pathname: '/nutri', params: { aba: 'studies' } })} />
                {live ? <Button variant="quiet" label="Minhas rotinas" onPress={() => router.push('/rotinas')} /> : null}
              </Card>
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

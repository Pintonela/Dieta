import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { Choice, MultiChoice } from '@/components/form';
import { SourceList } from '@/components/nutri-brain';
import { Alert, Button, Card, More, Muted, Row, Screen, StateCard } from '@/components/ui';
import { useOpenWorkout } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { useTiredness } from '@/data/use-health';
import { useMuscles } from '@/data/use-muscles';
import { activeWeek, decide, endLight, FLOOR, LIGHT_STUDIES, lightTarget, REASONS, SINCE, startLight, stayQuiet, usualSets, type Reason, type Since } from '@/domain/light-week';
import { baseSource } from '@/domain/nutri-brain';
import { formatDate } from '@/domain/orbe-state';
import { MUSCLES } from '@/domain/training-catalog';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

/** Primeiro o motivo, depois a sugestão. Nada muda sem a pessoa tocar. */
export default function LightWeekScreen() {
  const { training, trainingStatus, refreshTraining } = useOrbe();
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));
  const reading = !training && trainingStatus === 'loading';
  const { light, changeLight } = useOpenWorkout();
  const muscleOf = useMuscles();
  const tired = useTiredness();
  const [reasons, setReasons] = useState<Reason[]>([]);
  const [since, setSince] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [answered, setAnswered] = useState(false);
  if (!light || reading) return <Screen title="Semana leve" onBack={close}><StateCard busy text="Abrindo…" /></Screen>;
  const workouts = training?.workouts ?? [];
  const week = activeWeek(light);
  const watch = tired ? <Card title="O que o relógio mostra"><Muted>{`Energia baixa em ${tired.low} dos ${tired.measured} dias medidos nesta semana${tired.weeks === 2 ? ', e na semana anterior também' : ''}. É só um sinal: vale mais o que você sente.`}</Muted></Card> : null;
  const studies = <More label="De onde vem isso"><SourceList sources={LIGHT_STUDIES.map(baseSource)} label="Estudo" /></More>;
  if (week) {
    return (
      <Screen title="Semana leve" subtitle={`Até ${formatDate(week.until)}`} onBack={close}>
        <Card title="Como fica">
          <Muted>Ao começar um treino, o Norbi já tira as séries a mais. Use a mesma carga de sempre e pare quando ainda sobrarem 3 ou 4 repetições.</Muted>
          <Muted>Depois dessa data, o treino volta sozinho ao normal.</Muted>
          <Button variant="quiet" label="Voltar ao treino normal" onPress={() => { changeLight(endLight(light)); close(); }} />
        </Card>
        {studies}
      </Screen>
    );
  }
  const start = () => {
    changeLight(startLight(workouts, muscleOf));
    setAnswered(false);
  };
  if (answered) {
    const { kind, title, text, tips } = decide(reasons, since as Since);
    const usual = [...usualSets(workouts, muscleOf)].map(([muscle, count]) => ({ muscle, before: Math.round(count), after: Math.round(lightTarget(count)) })).filter(({ before, after }) => after < before);
    const canLighten = kind === 'leve' || (kind === 'manter' && since === 'semanas');
    return (
      <Screen title="Semana leve" onBack={() => setAnswered(false)}>
        <Card title={title}>
          <Muted>{text}</Muted>
          {tips.map((tip) => <Muted key={tip}>{tip}</Muted>)}
          {reasons.includes('comida') ? <Button variant="quiet" label="Ver minha dieta" onPress={() => router.push('/planejar')} /> : null}
        </Card>
        {watch}
        {canLighten ? (
          <Card title="Como ficaria a semana">
            {usual.map(({ muscle, before, after }) => <Row key={muscle} label={MUSCLES[muscle] ?? muscle} value={`${before} → ${after} séries`} />)}
            <Muted>{usual.length ? `Cerca de metade das séries, sem ficar abaixo de ${FLOOR} por músculo.` : 'Cada treino fica com cerca de metade das séries.'} A carga não muda.</Muted>
            <Button variant={kind === 'leve' ? 'primary' : 'quiet'} label="Começar semana leve" onPress={start} />
          </Card>
        ) : null}
        <Button variant={kind === 'leve' ? 'quiet' : 'primary'} label="Manter meu treino" onPress={() => { changeLight(stayQuiet(light)); close(); }} />
        {studies}
      </Screen>
    );
  }
  return (
    <Screen tries={tries} title="O que houve?" subtitle="O motivo muda o que vale a pena fazer" onBack={close}>
      {watch}
      <Card>
        <MultiChoice required label="Pode marcar mais de um" options={REASONS} values={reasons} onChange={(values) => { setReasons(values as Reason[]); setError(null); }} />
        <Choice required paired label="Desde quando?" options={SINCE} value={since} onChange={(value) => { setSince(value); setError(null); }} />
        <Muted>Suas respostas não são guardadas nem enviadas.</Muted>
        <Alert>{error}</Alert>
        <Button label="Ver a sugestão" onPress={() => {
          if (reasons.length && since) return setAnswered(true);
          setTries(tries + 1);
          setError('Marque o motivo e desde quando.');
        }} />
      </Card>
    </Screen>
  );
}

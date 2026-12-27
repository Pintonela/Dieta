import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Text } from 'react-native';

import { CareStep, useCareStep } from '@/components/body-care';
import { CardioFields } from '@/components/cardio-fields';
import { Choice } from '@/components/form';
import { Page, useBrain } from '@/components/nutri-brain';
import { Alert, Button, Card, MenuTile, LinkButton, Muted, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { ProgramView, WeekBuilder } from '@/components/week-builder';
import { Option, PlanView, Progress, useTools } from '@/components/workout-plan-view';
import { useOrbe } from '@/data/orbe-provider';
import { useCatalog } from '@/data/use-catalog';
import { useSaved } from '@/data/use-saved';
import { DEFAULT_CARDIO, type Cardio } from '@/domain/cardio';
import { careOn } from '@/domain/body-care';
import { goalsOf } from '@/domain/goals';
import { latestAssessment } from '@/domain/latest-assessment';
import type { OrbeSnapshot } from '@/domain/orbe-state';
import {
  ACTIVITIES, allowedKinds, buildPlanPrompt, checkAnswers, FOCUSES, groupPlans, keepPlan, keepWeek, KINDS, LEVELS, PLACES, planByRules, planSources, purposeFromDiet, PURPOSES, questionOf, readPlan, RESTS, topicsOfPlan, withAge, withCare,
  type Answers, type Focus, type Kind, type Place, type Purpose, type WorkoutPlan,
} from '@/domain/workout-plan';
import { MINUTES, parseRequest, type WorkoutRequest } from '@/domain/workout-request';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const STEPS = ['O que você quer?', 'O que entra no treino?', 'Seu tempo e lugar', 'Algo incomoda no seu corpo?', 'Tudo certo?'];
const TIMES = MINUTES.map((value) => ({ value: String(value), label: `${value} min` }));
const labelIn = (list: { value: string; label: string }[], value: string) => list.find((entry) => entry.value === value)?.label ?? '';

export default function NewWorkoutScreen() {
  const { ver, semana, pedido } = useLocalSearchParams<{ ver?: string; semana?: string; pedido?: string }>();
  // Da conversa vem um pedido de treino para hoje, com o que a pessoa já disse.
  const [way, setWay] = useState<'sabe' | 'ajuda' | 'hoje' | null>(pedido ? 'hoje' : null);
  const { loading, snapshot } = useOrbe();
  const { plans, changePlans } = useSaved();
  if (loading || !snapshot) return <Screen title="Novo treino" onBack={close}><WithSnapshot>{() => null}</WithSnapshot></Screen>;
  if (ver) {
    const saved = plans?.find(({ id }) => id === ver);
    if (!saved) return <Screen title="Treino" onBack={close}><StateCard busy={!plans} text={plans ? 'Este treino não está mais guardado.' : 'Abrindo o treino…'} /></Screen>;
    return <PlanView key={saved.id} initial={saved} saved notice={null} onBack={close} onKeep={(plan) => changePlans((list) => keepPlan(list, plan))} onDelete={() => changePlans((list) => list.filter(({ id }) => id !== saved.id)).then(close)} />;
  }
  if (semana) {
    const days = groupPlans(plans ?? []).weeks.find(([first]) => first.week?.id === semana);
    if (!days) return <Screen title="Semana" onBack={close}><StateCard busy={!plans} text={plans ? 'Esta semana não está mais guardada.' : 'Abrindo a semana…'} /></Screen>;
    return <ProgramView plans={days} saved notice={null} onBack={close} onDelete={() => changePlans((list) => list.filter(({ week }) => week?.id !== semana)).then(close)} />;
  }
  if (way === 'hoje') return <Builder snapshot={snapshot} asked={parseRequest(pedido)} onLeave={pedido ? close : () => setWay(null)} onKeep={(plan) => changePlans((list) => keepPlan(list, plan))} />;
  if (way) return <WeekBuilder snapshot={snapshot} knows={way === 'sabe'} onLeave={() => setWay(null)} onKeep={(days) => changePlans((list) => keepWeek(list, days))} />;
  return (
    <Screen scene="agacho" title="Você já montou treino antes?" subtitle="Escolha como quer criar o seu" onBack={close}>
      <MenuTile highlight icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} label="Não, monte para mim" detail="Diga seu objetivo e seu tempo. O Norbi faz a semana" onPress={() => setWay('ajuda')} />
      <MenuTile icon={{ ios: 'slider.horizontal.3', android: 'tune', web: 'tune' }} label="Sim, quero escolher" detail="Você define a divisão e cada dia. O Norbi põe os exercícios" onPress={() => setWay('sabe')} />
      <MenuTile icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} label="Só um treino para hoje" detail="Musculação, cardio, mobilidade, alongamento" onPress={() => setWay('hoje')} />
    </Screen>
  );
}

/** Primeiro passo que ainda tem algo a perguntar. Quando ligado, o cuidado com o corpo nunca é pulado. */
function firstStep(asked: WorkoutRequest, purpose: Purpose | '', level: string, caring: boolean) {
  if (!purpose || !(asked.purpose || asked.focus)) return 0;
  const kinds = PURPOSES.find(({ value }) => value === purpose)!.kinds;
  if (!asked.focus && kinds.some((kind) => kind !== 'endurance')) return 1;
  return level && asked.place && asked.minutes && !kinds.includes('endurance') ? (caring ? 3 : 4) : 2;
}

function Builder({ snapshot, asked, onKeep, onLeave }: { snapshot: OrbeSnapshot; asked: WorkoutRequest; onLeave: () => void; onKeep: (plan: WorkoutPlan) => Promise<void> }) {
  const styles = useStyles();
  const assessment = latestAssessment(snapshot);
  const { training } = useOrbe();
  const { catalog } = useCatalog();
  const tools = useTools(catalog, training);
  const brain = useBrain();
  const suggested = purposeFromDiet(goalsOf(assessment?.focus)[0]);
  const [at, setAt] = useState(() => firstStep(asked, asked.purpose ?? suggested, assessment?.focus?.trainingLevel ?? '', careOn(snapshot)));
  const [purpose, setPurpose] = useState<Purpose | ''>(asked.purpose ?? suggested);
  const [kinds, setKinds] = useState<Kind[]>(() => PURPOSES.find(({ value }) => value === (asked.purpose ?? suggested))?.kinds ?? []);
  const [focus, setFocus] = useState<Focus | ''>(asked.focus ?? '');
  const [place, setPlace] = useState<Place | ''>(asked.place ?? '');
  const [activity, setActivity] = useState('');
  const [cardio, setCardio] = useState<Cardio>(DEFAULT_CARDIO);
  const [level, setLevel] = useState(assessment?.focus?.trainingLevel ?? '');
  const [minutes, setMinutes] = useState(asked.minutes ? String(asked.minutes) : '');
  const [rest, setRest] = useState('');
  const caring = careOn(snapshot);
  const care = useCareStep(caring);
  // Voltar durante a espera desiste do pedido: a resposta que chegar depois é ignorada.
  const turn = useRef(0);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  /** A proposta pronta não se perde ao voltar. */
  const [showing, setShowing] = useState(true);
  const [made, setMade] = useState<{ plan: WorkoutPlan; notice: string | null } | null>(null);

  const cloud = snapshot.source === 'cloud';
  const age = assessment?.body?.age ?? null;
  const needsFocus = kinds.some((kind) => kind !== 'endurance');
  const run = kinds.includes('endurance');
  const onlyCardio = run && kinds.length === 1;
  const activities = ACTIVITIES.filter(({ places }) => !place || places.includes(place));
  /** Lança a explicação do que falta. Cada passo confere só o que ele pergunta. */
  const answersUntil = (last: number): Answers => {
    if (!purpose) throw new Error('Escolha o que você quer com este treino.');
    if (last >= 1 && !kinds.length) throw new Error('Escolha pelo menos uma parte.');
    if (last >= 1 && needsFocus && !focus) throw new Error('Escolha qual parte do corpo treinar.');
    if (last >= 2 && !level) throw new Error('Diga como está o seu treino hoje.');
    if (last >= 2 && !place) throw new Error('Escolha onde você vai treinar.');
    if (last >= 2 && !minutes && !onlyCardio) throw new Error('Escolha quanto tempo você tem.');
    const ordered = KINDS.map(({ value }) => value).filter((kind) => kinds.includes(kind));
    if (last >= 3) care.check();
    if (last >= 3 && !allowedKinds(ordered, care.care).length) throw new Error('Saltos não combinam com o que você marcou. Volte e escolha outra parte.');
    const raw = withAge<Answers>({ purpose, kinds: last >= 3 ? allowedKinds(ordered, care.care) : ordered, focus: focus || 'corpo', place: place || 'nada', level, minutes: onlyCardio ? cardio.minutes : Number(minutes), activity: run ? activity : '', ...(run ? { cardio } : {}), female: assessment?.body?.sex === 'female', rest: rest ? Number(rest) : null }, age);
    if (last >= 2) checkAnswers(raw);
    return last >= 3 ? withCare({ ...raw, care: care.care }) : raw;
  };
  const advance = (to: number) => {
    if (to > at) answersUntil(at);
    if (to > at && at === 3) care.remember();
    setError(null);
    setAt(to);
  };
  const move = (to: number) => {
    try {
      advance(to);
      setTries(0);
    } catch (cause) {
      setTries(tries + 1);
      setError(messageOf(cause));
    }
  };
  const byRules = () => {
    try {
      setShowing(true);
      setMade({ plan: planByRules(answersUntil(3), tools, undefined, age), notice: null });
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };
  const byModel = async () => {
    if (step) return;
    const mine = ++turn.current;
    setError(null);
    try {
      const answers = answersUntil(3);
      const work = async () => {
        setStep('Lendo estudos, seu caderno e seus PDFs…');
        const sources = planSources(answers, await brain.gather(topicsOfPlan(answers), questionOf(answers)));
        if (mine !== turn.current) return;
        setStep('O Norbi está montando o treino. Pode levar um minuto…');
        const read = await brain.complete(buildPlanPrompt(answers, tools, sources)).then((text) => readPlan(text, answers, tools, sources, age), (cause: unknown) => ({ error: messageOf(cause) }));
        if (mine !== turn.current) return;
        setShowing(true);
        setMade('plan' in read ? { plan: read.plan, notice: null } : { plan: planByRules(answers, tools, sources, age), notice: `${read.error} Este treino foi montado pelas regras do app.` });
      };
      await work();
    } catch (cause) {
      if (mine === turn.current) setError(messageOf(cause));
    }
    if (mine === turn.current) setStep(null);
  };

  if (made && showing) return <PlanView initial={made.plan} notice={made.notice} onKeep={onKeep} onBack={() => setShowing(false)} />;
  const previous = () => { setError(null); setTries(0); setAt(at === 4 && !caring ? 2 : at - 1); };
  const giveUp = () => { turn.current += 1; setStep(null); };
  return (
    <Page key={at} tries={tries} title={STEPS[at]} onBack={step ? giveUp : at ? previous : onLeave}
      footer={
        <>
          <Alert>{error}</Alert>
          {at < 4 ? <Button label="Continuar" onPress={() => move(at === 2 && !caring ? 4 : at + 1)} /> : (
            <>
              {cloud ? <Button label="Montar com a IA e os estudos" busy={Boolean(step)} onPress={byModel} /> : null}
              {step ? null : <Button variant={cloud ? 'quiet' : 'primary'} label="Montar só com regras" onPress={byRules} />}
              {made && !step ? <LinkButton label="Voltar ao treino que já montei" onPress={() => setShowing(true)} /> : null}
            </>
          )}
        </>
      }>
      <Progress at={at === 4 && !caring ? 3 : at} count={STEPS.length - (caring ? 0 : 1)} />
      {at === 0 ? (
        <>
          {suggested && purpose === suggested ? <Muted>Já marquei o objetivo da sua avaliação. Pode mudar.</Muted> : null}
          {PURPOSES.map(({ value, label, detail, kinds: usual }) => <Option key={value} radio label={label} detail={detail} on={purpose === value} onPress={() => { setPurpose(value); setKinds(usual); }} />)}
        </>
      ) : at === 1 ? (
        <>
          <Muted>Já marquei o que combina com {labelIn(PURPOSES, purpose).toLowerCase()}. Toque para pôr ou tirar.</Muted>
          {KINDS.map(({ value, label, what }) => <Option key={value} label={label} detail={what} on={kinds.includes(value)} onPress={() => setKinds(kinds.includes(value) ? kinds.filter((kind) => kind !== value) : [...kinds, value])} />)}
          {needsFocus ? <Card><Choice required label="Qual parte do corpo?" options={FOCUSES} value={focus} onChange={(value) => setFocus(value as Focus)} /></Card> : null}
        </>
      ) : at === 2 ? (
        <Card>
          <Choice required label="Como está o seu treino hoje?" options={LEVELS} value={level} onChange={setLevel} />
          <Choice required label="Onde você vai treinar?" options={PLACES} value={place} onChange={(value) => { setPlace(value as Place); setActivity(''); }} />
          {onlyCardio ? null : <Choice required label={run ? 'Quanto tempo você tem, sem contar o cardio?' : 'Quanto tempo você tem?'} options={TIMES} value={minutes} onChange={setMinutes} />}
          {kinds.includes('musculacao') ? <Choice required label="Descanso entre as séries" options={RESTS} value={rest} onChange={setRest} /> : null}
          {kinds.includes('endurance') && place ? <Choice required label="Qual cardio?" options={activities} value={activity} onChange={setActivity} /> : null}
          {run ? <CardioFields value={cardio} age={age} onChange={setCardio} /> : null}
        </Card>
      ) : at === 3 ? <CareStep step={care} cloud={cloud} /> : step ? <StateCard busy text={step} /> : (
        <>
        <Card title="Antes de treinar"><Text style={styles.body}>Tem dor no peito, tontura, doença do coração ou pressão alta? Fale com um médico antes de treinar.</Text></Card>
        <Card title={labelIn(PURPOSES, purpose)} help="Com a IA, o Norbi lê estudos do PubMed, o seu caderno e os seus PDFs e escolhe os exercícios. O app confere tudo antes de mostrar. Só com regras, a conta é feita na hora, no aparelho.">
          <Text style={styles.body}>{kinds.length ? KINDS.filter(({ value }) => kinds.includes(value)).map(({ label }) => label).join(', ') : ''}</Text>
          <Text style={styles.body}>{[needsFocus ? labelIn(FOCUSES, focus) : null, labelIn(ACTIVITIES, activity)].filter(Boolean).join(' · ')}</Text>
          <Text style={styles.body}>{[labelIn(PLACES, place), onlyCardio ? null : `${minutes} minutos`, run ? `cardio na zona ${cardio.zone}, ${cardio.minutes} minutos` : null].filter(Boolean).join(' · ')}</Text>
          {cloud ? <Muted>Com a IA, estas respostas vão para a IA da Cloudflare, onde seus dados já ficam.</Muted> : null}
        </Card>
        </>
      )}
    </Page>
  );
}

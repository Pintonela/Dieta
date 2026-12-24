import { useRef, useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';

import { CareStep, CareWarning, useCareStep } from '@/components/body-care';
import { Choice, MultiChoice } from '@/components/form';
import { cares } from '@/domain/body-care';
import { Page, SourceList, useBrain } from '@/components/nutri-brain';
import { Alert, Button, Card, ConfirmButton, MenuTile, More, Muted, Row, StateCard, useStyles } from '@/components/ui';
import { Option, PlanView, Progress, useTools } from '@/components/workout-plan-view';
import { useOrbe } from '@/data/orbe-provider';
import { useCatalog } from '@/data/use-catalog';
import { goalsOf } from '@/domain/goals';
import { latestAssessment } from '@/domain/nutri-draft';
import type { OrbeSnapshot } from '@/domain/orbe-state';
import {
  buildWeekPrompt, checkWeek, DAY_COUNTS, planProgram, prefill, readWeek, ROTATIONS, suggestRotation, VOLUMES, WEEK_PURPOSES, weekAsAnswers, weeklySets, weeklyTarget, weekNotes,
  type Rotation, type Volume, type WeekAnswers,
} from '@/domain/training-program';
import { ACTIVITIES, allowedKinds, FOCUSES, focusName, KINDS, LEVELS, minutesOf, PLACES, planSources, purposeFromDiet, PURPOSES, questionOf, RESTS, topicsOfPlan, withCare, type Focus, type Kind, type Place, type Purpose, type WorkoutPlan } from '@/domain/workout-plan';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const GOALS = PURPOSES.filter(({ value }) => WEEK_PURPOSES.includes(value));
const MINUTES = ['30', '45', '60', '75', '90'].map((value) => ({ value, label: `${value} min` }));
const COUNTS = DAY_COUNTS.map((count) => ({ value: String(count), label: `${count} ${count === 1 ? 'dia' : 'dias'}` }));
const EXTRAS = KINDS.filter(({ value }) => value !== 'musculacao').map(({ value, label }) => ({ value: value as string, label }));

/** Dois caminhos: quem sabe escolhe a divisão e cada dia; para quem não sabe, o app decide isso. */
export function WeekBuilder({ snapshot, knows, onKeep, onLeave }: { snapshot: OrbeSnapshot; knows: boolean; onKeep: (days: WorkoutPlan[]) => Promise<void>; onLeave: () => void }) {
  const assessment = latestAssessment(snapshot);
  const { training } = useOrbe();
  const { catalog } = useCatalog();
  const tools = useTools(catalog, training);
  const brain = useBrain();
  const steps = knows ? ['O que você quer?', 'Qual divisão?', 'O que treinar em cada dia?', 'Tempo e séries', 'Algo incomoda no seu corpo?', 'Tudo certo?'] : ['O que você quer?', 'Sua rotina', 'Algo incomoda no seu corpo?', 'Tudo certo?'];
  const suggested = purposeFromDiet(goalsOf(assessment?.focus)[0]);
  const [at, setAt] = useState(0);
  const [purpose, setPurpose] = useState<Purpose | ''>(suggested);
  const [rotation, setRotation] = useState<Rotation | ''>('');
  const [count, setCount] = useState('');
  const [chosen, setChosen] = useState<Focus[]>([]);
  const [level, setLevel] = useState(assessment?.focus?.trainingLevel ?? '');
  const [place, setPlace] = useState<Place | ''>('');
  const [minutes, setMinutes] = useState('');
  const [rest, setRest] = useState('');
  const [volume, setVolume] = useState<Volume>('certo');
  const [extras, setExtras] = useState<string[]>([]);
  const [activity, setActivity] = useState('');
  const care = useCareStep();
  // Voltar durante a espera desiste do pedido: a resposta que chegar depois é ignorada.
  const turn = useRef(0);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ plans: WorkoutPlan[]; notice: string | null } | null>(null);

  const cloud = snapshot.source === 'cloud';
  const age = assessment?.body?.age ?? null;
  const last = steps.length - 1;
  const careStep = last - 1;
  const timeStep = last - 2;
  const days = knows ? chosen : count && level ? prefill(suggestRotation(Number(count), level), Number(count)) : [];
  const fill = (nextRotation: Rotation | '', nextCount: string) => {
    setRotation(nextRotation);
    setCount(nextCount);
    setChosen(nextRotation && nextCount ? prefill(nextRotation, Number(nextCount)) : []);
  };
  /** Confere só o que já foi perguntado e devolve as respostas quando todas existem. */
  const check = (until: number): WeekAnswers => {
    if (!purpose) throw new Error('Escolha o que você quer com os treinos.');
    if (knows && until >= 1 && !rotation) throw new Error('Escolha uma divisão. Depois você muda cada dia, se quiser.');
    if (until >= 1 && !count) throw new Error('Escolha quantos dias você vai treinar.');
    if (until >= timeStep && !level) throw new Error('Diga como está o seu treino hoje.');
    if (until >= timeStep && !place) throw new Error('Escolha onde você vai treinar.');
    if (until >= timeStep && !minutes) throw new Error('Escolha quanto tempo você tem por treino.');
    const answers: WeekAnswers = { purpose, days, level, place: place || 'nada', minutes: Number(minutes), rest: rest ? Number(rest) : null, volume, extras: extras as Kind[], activity: extras.includes('endurance') ? activity : '' };
    if (until === timeStep) checkWeek(answers);
    if (until < careStep) return answers;
    care.check();
    const careful = withCare({ ...answers, extras: allowedKinds(answers.extras, care.care), care: care.care });
    checkWeek(careful);
    return careful;
  };
  const advance = () => {
    check(at);
    if (at === careStep) care.remember();
    setError(null);
    setAt(at + 1);
  };
  const next = () => {
    try {
      advance();
    } catch (cause) {
      setError(messageOf(cause));
    }
  };
  const byRules = () => {
    try {
      setMade({ plans: planProgram(check(last), tools, undefined, age), notice: null });
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };
  const byModel = async () => {
    if (step) return;
    const mine = ++turn.current;
    setError(null);
    const work = async () => {
      const week = check(last);
      const answers = weekAsAnswers(week);
      setStep('Lendo estudos, seu caderno e seus PDFs…');
      const sources = planSources(answers, await brain.gather(topicsOfPlan(answers), questionOf(answers)));
      if (mine !== turn.current) return;
      const plans = planProgram(week, tools, sources, age);
      setStep('O Norbi está escolhendo os exercícios. Pode levar um minuto…');
      const read = await brain.complete(buildWeekPrompt(plans, tools, sources)).then((text) => readWeek(text, plans, tools, sources), (cause: unknown) => ({ error: messageOf(cause) }));
      if (mine !== turn.current) return;
      setMade('plans' in read ? { plans: read.plans, notice: null } : { plans, notice: `${read.error} Os exercícios foram escolhidos pelas regras do app.` });
    };
    await work().catch((cause: unknown) => { if (mine === turn.current) setError(messageOf(cause)); });
    if (mine === turn.current) setStep(null);
  };

  if (made) return <ProgramView plans={made.plans} notice={made.notice} onChange={(plans) => setMade({ ...made, plans })} onKeep={onKeep} onBack={() => setMade(null)} />;
  const back = () => {
    setError(null);
    if (step) {
      turn.current += 1;
      return setStep(null);
    }
    if (at) setAt(at - 1);
    else onLeave();
  };
  const dayCount = <Choice required label="Quantos dias por semana?" options={COUNTS} value={count} onChange={(value) => fill(rotation, value)} />;
  const target = purpose && level ? weeklyTarget({ purpose, level, volume }) : null;
  return (
    <Page key={at} title={steps[at]} onBack={back}
      footer={
        <>
          <Alert>{error}</Alert>
          {at < last ? <Button label="Continuar" onPress={next} /> : (
            <>
              {cloud ? <Button label="Montar com a IA e os estudos" busy={Boolean(step)} onPress={byModel} /> : null}
              {step ? null : <Button variant={cloud ? 'quiet' : 'primary'} label="Montar só com regras" onPress={byRules} />}
            </>
          )}
        </>
      }>
      <Progress at={at} count={steps.length} />
      {at === 0 ? (
        <>
          {suggested && purpose === suggested ? <Muted>Já marquei o objetivo da sua avaliação. Pode mudar.</Muted> : null}
          {GOALS.map(({ value, label, detail }) => <Option key={value} radio label={label} detail={detail} on={purpose === value} onPress={() => setPurpose(value)} />)}
        </>
      ) : knows && at === 1 ? (
        <>
          {ROTATIONS.map(({ value, label, detail, usual }) => <Option key={value} radio label={label} detail={detail} on={rotation === value} onPress={() => fill(value, count || String(usual))} />)}
          <Card>{dayCount}</Card>
        </>
      ) : knows && at === 2 ? (
        <>
          <Muted>Já preenchi pela divisão. Toque em um dia para mudar.</Muted>
          {chosen.map((focus, index) => (
            <Card key={index}>
              <More label={`Treino ${index + 1}: ${focusName(focus)}`}>
                <Choice required label="O que treinar neste dia?" options={FOCUSES} value={focus} onChange={(value) => setChosen(chosen.map((entry, position) => (position === index ? value as Focus : entry)))} />
              </More>
            </Card>
          ))}
        </>
      ) : at === timeStep ? (
        <>
          <Card>
            {knows ? null : dayCount}
            <Choice required label="Como está o seu treino hoje?" options={LEVELS} value={level} onChange={setLevel} />
            <Choice required label="Quanto tempo você tem por treino?" options={MINUTES} value={minutes} onChange={setMinutes} />
            <Choice required label="Onde você vai treinar?" options={PLACES} value={place} onChange={(value) => { setPlace(value as Place); setActivity(''); }} />
          </Card>
          <Card>
            <Choice required label="Descanso entre as séries" options={RESTS} value={rest} onChange={setRest} />
            {knows ? <Choice required label="Séries por músculo na semana" options={VOLUMES} value={volume} onChange={(value) => setVolume(value as Volume)} /> : null}
            <MultiChoice label="Quer incluir algo mais?" options={EXTRAS} values={extras} onChange={setExtras} />
            {extras.includes('endurance') && place ? <Choice required label="Qual cardio? São 15 minutos no fim" options={ACTIVITIES.filter(({ places }) => places.includes(place))} value={activity} onChange={setActivity} /> : null}
          </Card>
        </>
      ) : at === careStep ? <CareStep step={care} cloud={cloud} /> : step ? <StateCard busy text={step} /> : (
        <Card title={PURPOSES.find(({ value }) => value === purpose)?.label} help="O app calcula as séries, o descanso e o tempo. A IA só escolhe os exercícios de cada dia, com base em estudos do PubMed, no seu caderno e nos seus PDFs. Só com regras, tudo é feito na hora, no aparelho.">
          {days.map((focus, index) => <Row key={index} label={`Treino ${index + 1}`} value={focusName(focus)} />)}
          <Row label="Tempo por treino" value={`${minutes} min`} />
          {target ? <Row label="Séries por músculo grande" detail="Meta da semana" value={String(target)} /> : null}
          <Muted>{cloud ? 'Com a IA, estas respostas vão para a IA da Cloudflare, onde seus dados já ficam. ' : ''}Com dor ou doença, fale antes com um profissional de saúde.</Muted>
        </Card>
      )}
    </Page>
  );
}

/** Semana pronta. Guardada, cada dia abre na própria tela; ainda não guardada, abre aqui mesmo e pode ser mudado. */
export function ProgramView({ plans, saved, notice, onChange, onKeep, onBack, onDelete }: {
  plans: WorkoutPlan[]; saved?: boolean; notice: string | null; onChange?: (plans: WorkoutPlan[]) => void; onKeep?: (plans: WorkoutPlan[]) => Promise<void>; onBack: () => void; onDelete?: () => void;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState<number | null>(null);
  const [kept, setKept] = useState(Boolean(saved));
  const [error, setError] = useState<string | null>(null);
  const [first] = plans;
  if (open !== null) {
    return <PlanView key={plans[open].id} initial={plans[open]} notice={null} onBack={() => setOpen(null)} onEdit={(plan) => { setKept(false); onChange?.(plans.map((entry, index) => (index === open ? plan : entry))); }} />;
  }
  const keep = () => onKeep?.(plans).then(() => { setKept(true); setError(null); }, () => setError('Não foi possível guardar neste aparelho.'));
  const notes = weekNotes(plans);
  return (
    <Page title={first.week?.title ?? 'Sua semana'} subtitle="Toque em um treino para ver e começar" onBack={onBack}
      footer={kept && !saved ? <Muted>Semana guardada neste aparelho, em Rotinas.</Muted> : kept ? null : <><Alert>{error}</Alert><Button label="Guardar a semana" onPress={keep} /></>}>
      {notice ? <Card><Muted>{notice}</Muted></Card> : null}
      {cares(first.answers.care) ? <CareWarning /> : null}
      {plans.map((plan, index) => (
        <MenuTile key={plan.id} icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} label={plan.title} detail={`${minutesOf(plan.exercises)} minutos · ${plan.exercises.length} exercícios`}
          onPress={() => (saved ? router.push({ pathname: '/novo-treino', params: { ver: plan.id } }) : setOpen(index))} />
      ))}
      {notes.length ? <Card title="Vale saber">{notes.map((note) => <Text key={note} style={styles.body}>{note}</Text>)}</Card> : null}
      <Card title="Séries na semana" help="Conta as séries feitas para cada músculo. Entre 10 e 12 por semana, parando com até 3 repetições sobrando, já rende bem para ganhar músculo. Braços, glúteos, panturrilhas e abdômen têm menos séries próprias, porque também trabalham nos exercícios grandes.">
        {weeklySets(plans).map(({ muscle, name, sets, days }) => <Row key={muscle} label={name} detail={`${days} ${days === 1 ? 'vez' : 'vezes'} na semana`} value={`${sets} séries`} />)}
      </Card>
      {first.rationale ? <Card title="Por que estes exercícios"><Text style={styles.body}>{first.rationale}</Text><Muted>Texto escrito por IA, que pode errar. Não substitui um profissional.</Muted></Card> : null}
      <More label="Estudos e referências"><Card><SourceList sources={first.sources} /><Muted>As práticas de treinador são resumos. Os autores não participam do app.</Muted></Card></More>
      {onDelete ? <ConfirmButton label="Apagar a semana" confirm="Apagar" explanation="Todos os treinos desta semana saem da sua lista. Os que você já fez continuam no histórico." onConfirm={onDelete} /> : null}
    </Page>
  );
}

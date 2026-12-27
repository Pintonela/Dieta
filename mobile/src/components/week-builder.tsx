import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';

import { CareStep, CareWarning, useCareStep } from '@/components/body-care';
import { CardioFields } from '@/components/cardio-fields';
import { Choice, MultiChoice, RankedChoice } from '@/components/form';
import { careOn, cares } from '@/domain/body-care';
import { Page, SourceList, useBrain } from '@/components/nutri-brain';
import { Alert, Button, Card, ConfirmButton, MenuTile, More, LinkButton, Muted, Row, StateCard, useStyles } from '@/components/ui';
import { Option, PlanView, Progress, useTools } from '@/components/workout-plan-view';
import { useOrbe } from '@/data/orbe-provider';
import { useCatalog } from '@/data/use-catalog';
import { DEFAULT_CARDIO, type Cardio } from '@/domain/cardio';
import { goalsOf } from '@/domain/goals';
import { latestAssessment } from '@/domain/latest-assessment';
import { DAYS, type OrbeSnapshot } from '@/domain/orbe-state';
import {
  AESTHETIC, backToBack, buildWeekPrompt, CARDIO_TIMES, checkWeek, DAY_COUNTS, HIGHLIGHTS, highlightMuscles, MAX_HIGHLIGHTS, planProgram, prefill, readWeek, ROTATIONS, splitCardio, spreadWeek, suggestDays, VOLUMES, WEEK_PURPOSES, weekAsAnswers, weeklySets, weeklyTarget, weekNotes, withSlots,
  type CardioTime, type Rotation, type Slot, type Volume, type WeekAnswers,
} from '@/domain/training-program';
import { ACTIVITIES, allowedKinds, FOCUSES, focusName, KINDS, LEVELS, minutesOf, PLACES, planSources, purposeFromDiet, PURPOSES, questionOf, RESTS, SENIOR_AGE, topicsOfPlan, withCare, type Kind, type Place, type Purpose, type WorkoutPlan } from '@/domain/workout-plan';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const GOALS = PURPOSES.filter(({ value }) => WEEK_PURPOSES.includes(value));
const MINUTES = ['30', '45', '60', '75', '90'].map((value) => ({ value, label: `${value} min` }));
const COUNTS = DAY_COUNTS.map((count) => ({ value: String(count), label: `${count} ${count === 1 ? 'dia' : 'dias'}` }));
const SPREADS = [{ value: 'sim', label: 'Sim, separe os dias' }, { value: 'nao', label: 'Não, pode ser seguido' }];
const slotName = (slot: Slot) => (slot === null ? 'Descanso' : slot === 'cardio' ? 'Cardio' : focusName(slot));
const EXTRAS = KINDS.filter(({ value }) => value !== 'musculacao').map(({ value, label }) => ({ value: value as string, label }));

/** Dois caminhos: quem sabe escolhe a divisão e cada dia; para quem não sabe, o app decide isso. */
export function WeekBuilder({ snapshot, knows, onKeep, onLeave }: { snapshot: OrbeSnapshot; knows: boolean; onKeep: (days: WorkoutPlan[]) => Promise<void>; onLeave: () => void }) {
  const assessment = latestAssessment(snapshot);
  const { training } = useOrbe();
  const { catalog } = useCatalog();
  const tools = useTools(catalog, training);
  const brain = useBrain();
  const female = assessment?.body?.sex === 'female';
  const styles = useStyles();
  const caring = careOn(snapshot);
  const ids: string[] = ['objetivo', 'corpo', ...(knows ? ['divisao'] : []), 'rotina', 'semana', ...(caring ? ['cuidado'] : []), 'fim'];
  const titles: Record<string, string> = { objetivo: 'O que você quer?', corpo: 'O que você quer mudar no seu corpo agora?', divisao: 'Qual divisão?', rotina: 'Tempo e lugar', semana: 'Sua semana', cuidado: 'Algo incomoda no seu corpo?', fim: 'Tudo certo?' };
  const steps = ids.map((id) => titles[id]);
  const suggested = purposeFromDiet(goalsOf(assessment?.focus)[0]);
  const [at, setAt] = useState(0);
  const [purpose, setPurpose] = useState<Purpose | ''>(suggested);
  const [rotation, setRotation] = useState<Rotation | ''>('');
  const [count, setCount] = useState('');
  const [cardioCount, setCardioCount] = useState('0');
  const [spread, setSpread] = useState('sim');
  const [week, setWeek] = useState<Slot[]>([]);
  const [openDay, setOpenDay] = useState<number | null>(null);
  const [cardios, setCardios] = useState<Record<number, Cardio>>({});
  const [cardio, setCardio] = useState<Cardio>(DEFAULT_CARDIO);
  const [highlight, setHighlight] = useState<string[]>([]);
  const [level, setLevel] = useState(assessment?.focus?.trainingLevel ?? '');
  const [place, setPlace] = useState<Place | ''>('');
  const [minutes, setMinutes] = useState('');
  const [rest, setRest] = useState('');
  const [volume, setVolume] = useState<Volume>('certo');
  const [extras, setExtras] = useState<string[]>([]);
  const [cardioTime, setCardioTime] = useState<CardioTime>('junto');
  const [activity, setActivity] = useState('');
  const care = useCareStep(caring);
  // Voltar durante a espera desiste do pedido: a resposta que chegar depois é ignorada.
  const turn = useRef(0);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  /** A proposta pronta não se perde ao voltar: dá para abrir de novo no último passo. */
  const [showing, setShowing] = useState(true);
  const filled = useRef('');
  const [made, setMade] = useState<{ plans: WorkoutPlan[]; notice: string | null } | null>(null);

  const cloud = snapshot.source === 'cloud';
  const age = assessment?.body?.age ?? null;
  const last = steps.length - 1;
  /** -1 com o cuidado desligado. */
  const careStep = ids.indexOf('cuidado');
  const weekStep = ids.indexOf('semana');
  const timeStep = ids.indexOf('rotina');
  const step1 = ids[at];
  const focusesFor = (total: number, by = rotation) => (knows && by ? prefill(by, total) : suggestDays(total, level, female));
  /** Refaz a semana quando muda a quantidade, o descanso ou a divisão. O que foi mudado à mão é trocado. */
  const fill = (next: { count?: string; cardio?: string; spread?: string }) => {
    const strength = Number(next.count ?? count);
    const runs = Math.min(Number(next.cardio ?? cardioCount), 7 - strength);
    setCount(next.count ?? count);
    setCardioCount(String(runs));
    setSpread(next.spread ?? spread);
    setOpenDay(null);
    filled.current = `${rotation}|${level}`;
    if (strength) setWeek(spreadWeek(focusesFor(strength), runs, (next.spread ?? spread) === 'sim'));
  };
  /** Quem deixa o app decidir escolhe só musculação, cardio ou descanso: a parte do corpo se ajusta à semana. */
  const setDay = (index: number, value: string) => {
    const next = week.map((slot, position) => (position === index ? (value === 'descanso' ? null : value === 'forca' ? 'corpo' : value as Slot) : slot));
    if (knows) return setWeek(next);
    const queue = focusesFor(next.filter((slot) => slot && slot !== 'cardio').length);
    setWeek(next.map((slot) => (slot && slot !== 'cardio' ? queue.shift()! : slot)));
  };
  const active = week.flatMap((slot, index) => (slot ? [{ slot, index }] : []));
  const runs = active.some(({ slot }) => slot === 'cardio');
  const strengthDays = active.filter(({ slot }) => slot !== 'cardio').length;
  /** Confere só o que já foi perguntado e devolve as respostas quando todas existem. */
  const check = (until: number): WeekAnswers => {
    if (!purpose) throw new Error('Escolha o que você quer com os treinos.');
    if (knows && until >= 2 && !rotation) throw new Error('Escolha uma divisão. Depois você muda cada dia, se quiser.');
    if (until >= timeStep && !level) throw new Error('Diga como está o seu treino hoje.');
    if (until >= timeStep && !minutes) throw new Error('Escolha quanto tempo você tem por treino.');
    if (until >= timeStep && !place) throw new Error('Escolha onde você vai treinar.');
    if (until >= timeStep && extras.includes('endurance') && !activity) throw new Error('Escolha qual cardio você vai fazer.');
    if (until >= weekStep && !active.length) throw new Error('Escolha quantos dias você vai treinar.');
    const answers: WeekAnswers = splitCardio({ purpose, days: active.map(({ slot }) => slot!), when: active.map(({ index }) => DAYS[index].id), cardios: active.map(({ slot, index }) => (slot === 'cardio' ? cardios[index] ?? DEFAULT_CARDIO : null)), cardio, female, highlight: highlightMuscles(highlight), level, place: place || 'nada', minutes: Number(minutes), rest: rest ? Number(rest) : null, volume, extras: extras as Kind[], activity: extras.includes('endurance') || runs ? activity : '' }, cardioTime);
    if (until === weekStep) checkWeek(answers);
    if (until < (caring ? careStep : last)) return answers;
    care.check();
    const careful = withCare({ ...answers, extras: allowedKinds(answers.extras, care.care), care: care.care });
    checkWeek(careful);
    return careful;
  };
  const advance = () => {
    check(at);
    if (at === careStep) care.remember();
    // A semana parte da divisão e do nível já escolhidos.
    // Voltar aqui sem mudar nada não refaz a semana arrumada à mão.
    if (at === timeStep && count && (!week.length || filled.current !== `${rotation}|${level}`)) fill({});
    setError(null);
    setTries(0);
    setAt(at + 1);
  };
  const next = () => {
    try {
      advance();
    } catch (cause) {
      setTries(tries + 1);
      setError(messageOf(cause));
    }
  };
  const byRules = () => {
    try {
      setShowing(true);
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
    setShowing(true);
    const work = async () => {
      const week = check(last);
      const answers = weekAsAnswers(week);
      setStep('Lendo estudos, seu caderno e seus PDFs…');
      const sources = planSources(answers, await brain.gather(topicsOfPlan(answers), questionOf(answers)));
      if (mine !== turn.current) return;
      const plans = planProgram(week, tools, sources, age);
      setStep('O Norbi está escolhendo os exercícios. Pode levar um minuto…');
      if (!withSlots(plans).length) return setMade({ plans, notice: null });
      const read = await brain.complete(buildWeekPrompt(plans, tools, sources)).then((text) => readWeek(text, plans, tools, sources), (cause: unknown) => ({ error: messageOf(cause) }));
      if (mine !== turn.current) return;
      setMade('plans' in read ? { plans: read.plans, notice: null } : { plans, notice: `${read.error} Os exercícios foram escolhidos pelas regras do app.` });
    };
    await work().catch((cause: unknown) => { if (mine === turn.current) setError(messageOf(cause)); });
    if (mine === turn.current) setStep(null);
  };

  if (made && showing) return <ProgramView plans={made.plans} notice={made.notice} onChange={(plans) => setMade({ ...made, plans })} onKeep={onKeep} onBack={() => setShowing(false)} />;
  const back = () => {
    setError(null);
    if (step) {
      turn.current += 1;
      return setStep(null);
    }
    setTries(0);
    if (at) setAt(at - 1);
    else onLeave();
  };
  const target = purpose && level ? weeklyTarget({ purpose, level, volume }) : null;
  return (
    <Page key={at} tries={tries} title={steps[at]} onBack={back}
      footer={
        <>
          <Alert>{error}</Alert>
          {at < last ? <Button label="Continuar" onPress={next} /> : (
            <>
              {cloud ? <Button label="Montar com a IA e os estudos" busy={Boolean(step)} onPress={byModel} /> : null}
              {step ? null : <Button variant={cloud ? 'quiet' : 'primary'} label="Montar só com regras" onPress={byRules} />}
              {made && !step ? <LinkButton label="Voltar à semana que já montei" onPress={() => setShowing(true)} /> : null}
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
      ) : step1 === 'corpo' ? (
        <>
          <Muted>Toque em ordem, até {MAX_HIGHLIGHTS}: o primeiro toque é o que mais importa. Ele abre o treino, quando você está descansado, e ganha mais séries na semana. Para o corpo todo por igual, toque em Continuar.</Muted>
          <Option label="Estética" detail="Ombros largos, costas em V e braços definidos, nesta ordem" on={highlight.join() === AESTHETIC.join()} onPress={() => setHighlight(highlight.join() === AESTHETIC.join() ? [] : AESTHETIC)} />
          <Card><RankedChoice label="Minha prioridade, em ordem:" options={HIGHLIGHTS.map(({ value, label }) => ({ value, label }))} values={highlight} max={MAX_HIGHLIGHTS} onChange={setHighlight} /></Card>
        </>
      ) : step1 === 'divisao' ? (
        <>
          {ROTATIONS.map(({ value, label, detail, usual }) => <Option key={value} radio label={label} detail={detail} on={rotation === value} onPress={() => { setRotation(value); if (!count) setCount(String(usual)); }} />)}
          {female && rotation && ['ppl', 'ppl_cima_baixo', 'abcde'].includes(rotation) ? <Card><Muted>Para dar mais estímulo a cada músculo na semana, Full body ou Upper / Lower costumam funcionar melhor.</Muted></Card> : null}
        </>
      ) : step1 === 'semana' ? (
        <>
          <Card>
            <Choice required label="Quantos dias de musculação?" options={COUNTS} value={count} onChange={(value) => fill({ count: value })} />
            {(age ?? 0) >= SENIOR_AGE ? <Muted>A partir dos 60 anos: de 2 a 5 dias, com cerca de 30 minutos cada.</Muted> : null}
            {count ? <Choice required label="Quantos dias só de cardio?" options={Array.from({ length: 8 - Number(count) }, (_, index) => ({ value: String(index), label: index ? String(index) : 'Nenhum' }))} value={cardioCount} onChange={(value) => fill({ cardio: value })} /> : null}
            {count ? <Choice required label="Quer descanso entre os dias?" options={SPREADS} value={spread} onChange={(value) => fill({ spread: value })} /> : null}
          </Card>
          {week.length ? (
            <Card title={`${active.length} ${active.length === 1 ? 'dia' : 'dias'} de treino e ${7 - active.length} de descanso`}>
              <Muted>Toque em um dia para mudar.</Muted>
              {week.map((slot, index) => (
                <View key={DAYS[index].id}>
                  <Row label={DAYS[index].name} detail={slot === 'cardio' ? `Zona ${(cardios[index] ?? DEFAULT_CARDIO).zone}, ${(cardios[index] ?? DEFAULT_CARDIO).minutes} minutos` : undefined} value={slotName(slot)} hint="Muda este dia" onPress={() => setOpenDay(openDay === index ? null : index)} />
                  {openDay === index ? (
                    <>
                      <Choice required label="O que fazer neste dia?" options={[{ value: 'descanso', label: 'Descanso' }, { value: 'cardio', label: 'Cardio' }, ...(knows ? FOCUSES : [{ value: 'forca', label: 'Musculação' }])]} value={slot === null ? 'descanso' : slot === 'cardio' || knows ? slot : 'forca'} onChange={(value) => setDay(index, value)} />
                      {slot === 'cardio' ? <CardioFields value={cardios[index] ?? DEFAULT_CARDIO} age={age} onChange={(value) => setCardios({ ...cardios, [index]: value })} /> : null}
                    </>
                  ) : null}
                </View>
              ))}
              {backToBack(week).map(([from, to]) => <Muted key={from}>{DAYS.find(({ id }) => id === from)!.name} e {DAYS.find(({ id }) => id === to)!.name.toLowerCase()} treinam os mesmos músculos seguidos. Se der, deixe um dia entre eles.</Muted>)}
            </Card>
          ) : null}
          {runs ? <Card><Choice required label="Qual cardio?" options={ACTIVITIES.filter(({ places }) => places.includes(place || 'nada'))} value={activity} onChange={setActivity} /></Card> : null}
        </>
      ) : step1 === 'rotina' ? (
        <>
          <Card>
            <Choice required label="Como está o seu treino hoje?" options={LEVELS} value={level} onChange={setLevel} />
            <Choice required label="Quanto tempo você tem para a musculação?" options={MINUTES} value={minutes} onChange={setMinutes} />
            <Choice required label="Onde você vai treinar?" options={PLACES} value={place} onChange={(value) => { setPlace(value as Place); setActivity(''); }} />
          </Card>
          <Card>
            <Choice required label="Descanso entre as séries" options={RESTS} value={rest} onChange={setRest} />
            {knows ? <Choice required label="Séries por músculo na semana" options={VOLUMES} value={volume} onChange={(value) => setVolume(value as Volume)} /> : null}
            <MultiChoice label="Quer incluir algo mais nos dias de musculação?" options={EXTRAS} values={extras} onChange={setExtras} />
            {extras.includes('endurance') && place ? <Choice required label="Qual cardio?" options={ACTIVITIES.filter(({ places }) => places.includes(place))} value={activity} onChange={setActivity} /> : null}
            {extras.includes('endurance') ? <><Choice required label="Quando fazer o cardio?" options={CARDIO_TIMES} value={cardioTime} onChange={(value) => setCardioTime(value as CardioTime)} /><CardioFields value={cardio} age={age} onChange={setCardio} /><Muted>{cardioTime === 'junto' ? 'O cardio é somado ao tempo da musculação.' : 'O cardio vira um treino separado no mesmo dia. Deixe pelo menos 3 horas entre os dois.'}</Muted></> : null}
            <Muted>Os dias só de cardio você escolhe no próximo passo.</Muted>
          </Card>
        </>
      ) : at === careStep ? <CareStep step={care} cloud={cloud} /> : step ? <StateCard busy text={step} /> : (
        <>
        <Card title="Antes de treinar"><Text style={styles.body}>Tem dor no peito, tontura, doença do coração ou pressão alta? Fale com um médico antes de treinar.</Text></Card>
        <Card title={PURPOSES.find(({ value }) => value === purpose)?.label} help="O app calcula as séries, o descanso e o tempo. A IA só escolhe os exercícios de cada dia, com base em estudos do PubMed, no seu caderno e nos seus PDFs. Só com regras, tudo é feito na hora, no aparelho.">
          {active.map(({ slot, index }) => <Row key={index} label={DAYS[index].name} detail={slot === 'cardio' ? `Zona ${(cardios[index] ?? DEFAULT_CARDIO).zone}, ${(cardios[index] ?? DEFAULT_CARDIO).minutes} minutos` : undefined} value={slotName(slot)} />)}
          {highlight.length ? <Row label="Prioridade" value={highlight.map((value, index) => `${index + 1}. ${HIGHLIGHTS.find((entry) => entry.value === value)!.label}`).join(', ')} /> : null}
          {strengthDays ? <Row label="Musculação" detail={extras.includes('endurance') ? `Mais ${cardio.minutes} minutos de cardio na zona ${cardio.zone}${cardioTime === 'junto' ? '' : ', em outro horário'}` : undefined} value={`${minutes} min`} /> : null}
          {target && strengthDays ? <Row label="Séries por músculo grande" detail="Meta da semana" value={String(target)} /> : null}
          {cloud ? <Muted>Com a IA, estas respostas vão para a IA da Cloudflare, onde seus dados já ficam.</Muted> : null}
        </Card>
        </>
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
        <MenuTile key={plan.id} icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} label={plan.title} detail={[DAYS.find(({ id }) => id === plan.week?.day)?.name, `${minutesOf(plan.exercises)} minutos`, plan.exercises.length > 1 ? `${plan.exercises.length} exercícios` : null].filter(Boolean).join(' · ')}
          onPress={() => (saved ? router.push({ pathname: '/novo-treino', params: { ver: plan.id } }) : setOpen(index))} />
      ))}
      {notes.length ? <Card title="Vale saber">{notes.map((note) => <Text key={note} style={styles.body}>{note}</Text>)}</Card> : null}
      {withSlots(plans).length ? <Card title="Séries na semana" help="Conta as séries feitas para cada músculo. Entre 10 e 12 por semana, parando com até 3 repetições sobrando, já rende bem para ganhar músculo. Braços, glúteos, panturrilhas e abdômen têm menos séries próprias, porque também trabalham nos exercícios grandes.">
        {weeklySets(plans).map(({ muscle, name, sets, days }) => <Row key={muscle} label={name} detail={`${days} ${days === 1 ? 'vez' : 'vezes'} na semana`} value={`${sets} séries`} />)}
      </Card> : null}
      {first.rationale ? <Card title="Por que estes exercícios"><Text style={styles.body}>{first.rationale}</Text><Muted>Texto escrito por IA, que pode errar. Não substitui um profissional.</Muted></Card> : null}
      <More label="Estudos e referências"><Card><SourceList sources={first.sources} /><Muted>As práticas de treinador são resumos. Os autores não participam do app.</Muted></Card></More>
      {onDelete ? <ConfirmButton label="Apagar a semana" confirm="Apagar" explanation="Todos os treinos desta semana saem da sua lista. Os que você já fez continuam no histórico." onConfirm={onDelete} /> : null}
    </Page>
  );
}

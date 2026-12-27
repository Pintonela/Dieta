import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { MethodsBrain } from '@/components/coach-methods';
import { Choice, MultiChoice, RankedChoice, TextField } from '@/components/form';
import { FreeKcal } from '@/components/free-kcal';
import { HabitsStep, useHabits } from '@/components/habits-step';
import { AskBrain, newLesson, Page, SourceList, StudiesBrain, TeachBrain, useBrain } from '@/components/nutri-brain';
import { Stepper } from '@/components/stepper';
import { Alert, Button, Card, formatNumber, LinkButton, MacroRow, MenuTile, More, Muted, Row, Screen, StateCard, useStyles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { GOALS, goalLabels, goalsOf, MAX_GOALS, topicsOf } from '@/domain/goals';
import { kitchenMeasure } from '@/domain/measures';
import { checkCitations, dietSources, type Source } from '@/domain/nutri-brain';
import { readFreeKcal } from '@/domain/free-meal';
import { latestAssessment, type AssessmentWithFocus } from '@/domain/latest-assessment';
import { createDraft, draftByRules, draftChanges, freeDayKcal, keptFoods, mealSlots, prepareDraft, type FreePlan, type NutriAnswers, type NutriDraft } from '@/domain/nutri-draft';
import { FOOD_LABELS, onlySoyBlocksPowder } from '@/domain/nutri-foods';
import { MIN_FRUIT, qualityRows } from '@/domain/food-groups';
import { ADHERENCE, shiftSplit, splitLimits, splitOf, type Split } from '@/domain/habits';
import { draftWithModel } from '@/domain/nutri-model';
import { RED_KEYS, redMeatText } from '@/domain/red-meat';
import { dayIdOf, DAYS, formatDate, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';
import { HEALTH, healthOf, pickHealth } from '@/domain/safety';
import { themed, spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const dayOptions = DAYS.map(({ id, short }) => ({ value: id as string, label: short }));
const mealOptions = ['3', '4', '5', '6'].map((value) => ({ value, label: value }));
const namesOf = (days: DayId[]) => (days.length === DAYS.length ? 'todos os dias' : DAYS.filter(({ id }) => days.includes(id)).map(({ name }) => name.toLowerCase()).join(', '));

const MODES = ['diet', 'ask', 'studies', 'teach', 'methods'];
const STEPS = ['Seu objetivo', 'O que você come hoje', 'Sua comida', 'Seus dias', 'Montar'];
const LAST = STEPS.length - 1;
/** Estudos, PDFs e treinadores consultados antes de montar. `rationale` só existe quando a IA escreveu a proposta. */
type Basis = { sources: { documents: Source[]; studies: Source[] }; rationale: string };

export default function NutriScreen() {
  const { aba } = useLocalSearchParams<{ aba?: string }>();
  const { loading, snapshot } = useOrbe();
  const start = aba && MODES.includes(aba) ? aba : 'menu';
  const [mode, setMode] = useState(start);
  // Fica aqui para o texto não se perder ao voltar para o menu.
  const [lesson, setLesson] = useState(newLesson);
  if (loading || !snapshot) return <Screen title="Norbi" onBack={close}><WithSnapshot>{() => null}</WithSnapshot></Screen>;

  const assessment = latestAssessment(snapshot);
  // Quem entrou direto em uma parte volta para a tela de onde veio.
  const back = () => (mode === start ? close() : setMode('menu'));
  const part = () => {
    if (mode === 'menu') {
      return (
        <Screen mood="duvida" title="Norbi" subtitle="O que você quer fazer?" onBack={close}>
          <MenuTile highlight icon={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }} label="Montar minha dieta" detail={assessment ? `Pela avaliação de ${formatDate(assessment.date)}` : 'Falta uma avaliação física'} onPress={() => setMode('diet')} />
          <MenuTile icon={{ ios: 'camera', android: 'photo_camera', web: 'photo_camera' }} label="Comi algo" detail="Foto do prato, código de barras ou busca" onPress={() => router.push('/comi')} />
          <MenuTile icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} label="Criar um treino" detail="Do seu jeito e para o seu objetivo" onPress={() => router.push('/novo-treino')} />
          <MenuTile icon={{ ios: 'questionmark.bubble', android: 'forum', web: 'forum' }} label="Perguntar" detail="Respostas com as fontes" onPress={() => setMode('ask')} />
          <MenuTile icon={{ ios: 'books.vertical', android: 'science', web: 'science' }} label="Ver estudos" detail="O que a ciência diz" onPress={() => setMode('studies')} />
          <MenuTile icon={{ ios: 'person.2', android: 'school', web: 'school' }} label="Métodos de treinadores" detail="Ensine um método ao Norbi" onPress={() => setMode('methods')} />
          <More label="Avançado"><MenuTile icon={{ ios: 'book', android: 'menu_book', web: 'menu_book' }} label="Meu caderno" detail="O que você ensina e seus PDFs" onPress={() => setMode('teach')} /></More>
        </Screen>
      );
    }
    if (mode === 'diet') {
      return assessment ? null : (
        <Page title="Montar dieta" onBack={back}>
          <StateCard text="Falta uma avaliação física. A dieta parte dela, e ainda não há nenhuma salva." action="Fazer avaliação" onPress={() => router.push('/avaliar')} />
        </Page>
      );
    }
    if (snapshot.source !== 'cloud') {
      return <Page title="Norbi" onBack={back}><StateCard text="Entre na nuvem para usar esta parte." action="Entrar" onPress={() => router.push('/conectar')} /></Page>;
    }
    if (mode === 'ask') return <AskBrain assessment={assessment} onBack={back} />;
    if (mode === 'studies') return <StudiesBrain assessment={assessment} onBack={back} />;
    if (mode === 'methods') return <MethodsBrain onBack={back} />;
    return <TeachBrain lesson={lesson} onChange={setLesson} onBack={back} />;
  };
  return (
    <>
      {part()}
      {/* Continua montado, mesmo escondido, para guardar as escolhas da dieta. */}
      {assessment ? <DietBuilder key={`${assessment.id}:${assessment.focus ? 1 : 0}`} hidden={mode !== 'diet'} snapshot={snapshot} assessment={assessment} onBack={back} /> : null}
    </>
  );
}

function Progress({ at }: { at: number }) {
  const styles = useStyles();
  const local = useLocal();
  return (
    <View accessible accessibilityLabel={`Passo ${at + 1} de ${STEPS.length}: ${STEPS[at]}`} style={local.progress}>
      <Text style={styles.muted}>Passo {at + 1} de {STEPS.length}</Text>
      <View style={local.segments}>{STEPS.map((name, index) => <View key={name} style={[local.segment, index <= at && local.segmentOn]} />)}</View>
    </View>
  );
}

const Answer = ({ label, text }: { label: string; text: string }) => {
  const styles = useStyles();
  return <View><Text style={styles.small}>{label}</Text><Text style={styles.body}>{text}</Text></View>;
};

function DietBuilder({ snapshot, assessment, hidden, onBack }: { snapshot: OrbeSnapshot; assessment: AssessmentWithFocus; hidden: boolean; onBack: () => void }) {
  const styles = useStyles();
  const { focus } = assessment;
  const today = dayIdOf();
  const brain = useBrain();
  const [at, setAt] = useState(0);
  const [goals, setGoals] = useState(() => goalsOf(focus));
  const [basis, setBasis] = useState<Basis | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mealCount, setMealCount] = useState(() => String(Math.min(6, Math.max(3, Number.parseInt(focus?.mealCount ?? '', 10) || snapshot.mealsByDay[today]?.length || 3))));
  // Restrição não registrada é "não sei", e não "não tenho": a pessoa precisa responder.
  const [restricted, setRestricted] = useState(focus?.foodRestrictions.trim() ? 'yes' : '');
  const [health, setHealth] = useState(() => healthOf(snapshot.measurements));
  const [restrictions, setRestrictions] = useState(focus?.foodRestrictions ?? '');
  const [preferences, setPreferences] = useState(focus?.foodPreferences ?? '');
  const [tries, setTries] = useState(0);
  const [peaPowder, setPeaPowder] = useState('');
  const [days, setDays] = useState<string[]>([today]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [split, setSplit] = useState<Split | null>(null);
  const habits = useHabits(snapshot);
  const [draft, setDraft] = useState<NutriDraft | null>(null);
  /** Voltar da proposta não a apaga: dá para abrir de novo no último passo. */
  const [showing, setShowing] = useState(true);
  /** As respostas que deram na proposta: se mudarem, ela deixa de valer. */
  const [madeFrom, setMadeFrom] = useState('');
  const [hasFree, setHasFree] = useState('');
  const [freeDays, setFreeDays] = useState<string[]>([]);
  const [freeMealId, setFreeMealId] = useState('');
  const [freeKcal, setFreeKcal] = useState('');
  const [error, setError] = useState<string | null>(null);

  const answersFor = (without: string[], macros: Split | null = null): NutriAnswers => {
      if (restricted === 'yes' && !restrictions.trim()) throw new Error('Escreva quais alimentos você não pode ou não quer comer.');
      return { goal: goals[0] ?? '', others: goals.slice(1), mealCount: Number(mealCount), preferences, restrictions: restricted === 'yes' ? restrictions : restricted === 'no' ? '' : null, health, removed: without, peaPowder: restricted === 'yes' && peaPowder === 'yes', habits: habits.read(), split: macros };
  };
  const chosenDays = DAYS.map(({ id }) => id).filter((id) => days.includes(id));
  const slots = mealSlots(snapshot.plan?.meals[chosenDays[0] ?? today] ?? [], Number(mealCount));
  const freeSlot = slots.some(({ id }) => id === freeMealId) ? freeMealId : '';
  /** Lança a explicação quando a resposta sobre refeição livre está incompleta. */
  const freePlan = (): FreePlan | null => {
    if (!hasFree) throw new Error('Responda se vai ter refeição livre.');
    if (hasFree === 'no') return null;
    const when = chosenDays.filter((id) => freeDays.includes(id));
    if (!when.length) throw new Error('Escolha em qual dia vai ser a refeição livre.');
    if (!freeSlot) throw new Error('Escolha qual refeição vai ser a livre.');
    return { days: when, mealId: freeSlot, kcal: readFreeKcal(freeKcal) };
  };

  const answered = () => { try { return JSON.stringify([chosenDays, answersFor([])]); } catch { return ''; } };

  /** Regras: na hora, sem internet. Refaz a conta quando um alimento sai ou os macros mudam. As fontes já consultadas continuam valendo. */
  const build = (without: string[], macros: Split | null = split) => {
    try {
      freePlan();
      setDraft(createDraft(snapshot, chosenDays, answersFor(without, macros)));
      setBasis(basis ? { ...basis, rationale: '' } : null);
      setNotice(basis?.rationale ? 'A dieta foi refeita pelas regras do app, e não pela IA.' : null);
      setRemoved(without);
      setSplit(macros);
      setMadeFrom(answered());
      setShowing(true);
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  /** Sempre consulta os estudos, o caderno, os PDFs e os treinadores antes de montar. */
  const buildWithSources = async (useModel: boolean) => {
    if (step) return;
    setError(null);
    try {
      // Confere tudo antes de gastar um pedido à IA.
      freePlan();
      const prepared = prepareDraft(snapshot, chosenDays, answersFor([]));
      setStep('Lendo estudos do PubMed, seus PDFs, seu caderno e os treinadores…');
      const topics = topicsOf(goals).slice(0, 3);
      const question = `dieta ${goals.join(' ')} proteína frutas vegetais gorduras`;
      const nothing = { evidence: [], notes: [], library: null, failed: [] };
      // Sem resposta agora, valem a base conferida e os treinadores que vêm com o app.
      const sources = dietSources(question, topics, await brain.gather(topics, question).catch(() => nothing));
      if (!useModel) {
        setSplit(null);
        setRemoved([]);
        setNotice(null);
        setDraft(draftByRules(snapshot, prepared));
        setMadeFrom(answered());
        setShowing(true);
        setBasis({ sources, rationale: '' });
        return;
      }
      setStep('A IA está montando a proposta. Pode levar um minuto…');
      const { draft: made, from, problem } = await draftWithModel({ complete: brain.complete }, snapshot, prepared, sources);
      setSplit(null);
      setRemoved([]);
      setDraft(made);
      setMadeFrom(answered());
      setShowing(true);
      setBasis({ sources, rationale: from === 'model' ? made.rationale || ' ' : '' });
      setNotice(from === 'rules' ? `${problem ?? 'A IA não respondeu.'} Este rascunho foi montado pelas regras do app.` : null);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setStep(null);
    }
  };

  /** Cada passo confere só o que ele pergunta. */
  const next = () => {
    try {
      if (at === 0 && !goals.length) throw new Error('Escolha o objetivo.');
      if (at === 1) habits.read();
      if (at === 2) prepareDraft(snapshot, [today], answersFor([]));
      if (at === 3) {
        if (!chosenDays.length) throw new Error('Escolha pelo menos um dia.');
        freePlan();
      }
      setError(null);
      setTries(0);
      setAt(at + 1);
    } catch (cause) {
      setTries(tries + 1);
      setError(messageOf(cause));
    }
  };
  const previous = () => { setError(null); setTries(0); setAt(at - 1); };

  const habitsText = () => {
    const read = habits.read();
    const follows = ADHERENCE.find(({ value }) => value === read?.adherence)?.label.toLowerCase();
    return [read?.kcal ? `Cerca de ${formatNumber(read.kcal)} kcal por dia` : 'Não informado', follows ? `segue dietas: ${follows}` : null].filter(Boolean).join(' · ');
  };

  if (hidden) return null;
  if (draft && showing) {
    return <Review snapshot={snapshot} draft={draft} free={freePlan()} basis={basis} notice={notice} removed={removed} error={error} onRemoved={(keys) => build(keys)} onSplit={(macros) => build(removed, macros)} onBack={() => { setShowing(false); setError(null); }} />;
  }
  const used = `Avaliação usada: ${formatDate(assessment.date)}`;
  if (!assessment.get || !assessment.weight) {
    return (
      <Page title="Montar dieta" subtitle={used} onBack={onBack}>
        <StateCard text="Ela não tem tudo para calcular o gasto diário: peso, altura, idade, sexo e nível de atividade. Avaliações antigas não são usadas para completar." action="Fazer nova avaliação" onPress={() => router.push('/avaliar')} />
      </Page>
    );
  }
  const cloud = snapshot.source === 'cloud';
  const rules = () => { if (cloud) buildWithSources(false); else build([], null); };
  return (
    <Page key={at} tries={tries} title={STEPS[at]} subtitle={used}
      // Durante a montagem, voltar não muda as respostas que a IA está usando.
      onBack={at && !step ? previous : onBack}
      footer={
        <>
          <Alert>{error}</Alert>
          {at < LAST ? <Button label="Continuar" onPress={next} /> : (
            <>
              {cloud ? <Button label="Montar minha dieta" busy={Boolean(step)} onPress={() => buildWithSources(true)} /> : null}
              {step ? null : <Button variant={cloud ? 'quiet' : 'primary'} label={cloud ? 'Montar sem a IA' : 'Montar minha dieta'} onPress={rules} />}
              {draft && !step && madeFrom === answered() ? <LinkButton label="Voltar à dieta que já montei" onPress={() => setShowing(true)} /> : null}
            </>
          )}
          {at && !step ? <LinkButton label="Voltar" onPress={previous} /> : null}
        </>
      }>
      <Progress at={at} />
      {at === 0 ? (
        <>
          <Card title="O que você quer?">
            {focus ? null : <Muted>O app ainda não leu objetivo e restrições dessa avaliação. Confira e preencha aqui.</Muted>}
            <RankedChoice label="Até três, na ordem de importância" options={GOALS} values={goals} max={MAX_GOALS} onChange={setGoals} />
          </Card>
          <More label="Ver a avaliação usada">
            <Card title={`Avaliação de ${formatDate(assessment.date)}`}>
              <Text style={styles.big}>{formatNumber(assessment.get)} <Text style={styles.unit}>kcal por dia</Text></Text>
              <Muted>É o que você gasta por dia, por estimativa. A dieta parte daqui.</Muted>
              <Muted>{[`${formatNumber(assessment.weight, 1)} kg`, assessment.body?.height ? `${formatNumber(assessment.body.height)} cm` : null, assessment.body?.age ? `${assessment.body.age} anos` : null, assessment.body?.sex ? (assessment.body.sex === 'male' ? 'sexo masculino' : 'sexo feminino') : null, assessment.bodyFat ? `${formatNumber(assessment.bodyFat, 1)}% de gordura` : null].filter(Boolean).join(' · ')}</Muted>
            </Card>
          </More>
        </>
      ) : at === 1 ? <HabitsStep snapshot={snapshot} habits={habits} /> : at === 2 ? (
        <Card>
          <Choice required label="Quantas refeições por dia?" options={mealOptions} value={mealCount} onChange={setMealCount} />
          <MultiChoice required label="Saúde: marque o que vale para você (obrigatório)" options={HEALTH} values={health} onChange={(values) => setHealth(pickHealth(health, values))} />
          <Choice required paired label="Alergia, restrição ou algo que não come?" options={[{ value: 'no', label: 'Não' }, { value: 'yes', label: 'Sim' }]} value={restricted} onChange={setRestricted} />
          {restricted === 'yes' ? <TextField multiline label="Quais? Separe por vírgula, como: leite, amendoim" value={restrictions} onChange={setRestrictions} /> : null}
          {restricted === 'yes' && onlySoyBlocksPowder(restrictions, preferences) ? <Choice paired label="Você usa proteína de ervilha em pó com “sem soja” no rótulo?" options={[{ value: 'no', label: 'Não' }, { value: 'yes', label: 'Sim' }]} value={peaPowder} onChange={setPeaPowder} /> : null}
          <TextField multiline label="Alimentos que você prefere (opcional)" value={preferences} onChange={setPreferences} />
        </Card>
      ) : at === 3 ? (
        <>
          <Card>
            <MultiChoice required label="Para quais dias é a dieta nova?" options={dayOptions} values={days} onChange={setDays} />
          </Card>
          <Card>
            <Choice required paired label="Vai ter refeição livre?" options={[{ value: 'yes', label: 'Com' }, { value: 'no', label: 'Sem' }]} value={hasFree} onChange={setHasFree} />
            {hasFree === 'yes' ? (
              <>
                <MultiChoice label="Em qual dia? Ele também recebe a dieta nova." options={dayOptions} values={freeDays.filter((id) => days.includes(id))} onChange={(values) => { setFreeDays(values); setDays([...new Set([...days, ...values])]); }} />
                <Choice required label="Qual refeição?" options={slots.map(({ id, title }) => ({ value: id, label: title }))} value={freeSlot} onChange={setFreeMealId} />
                <FreeKcal snapshot={snapshot} label="Quantas calorias ela vai ter?" value={freeKcal} onChange={setFreeKcal} />
                <Muted>Se não souber, deixe vazio: ela fica fora das somas do dia.</Muted>
              </>
            ) : null}
          </Card>
        </>
      ) : step ? <StateCard busy text={step} /> : (
        <Card title="Suas escolhas" help="Antes de montar, o app consulta estudos do PubMed, os seus PDFs, o seu caderno e os treinadores. Depois confere calorias, macros, frutas, vegetais e gorduras boas. Sem a IA, quem escolhe os alimentos são as regras do app.">
          <Answer label="Objetivo" text={goalLabels(goals)} />
          <Answer label="Come hoje" text={habitsText()} />
          <Answer label="Refeições por dia" text={mealCount} />
          <Answer label="Não come" text={restricted === 'yes' ? restrictions.trim() : 'Sem restrição'} />
          {preferences.trim() ? <Answer label="Prefere" text={preferences.trim()} /> : null}
          <Answer label="Dias" text={namesOf(chosenDays)} />
          <Answer label="Refeição livre" text={hasFree === 'yes' ? [namesOf(chosenDays.filter((id) => freeDays.includes(id))), slots.find(({ id }) => id === freeSlot)?.title?.toLowerCase(), freeKcal.trim() ? `${freeKcal.trim()} kcal` : 'calorias não informadas'].filter(Boolean).join(' · ') : 'Sem'} />
          <Muted>{cloud ? 'Com a IA, os dados desta avaliação e suas respostas vão para a IA da Cloudflare, onde seus dados já ficam. ' : ''}Nada muda até você aplicar.</Muted>
        </Card>
      )}
    </Page>
  );
}

function BasisCard({ basis: { sources, rationale } }: { basis: Basis }) {
  const styles = useStyles();
  const { text } = checkCitations(checkCitations(rationale, sources.studies, 'ESTUDO').text, sources.documents, 'PDF');
  return (
    <Card title="Por que esta dieta">
      {text ? <><Text style={styles.body}>{text}</Text><Muted>Explicação escrita pela IA. As calorias e os limites foram conferidos pelo app.</Muted></>
        : <Muted>As quantidades vêm das regras do app: proteína pelo seu peso, pelo menos {MIN_FRUIT} porções de frutas e 3 de vegetais, azeite, oleaginosas e carne vermelha com limite na semana. Estas são as fontes.</Muted>}
      <SourceList label="Estudo" sources={sources.studies} />
      {sources.documents.length ? <SourceList label="PDF, caderno ou treinador" sources={sources.documents} /> : null}
    </Card>
  );
}

function FreeCard({ draft, free }: { draft: NutriDraft; free: FreePlan }) {
  const styles = useStyles();
  const day = freeDayKcal(draft, free);
  const title = draft.meals.find(({ id }) => id === free.mealId)?.title?.toLowerCase();
  return (
    <Card title="Refeição livre">
      <Muted>No lugar de {title}: {namesOf(free.days)}.</Muted>
      {day ? (
        <>
          <Text style={styles.body}>{free.days.length > 1 ? 'Cada um desses dias fica' : 'Esse dia fica'} com cerca de {formatNumber(day.total)} kcal, contra {formatNumber(draft.total.kcal)} nos outros.</Text>
          {day.total > draft.assessment.get ? <Muted>Nesse dia você passa {formatNumber(day.total - draft.assessment.get)} kcal do seu gasto. As outras refeições não mudam para compensar.</Muted> : null}
        </>
      ) : <Muted>Sem calorias informadas, ela fica fora das somas.</Muted>}
    </Card>
  );
}

const NAMES: [keyof Split, string][] = [['protein', 'Proteína'], ['carbs', 'Carboidratos'], ['fat', 'Gorduras']];

/** Porcentagens dos macros, antes de usar a dieta. A soma é sempre 100. */
function MacroCard({ draft, onSplit }: { draft: NutriDraft; onSplit: (split: Split | null) => void }) {
  const styles = useStyles();
  const now = splitOf(draft.total);
  const [split, setSplit] = useState<Split | null>(null);
  const limits = splitLimits(draft.total.kcal, draft.assessment.weight);
  const asked = draft.split;
  const far = asked && NAMES.some(([id]) => Math.abs(asked[id] - now[id]) > 1);
  const text = (value: Split) => NAMES.map(([id, name]) => `${name.toLowerCase()} ${value[id]}%`).join(', ');
  const grams = (id: keyof Split, percent: number) => (draft.total.kcal * percent) / (id === 'fat' ? 900 : 400);
  if (!split) {
    return (
      <Card title="Porcentagem dos macros">
        <Text style={styles.body}>{NAMES.map(([id, name]) => `${name} ${now[id]}%`).join(' · ')}</Text>
        {far ? <Muted>Você pediu {text(asked)}. Isto foi o mais perto que deu, por causa dos limites de porção de cada refeição.{asked.protein - now.protein > 1 ? ' Para mais proteína, escreva “whey” nas suas preferências.' : ''}</Muted> : null}
        <Button variant="quiet" label="Ajustar os macros" onPress={() => setSplit(asked ?? now)} />
        {asked ? <LinkButton label="Voltar aos macros sugeridos" onPress={() => onSplit(null)} /> : null}
      </Card>
    );
  }
  return (
    <Card title="Porcentagem dos macros" help="As calorias do dia não mudam. Quando um macro sobe, outro desce, para a soma ser sempre 100%.">
      {NAMES.map(([id, name]) => {
        const less = shiftSplit(split, id, -1, limits);
        const more = shiftSplit(split, id, 1, limits);
        return (
          <View key={id} style={styles.section}>
            <Text style={styles.body}>{name}</Text>
            <Stepper label={name} value={`${split[id]}% · ${formatNumber(grams(id, split[id]))} g`} canLess={Boolean(less)} canMore={Boolean(more)} onLess={() => setSplit(less ?? split)} onMore={() => setSplit(more ?? split)} />
          </View>
        );
      })}
      <Muted>Proteína: {formatNumber(grams('protein', split.protein) / draft.assessment.weight, 1)} g por kg de peso.</Muted>
      <Button label="Refazer com estes macros" onPress={() => onSplit(split)} />
      <LinkButton label="Cancelar" onPress={() => setSplit(null)} />
    </Card>
  );
}

/** Compara a dieta com o que a pessoa come hoje e explica por que ela começa deste ponto. */
function StartCard({ draft }: { draft: NutriDraft }) {
  const { habits, startKcal, fullKcal, total, tips } = draft;
  if (!habits) return null;
  const change = habits.kcal ? Math.round((total.kcal - habits.kcal) / 10) * 10 : 0;
  const eased = Math.abs(startKcal - fullKcal) >= 20;
  const kept = keptFoods(draft).map((name) => name.toLowerCase());
  if (!habits.kcal && !eased && !tips.length && !kept.length) return null;
  return (
    <Card title="Partindo do que você já faz">
      {habits.kcal ? <Muted>Hoje você come cerca de {formatNumber(habits.kcal)} kcal. {Math.abs(change) < 50 ? 'Esta dieta fica quase igual.' : `Esta dieta tem ${formatNumber(Math.abs(change))} kcal a ${change < 0 ? 'menos' : 'mais'} por dia.`}</Muted> : null}
      {kept.length ? <Muted>Continuam na sua dieta: {kept.join(', ')}.</Muted> : null}
      {eased ? <Muted>A meta cheia do seu objetivo seria {formatNumber(fullKcal)} kcal. Comecei em {formatNumber(startKcal)}, uma mudança menor e mais fácil de manter. Quando estiver seguindo bem, monte de novo.</Muted> : null}
      {tips.map((tip) => <Muted key={tip}>{tip}</Muted>)}
    </Card>
  );
}

function QualityCard({ draft }: { draft: NutriDraft }) {
  const red = draft.red.length ? `No almoço de ${namesOf(draft.red.map(({ day }) => day))}: ${[...new Set(draft.red.map(({ name, grams }) => `${name.toLowerCase()} (${grams} g)`))].join(' ou ')}. ` : '';
  return (
    <Card title="Comida de verdade no dia">
      {qualityRows(draft.meals.flatMap(({ items }) => items)).map(({ label, amount, ok, goal }) => (
        <Row key={label} label={label} detail={ok ? undefined : `O ideal é ${goal}. Não coube com os alimentos permitidos.`} value={amount} />
      ))}
      <Row label="Carne vermelha" detail={`${red}${redMeatText(draft.redTotal)}`} value="" />
      <Muted>Uma porção de fruta ou vegetal tem 80 g.</Muted>
    </Card>
  );
}

function Review({ snapshot, draft, free, basis, notice, removed, error, onRemoved, onSplit, onBack }: {
  snapshot: OrbeSnapshot; draft: NutriDraft; free: FreePlan | null; basis: Basis | null; notice: string | null; removed: string[]; error: string | null; onRemoved: (keys: string[]) => void; onSplit: (split: Split | null) => void; onBack: () => void;
}) {
  const styles = useStyles();
  const { applyDraft } = useOrbe();
  const [failure, setFailure] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const days = namesOf(draft.days);
  const apply = () => {
    try {
      applyDraft(draftChanges(draft, snapshot, free));
      router.replace('/planejar');
    } catch (cause) {
      setFailure(messageOf(cause));
    }
  };
  return (
    <Page title="Confira sua dieta" subtitle="Ainda não foi aplicada" onBack={onBack}
      footer={
        <>
          <Alert>{failure}</Alert>
          {snapshot.source !== 'cloud' ? <Muted>Busque os dados da nuvem em Mais para poder aplicar.</Muted> : asking ? (
            <>
              <Muted>A dieta de {days} será trocada por esta, e as marcações de consumo desses dias serão apagadas. Dá para voltar na aba Dieta.</Muted>
              <Button variant="danger" label="Trocar a dieta" onPress={() => { setAsking(false); apply(); }} />
              <Button variant="quiet" label="Cancelar" onPress={() => setAsking(false)} />
            </>
          ) : <Button label="Usar esta dieta" onPress={() => setAsking(true)} />}
          {asking ? null : <LinkButton label="Mudar minhas escolhas" onPress={onBack} />}
        </>
      }>
      <Card title={`Para ${days}`}>
        <Text style={styles.big}>{formatNumber(draft.total.kcal)} <Text style={styles.unit}>kcal por dia</Text></Text>
        <Muted>
          São {formatNumber((draft.total.kcal / draft.assessment.get) * 100)}% do que você gasta ({formatNumber(draft.assessment.get)} kcal, avaliação de {formatDate(draft.assessment.date)}), para {draft.goal.label.toLowerCase()}.
        </Muted>
        {notice ? <Muted>{notice}</Muted> : null}
        <MacroRow macros={draft.total} />
        <More label="Ver como a conta foi feita">
          {draft.goals.length > 1 ? <Muted>Objetivos em ordem: {goalLabels(draft.goals)}</Muted> : null}
          <Muted>
            Proteína: {formatNumber(draft.settings.proteinPerKg, 1)} g por kg de peso. Gorduras: {formatNumber(draft.settings.fatPercent)}% das calorias. Os carboidratos completam o dia.
          </Muted>
        </More>
      </Card>
      <MacroCard key={`${draft.total.kcal}-${draft.total.protein}`} draft={draft} onSplit={onSplit} />
      <StartCard draft={draft} />
      <QualityCard draft={draft} />
      <Card title="Confira antes">
        {draft.warnings.map((warning) => <Muted key={warning}>{warning}</Muted>)}
        <Muted>É uma estimativa, não uma prescrição. Com doença, gravidez ou uso de remédio, fale antes com um nutricionista ou médico.</Muted>
      </Card>
      {free ? <FreeCard draft={draft} free={free} /> : null}
      {draft.red.length && !removed.some((key) => RED_KEYS.includes(key)) ? <LinkButton label="Não quero carne vermelha" onPress={() => onRemoved([...removed, ...RED_KEYS])} /> : null}
      <Muted>Não quer algum alimento? Toque em “Tirar”, e a conta é refeita{basis?.rationale ? ' pelas regras do app, sem a IA' : ''}.</Muted>
      <Alert>{error}</Alert>
      {removed.length ? <Button variant="quiet" label={`Devolver ${removed.map((key) => FOOD_LABELS[key] ?? key).join(', ')}`} onPress={() => onRemoved([])} /> : null}
      {(draft.second ? [{ days: draft.days.filter((day) => !draft.second!.days.includes(day)), meals: draft.meals }, draft.second] : [{ days: draft.days, meals: draft.meals }]).map((menu, index) => (
        <Fragment key={index}>
      {draft.second ? <Card title={`Cardápio ${index + 1}`}><Muted>{namesOf(menu.days)}. Quase as mesmas calorias, com alimentos diferentes para variar.</Muted></Card> : null}
      {menu.meals.map((meal) => (
        <Card key={meal.id}>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={[styles.mealTitle, styles.rowLabel]}>{meal.title}</Text>
            <Text style={styles.mealKcal}>{formatNumber(meal.items.reduce((sum, item) => sum + (Number(item.kcal) || 0), 0))} <Text style={styles.unit}>kcal</Text></Text>
          </View>
          {meal.items.map((item) => (
            <View key={item.key} style={styles.row}>
              <View style={styles.rowLabel}>
                <Text style={styles.body}>{item.name}</Text>
                <Text style={styles.small}>{[item.qty, kitchenMeasure(item.key, item.grams), `${formatNumber(Number(item.kcal) || 0)} kcal`].filter(Boolean).join(' · ')}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Tirar ${item.name}`} accessibilityHint="Tira este alimento e refaz a conta" onPress={() => onRemoved([...removed, item.key ?? ''])} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
                <Text style={styles.linkLabel}>Tirar</Text>
              </Pressable>
            </View>
          ))}
        </Card>
      ))}
        </Fragment>
      ))}
      {basis ? <BasisCard basis={basis} /> : null}
      <SyncStatus />
    </Page>
  );
}

const useLocal = themed((colors) => ({
  progress: { gap: spacing.sm },
  segments: { flexDirection: 'row', gap: spacing.sm },
  segment: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.track },
  segmentOn: { backgroundColor: colors.progress },
}));

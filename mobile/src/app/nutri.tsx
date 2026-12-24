import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { MethodsBrain } from '@/components/coach-methods';
import { Choice, MultiChoice, RankedChoice, TextField } from '@/components/form';
import { AskBrain, newLesson, Page, SourceList, StudiesBrain, TeachBrain, useBrain } from '@/components/nutri-brain';
import { Alert, Button, Card, formatNumber, LinkButton, MacroRow, MenuTile, More, Muted, Screen, StateCard, useStyles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { GOALS, goalLabels, goalsOf, MAX_GOALS, topicsOf } from '@/domain/goals';
import { checkCitations, dietSources, type Source } from '@/domain/nutri-brain';
import { readFreeKcal } from '@/domain/free-meal';
import { createDraft, draftChanges, freeDayKcal, mealSlots, prepareDraft, latestAssessment, type AssessmentWithFocus, type FreePlan, type NutriAnswers, type NutriDraft } from '@/domain/nutri-draft';
import { FOOD_LABELS } from '@/domain/nutri-foods';
import { draftWithModel } from '@/domain/nutri-model';
import { dayIdOf, DAYS, formatDate, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';
import { themed, spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const dayOptions = DAYS.map(({ id, short }) => ({ value: id as string, label: short }));
const mealOptions = ['3', '4', '5', '6'].map((value) => ({ value, label: value }));
const namesOf = (days: DayId[]) => DAYS.filter(({ id }) => days.includes(id)).map(({ name }) => name.toLowerCase()).join(', ');

const MODES = ['diet', 'ask', 'studies', 'teach', 'methods'];
const STEPS = ['Seu objetivo', 'Sua comida', 'Seus dias', 'Montar'];
/** Estudos e PDFs que embasaram a proposta da IA. */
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
          <MenuTile icon={{ ios: 'book', android: 'menu_book', web: 'menu_book' }} label="Meu caderno" detail="O que você ensina e seus PDFs" onPress={() => setMode('teach')} />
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
  const [restrictions, setRestrictions] = useState(focus?.foodRestrictions ?? '');
  const [preferences, setPreferences] = useState(focus?.foodPreferences ?? '');
  const [days, setDays] = useState<string[]>([today]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [draft, setDraft] = useState<NutriDraft | null>(null);
  const [hasFree, setHasFree] = useState('');
  const [freeDays, setFreeDays] = useState<string[]>([]);
  const [freeMealId, setFreeMealId] = useState('');
  const [freeKcal, setFreeKcal] = useState('');
  const [error, setError] = useState<string | null>(null);

  const answersFor = (without: string[]): NutriAnswers => {
      if (restricted === 'yes' && !restrictions.trim()) throw new Error('Escreva quais alimentos você não pode ou não quer comer.');
      return { goal: goals[0] ?? '', others: goals.slice(1), mealCount: Number(mealCount), preferences, restrictions: restricted === 'yes' ? restrictions : restricted === 'no' ? '' : null, removed: without };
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

  /** Regras: na hora, sem internet. Também refaz a conta quando um alimento sai. */
  const build = (without: string[]) => {
    try {
      freePlan();
      setDraft(createDraft(snapshot, chosenDays, answersFor(without)));
      setBasis(null);
      setNotice(basis ? 'Ao tirar um alimento, a dieta foi refeita pelas regras do app, e não pela IA.' : null);
      setRemoved(without);
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };

  const buildWithModel = async () => {
    if (step) return;
    setError(null);
    try {
      // Confere tudo antes de gastar um pedido à IA.
      freePlan();
      const prepared = prepareDraft(snapshot, chosenDays, answersFor([]));
      setStep('Lendo estudos, seu caderno e seus PDFs…');
      const topics = topicsOf(goals).slice(0, 2);
      const sources = dietSources(`dieta ${goals.join(' ')} proteína`, topics, await brain.gather(topics, `dieta ${goals.join(' ')} proteína`));
      setStep('A IA está montando a proposta. Pode levar um minuto…');
      const { draft: made, from, problem } = await draftWithModel({ complete: brain.complete }, snapshot, prepared, sources);
      setDraft(made);
      setBasis(from === 'model' ? { sources, rationale: made.rationale } : null);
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
      if (at === 1) prepareDraft(snapshot, [today], answersFor([]));
      if (at === 2) {
        if (!chosenDays.length) throw new Error('Escolha pelo menos um dia.');
        freePlan();
      }
      setError(null);
      setAt(at + 1);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };
  const previous = () => { setError(null); setAt(at - 1); };

  if (hidden) return null;
  if (draft) {
    return <Review snapshot={snapshot} draft={draft} free={freePlan()} basis={basis} notice={notice} removed={removed} error={error} onRemoved={build} onBack={() => { setDraft(null); setBasis(null); setNotice(null); setRemoved([]); setError(null); }} />;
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
  const rules = () => { setBasis(null); build([]); };
  return (
    <Page key={at} title={STEPS[at]} subtitle={used}
      // Durante a montagem, voltar não muda as respostas que a IA está usando.
      onBack={at && !step ? previous : onBack}
      footer={
        <>
          <Alert>{error}</Alert>
          {at < 3 ? <Button label="Continuar" onPress={next} /> : (
            <>
              {cloud ? <Button label="Montar com a IA e os estudos" busy={Boolean(step)} onPress={buildWithModel} /> : null}
              {step ? null : <Button variant={cloud ? 'quiet' : 'primary'} label="Montar só com regras" onPress={rules} />}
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
      ) : at === 1 ? (
        <Card>
          <Choice required label="Quantas refeições por dia?" options={mealOptions} value={mealCount} onChange={setMealCount} />
          <Choice required paired label="Alergia, restrição ou algo que não come?" options={[{ value: 'no', label: 'Não' }, { value: 'yes', label: 'Sim' }]} value={restricted} onChange={setRestricted} />
          {restricted === 'yes' ? <TextField multiline label="Quais? Separe por vírgula, como: leite, amendoim" value={restrictions} onChange={setRestrictions} /> : null}
          <TextField multiline label="Alimentos que você prefere (opcional)" value={preferences} onChange={setPreferences} />
        </Card>
      ) : at === 2 ? (
        <>
          <Card>
            <MultiChoice label="Para quais dias é a dieta nova?" options={dayOptions} values={days} onChange={setDays} />
          </Card>
          <Card>
            <Choice required paired label="Vai ter refeição livre?" options={[{ value: 'yes', label: 'Com' }, { value: 'no', label: 'Sem' }]} value={hasFree} onChange={setHasFree} />
            {hasFree === 'yes' ? (
              <>
                <MultiChoice label="Em qual dia? Ele também recebe a dieta nova." options={dayOptions} values={freeDays.filter((id) => days.includes(id))} onChange={(values) => { setFreeDays(values); setDays([...new Set([...days, ...values])]); }} />
                <Choice required label="Qual refeição?" options={slots.map(({ id, title }) => ({ value: id, label: title }))} value={freeSlot} onChange={setFreeMealId} />
                <TextField numeric label="Quantas calorias ela vai ter?" maxLength={4} value={freeKcal} onChange={setFreeKcal} />
                <Muted>Se não souber, deixe vazio: ela fica fora das somas do dia.</Muted>
              </>
            ) : null}
          </Card>
        </>
      ) : step ? <StateCard busy text={step} /> : (
        <Card title="Suas escolhas" help="Com a IA, o app lê estudos, o seu caderno e os seus PDFs, e confere a proposta antes de mostrar. Só com regras, a conta é feita na hora, no aparelho.">
          <Answer label="Objetivo" text={goalLabels(goals)} />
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
      {text ? <Text style={styles.body}>{text}</Text> : null}
      <Muted>Explicação escrita pela IA. As calorias e os limites foram conferidos pelo app.</Muted>
      <SourceList label="Estudo" sources={sources.studies} />
      {sources.documents.length ? <SourceList label="PDF ou caderno" sources={sources.documents} /> : null}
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
          <Text style={styles.body}>{free.days.length > 1 ? 'Cada um desses dias fica' : 'Esse dia fica'} com {formatNumber(day.total)} kcal, contra {formatNumber(draft.total.kcal)} nos outros.</Text>
          {day.total > draft.assessment.get ? <Muted>Nesse dia você passa {formatNumber(day.total - draft.assessment.get)} kcal do seu gasto. As outras refeições não mudam para compensar.</Muted> : null}
        </>
      ) : <Muted>Sem calorias informadas, ela fica fora das somas.</Muted>}
    </Card>
  );
}

function Review({ snapshot, draft, free, basis, notice, removed, error, onRemoved, onBack }: {
  snapshot: OrbeSnapshot; draft: NutriDraft; free: FreePlan | null; basis: Basis | null; notice: string | null; removed: string[]; error: string | null; onRemoved: (keys: string[]) => void; onBack: () => void;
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
      <Card title="Confira antes">
        {draft.warnings.map((warning) => <Muted key={warning}>{warning}</Muted>)}
        <Muted>É uma estimativa, não uma prescrição. Com doença, gravidez ou uso de remédio, fale antes com um nutricionista ou médico.</Muted>
      </Card>
      {free ? <FreeCard draft={draft} free={free} /> : null}
      <Muted>Não quer algum alimento? Toque em “Tirar”, e a conta é refeita{basis ? ' pelas regras do app, sem a IA' : ''}.</Muted>
      <Alert>{error}</Alert>
      {removed.length ? <Button variant="quiet" label={`Devolver ${removed.map((key) => FOOD_LABELS[key] ?? key).join(', ')}`} onPress={() => onRemoved([])} /> : null}
      {draft.meals.map((meal) => (
        <Card key={meal.id}>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={[styles.mealTitle, styles.rowLabel]}>{meal.title}</Text>
            <Text style={styles.mealKcal}>{formatNumber(meal.items.reduce((sum, item) => sum + (Number(item.kcal) || 0), 0))} <Text style={styles.unit}>kcal</Text></Text>
          </View>
          {meal.items.map((item) => (
            <View key={item.key} style={styles.row}>
              <View style={styles.rowLabel}>
                <Text style={styles.body}>{item.name}</Text>
                <Text style={styles.small}>{item.qty} · {formatNumber(Number(item.kcal) || 0)} kcal</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Tirar ${item.name}`} accessibilityHint="Tira este alimento e refaz a conta" onPress={() => onRemoved([...removed, item.key ?? ''])} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
                <Text style={styles.linkLabel}>Tirar</Text>
              </Pressable>
            </View>
          ))}
        </Card>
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

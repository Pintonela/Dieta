import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { Choice, MultiChoice, RankedChoice, TextField } from '@/components/form';
import { AskBrain, newLesson, SourceList, StudiesBrain, TeachBrain, useBrain } from '@/components/nutri-brain';
import { Alert, Button, Card, ConfirmButton, formatNumber, MacroRow, Muted, Row, Screen, styles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { GOALS, goalLabels, goalsOf, MAX_GOALS, topicsOf } from '@/domain/goals';
import { checkCitations, dietSources, type Source } from '@/domain/nutri-brain';
import { readFreeKcal } from '@/domain/free-meal';
import { createDraft, draftChanges, freeDayKcal, mealSlots, prepareDraft, latestAssessment, type AssessmentWithFocus, type FreePlan, type NutriAnswers, type NutriDraft } from '@/domain/nutri-draft';
import { FOOD_LABELS } from '@/domain/nutri-foods';
import { draftWithModel } from '@/domain/nutri-model';
import { dayIdOf, DAYS, formatDate, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';
import { colors } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const dayOptions = DAYS.map(({ id, short }) => ({ value: id as string, label: short }));
const mealOptions = ['3', '4', '5', '6'].map((value) => ({ value, label: value }));
const namesOf = (days: DayId[]) => DAYS.filter(({ id }) => days.includes(id)).map(({ name }) => name.toLowerCase()).join(', ');

const MODES = [{ value: 'diet', label: 'Montar dieta' }, { value: 'ask', label: 'Perguntar' }, { value: 'studies', label: 'Estudos' }, { value: 'teach', label: 'Ensinar' }];
/** Estudos e PDFs que embasaram a proposta da IA. */
type Basis = { sources: { documents: Source[]; studies: Source[] }; rationale: string };

export default function NutriScreen() {
  const { aba } = useLocalSearchParams<{ aba?: string }>();
  const [mode, setMode] = useState(aba && MODES.some(({ value }) => value === aba) ? aba : 'diet');
  // Fica aqui para o texto não se perder ao trocar de aba.
  const [lesson, setLesson] = useState(newLesson);
  return (
    <Screen title="ORBE Nutri" subtitle="Seu cérebro de nutrição" onBack={close}>
      <WithSnapshot>
        {(snapshot) => {
          const assessment = latestAssessment(snapshot);
          return (
            <>
              <Choice required paired label="O que você quer fazer?" options={MODES} value={mode} onChange={setMode} />
              {mode !== 'diet' && snapshot.source !== 'cloud' ? <Card><Muted>Entre na nuvem em Mais para usar esta parte.</Muted></Card>
                : mode === 'ask' ? <AskBrain assessment={assessment} /> : mode === 'studies' ? <StudiesBrain assessment={assessment} /> : mode === 'teach' ? <TeachBrain lesson={lesson} onChange={setLesson} />
                : assessment ? <DietBuilder key={`${assessment.id}:${assessment.focus ? 1 : 0}`} snapshot={snapshot} assessment={assessment} /> : <NoAssessment />}
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

function NoAssessment() {
  return (
    <Card title="Falta uma avaliação">
      <Muted>O rascunho parte da sua avaliação física mais recente, e ainda não há nenhuma salva.</Muted>
      <Button label="Fazer avaliação" onPress={() => router.push('/avaliar')} />
    </Card>
  );
}

function DietBuilder({ snapshot, assessment }: { snapshot: OrbeSnapshot; assessment: AssessmentWithFocus }) {
  const { focus } = assessment;
  const today = dayIdOf();
  const brain = useBrain();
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
  const [freeMealId, setFreeMealId] = useState('jantar');
  const [freeKcal, setFreeKcal] = useState('');
  const [error, setError] = useState<string | null>(null);

  const answersFor = (without: string[]): NutriAnswers => {
      if (restricted === 'yes' && !restrictions.trim()) throw new Error('Escreva quais alimentos você não pode ou não quer comer.');
      return { goal: goals[0] ?? '', others: goals.slice(1), mealCount: Number(mealCount), preferences, restrictions: restricted === 'yes' ? restrictions : restricted === 'no' ? '' : null, removed: without };
  };
  const chosenDays = DAYS.map(({ id }) => id).filter((id) => days.includes(id));
  const slots = mealSlots(snapshot.plan?.meals[chosenDays[0] ?? today] ?? [], Number(mealCount));
  const freeSlot = slots.some(({ id }) => id === freeMealId) ? freeMealId : slots.at(-1)!.id;
  /** Lança a explicação quando a resposta sobre refeição livre está incompleta. */
  const freePlan = (): FreePlan | null => {
    if (!hasFree) throw new Error('Responda se vai ter refeição livre.');
    if (hasFree === 'no') return null;
    const when = chosenDays.filter((id) => freeDays.includes(id));
    if (!when.length) throw new Error('Escolha em qual dia vai ser a refeição livre.');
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

  if (draft) {
    return <Review snapshot={snapshot} draft={draft} free={freePlan()} basis={basis} notice={notice} removed={removed} error={error} onRemoved={build} onBack={() => { setDraft(null); setBasis(null); setNotice(null); setRemoved([]); setError(null); }} />;
  }
  return (
    <>
      <Card title={`Avaliação de ${formatDate(assessment.date)}`}>
        {assessment.get && assessment.weight ? (
          <>
            <Text style={styles.big}>{formatNumber(assessment.get)} <Text style={styles.unit}>kcal por dia</Text></Text>
            <Muted>É o gasto diário estimado nela. O rascunho parte daqui.</Muted>
            <Muted>{[`${formatNumber(assessment.weight, 1)} kg`, assessment.body?.height ? `${formatNumber(assessment.body.height)} cm` : null, assessment.body?.age ? `${assessment.body.age} anos` : null, assessment.body?.sex ? (assessment.body.sex === 'male' ? 'sexo masculino' : 'sexo feminino') : null, assessment.bodyFat ? `${formatNumber(assessment.bodyFat, 1)}% de gordura` : null].filter(Boolean).join(' · ')}</Muted>
          </>
        ) : (
          <>
            <Muted>Ela não tem tudo para calcular o gasto diário: peso, altura, idade, sexo e nível de atividade. Avaliações antigas não são usadas para completar.</Muted>
            <Button label="Fazer nova avaliação" onPress={() => router.push('/avaliar')} />
          </>
        )}
      </Card>
      {assessment.get && assessment.weight ? (
        <Card title="Suas escolhas">
          {focus ? null : <Muted>O app ainda não leu objetivo e restrições dessa avaliação. Confira e preencha aqui.</Muted>}
          <RankedChoice label="Até três objetivos, na ordem de importância" options={GOALS} values={goals} max={MAX_GOALS} onChange={setGoals} />
          <Choice required label="Refeições por dia" options={mealOptions} value={mealCount} onChange={setMealCount} />
          <Choice required label="Alergia, restrição ou algo que não come?" options={[{ value: 'no', label: 'Não' }, { value: 'yes', label: 'Sim' }]} value={restricted} onChange={setRestricted} />
          {restricted === 'yes' ? <TextField multiline label="Quais? Separe por vírgula, como: leite, amendoim" value={restrictions} onChange={setRestrictions} /> : null}
          <TextField multiline label="Alimentos que você prefere (opcional)" value={preferences} onChange={setPreferences} />
          <MultiChoice label="Para quais dias" options={dayOptions} values={days} onChange={setDays} />
          <Choice required paired label="Vai ter refeição livre?" options={[{ value: 'yes', label: 'Com' }, { value: 'no', label: 'Sem' }]} value={hasFree} onChange={setHasFree} />
          {hasFree === 'yes' ? (
            <>
              <MultiChoice label="Em qual dia da semana?" options={dayOptions} values={freeDays.filter((id) => days.includes(id))} onChange={(values) => { setFreeDays(values); setDays([...new Set([...days, ...values])]); }} />
              <Muted>O dia escolhido também recebe a dieta nova.</Muted>
              <Choice required label="Qual refeição?" options={slots.map(({ id, title }) => ({ value: id, label: title }))} value={freeSlot} onChange={setFreeMealId} />
              <TextField numeric label="Quantas calorias ela vai ter?" maxLength={4} value={freeKcal} onChange={setFreeKcal} />
              <Muted>Se não souber, deixe vazio: ela fica fora das somas do dia.</Muted>
            </>
          ) : null}
          <Alert>{error}</Alert>
          {step ? <><ActivityIndicator accessibilityLabel={step} color={colors.gold} /><Muted>{step}</Muted></> : (
            <>
              {snapshot.source === 'cloud' ? <Button label="Montar com a IA e os estudos" onPress={buildWithModel} /> : null}
              <Button variant="quiet" label="Montar só com regras" onPress={() => { setBasis(null); build([]); }} />
            </>
          )}
          <Muted>Com a IA, os dados desta avaliação e suas respostas vão para a IA da Cloudflare, onde seus dados do ORBE já ficam. O app confere a proposta antes de mostrar, e nada muda até você aplicar.</Muted>
        </Card>
      ) : null}
    </>
  );
}

function BasisCard({ basis: { sources, rationale } }: { basis: Basis }) {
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
  const { applyDraft } = useOrbe();
  const [failure, setFailure] = useState<string | null>(null);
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
    <>
      <Card title="Rascunho para revisar">
        <Text style={styles.big}>{formatNumber(draft.total.kcal)} <Text style={styles.unit}>kcal por dia</Text></Text>
        <Muted>
          São {formatNumber((draft.total.kcal / draft.assessment.get) * 100)}% do gasto de {formatNumber(draft.assessment.get)} kcal da avaliação de {formatDate(draft.assessment.date)}, para {draft.goal.label.toLowerCase()}.
        </Muted>
        {draft.goals.length > 1 ? <Muted>Objetivos em ordem: {goalLabels(draft.goals)}</Muted> : null}
        {notice ? <Muted>{notice}</Muted> : null}
        <MacroRow macros={draft.total} />
        <Muted>
          Proteína: {formatNumber(draft.settings.proteinPerKg, 1)} g por kg de peso. Gorduras: {formatNumber(draft.settings.fatPercent)}% das calorias. Os carboidratos completam o dia.
        </Muted>
      </Card>
      {free ? <FreeCard draft={draft} free={free} /> : null}
      {basis ? <BasisCard basis={basis} /> : null}
      {draft.warnings.length ? (
        <Card title="Confira antes">
          {draft.warnings.map((warning) => <Muted key={warning}>{warning}</Muted>)}
        </Card>
      ) : null}
      <Muted>Não quer algum alimento? Toque nele para tirar e recalcular.</Muted>
      <Alert>{error}</Alert>
      {removed.length ? <Button variant="quiet" label={`Devolver ${removed.map((key) => FOOD_LABELS[key] ?? key).join(', ')}`} onPress={() => onRemoved([])} /> : null}
      {draft.meals.map((meal) => (
        <Card key={meal.id}>
          <View style={styles.row}>
            <Text accessibilityRole="header" style={[styles.mealTitle, styles.rowLabel]}>{meal.title}</Text>
            <Text style={styles.mealKcal}>{formatNumber(meal.items.reduce((sum, item) => sum + (Number(item.kcal) || 0), 0))} <Text style={styles.unit}>kcal</Text></Text>
          </View>
          {meal.items.map((item) => (
            <Row key={item.key} label={item.name ?? ''} detail={item.qty} value={`${formatNumber(Number(item.kcal) || 0)} kcal`} hint="Tira este alimento e recalcula" onPress={() => onRemoved([...removed, item.key ?? ''])} />
          ))}
        </Card>
      ))}
      <Card title="Aplicar">
        <Muted>É uma estimativa, não uma prescrição. Com doença, gravidez ou uso de remédio, fale antes com um nutricionista ou médico.</Muted>
        <Alert>{failure}</Alert>
        {snapshot.source === 'cloud' ? (
          <ConfirmButton label={`Usar em ${days}`} confirm="Trocar a dieta" explanation={`A dieta de ${days} será trocada por esta, e as marcações de consumo desses dias serão apagadas. Dá para voltar em Planejar.`} onConfirm={apply} />
        ) : <Muted>Busque os dados da nuvem em Mais para poder aplicar.</Muted>}
        <SyncStatus />
        <Button variant="quiet" label="Mudar minhas escolhas" onPress={onBack} />
      </Card>
    </>
  );
}

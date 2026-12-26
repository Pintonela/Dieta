import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { AssessmentResult } from '@/components/assessment-result';
import { Choice, MultiChoice, NumberFields, RankedChoice, TextField } from '@/components/form';
import { Norbi, type Mood } from '@/components/norbi';
import { Page } from '@/components/nutri-brain';
import { Alert, Button, Card, ErrorMessage, LinkButton, Muted, Screen, StateCard, WithSnapshot } from '@/components/ui';
import { Progress } from '@/components/workout-plan-view';
import { useFormDraft } from '@/data/use-form-draft';
import { useOrbe } from '@/data/orbe-provider';
import { ACTIVITIES, BASICS, CIRCUMFERENCES, LEVELS, previewAssessment, SEXES } from '@/domain/assessment';
import { ASKS, finalForm, isAnswered, TAPE_FIELDS, tapeGuide, type Ask } from '@/domain/first-assessment';
import { GOALS, goalsOf } from '@/domain/goals';
import { DAYS, formatDate, isBlank, localDateKey } from '@/domain/orbe-state';
import { HEALTH, pickHealth, readHealth } from '@/domain/safety';
import { radius, spacing, themed } from '@/theme';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
const [WELCOME, FIRST] = [-1, 0];
const RESULT = ASKS.length;
const BODY = ASKS.findIndex(({ id }) => id === 'body');

/** Logo depois da apresentação, o Norbi faz a primeira avaliação com a pessoa. Conta vazia só segue depois de salvar; cada pergunta pode ser pulada. */
export default function FirstAssessmentScreen() {
  const { snapshot } = useOrbe();
  if (snapshot?.source === 'cloud') return <Guide required={isBlank(snapshot)} />;
  return (
    <Screen title="Primeira avaliação" onBack={leave}>
      <WithSnapshot>{() => <StateCard text="Para guardar a avaliação, busque os dados da nuvem." action="Entrar e buscar" onPress={() => router.push('/conectar')} />}</WithSnapshot>
    </Screen>
  );
}

function Guide({ required }: { required: boolean }) {
  const { addAssessment, leave: signOut } = useOrbe();
  const [form, setForm] = useState<Record<string, string>>(() => ({ date: formatDate(localDateKey()) }));
  const [at, setAt] = useState(WELCOME);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Dois toques seguidos não podem gravar duas avaliações.
  const saved = useRef(false);
  const draft = useFormDraft('primeira', form, at, setForm, (step) => setAt(Math.min(RESULT, Math.max(WELCOME, step))));
  const set = (id: string, value: string) => {
    setForm((current) => ({ ...current, [id]: value }));
    setError(null);
  };
  const go = (next: number) => {
    setError(null);
    setAt(next);
  };
  const advance = () => {
    try {
      previewAssessment(finalForm(form));
      go(at + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Confira o que foi digitado.');
    }
  };
  const save = () => {
    if (saved.current) return;
    try {
      addAssessment(finalForm(form));
      saved.current = true;
      draft.drop();
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };

  if (done) {
    return (
      <Page title="Pronto, já te conheço!" onBack={leave}
        footer={<><Button label="Montar a minha dieta" onPress={() => router.replace({ pathname: '/nutri', params: { aba: 'diet' } })} /><Button variant="quiet" label="Agora não" onPress={leave} /></>}>
        <Says mood="festa">A sua primeira avaliação está guardada em Evolução. Quer que eu monte a sua dieta agora? Eu sugiro e você muda o que quiser.</Says>
        <Muted>Já segue uma dieta? Separe um print ou uma foto dela. Eu leio e monto a nova a partir do que você já come.</Muted>
      </Page>
    );
  }
  if (at === WELCOME) {
    return (
      <Page title="Vamos fazer a sua primeira avaliação" onBack={required ? undefined : leave}
        footer={<><Button label="Vamos lá" onPress={() => go(FIRST)} />{required ? null : <Button variant="quiet" label="Agora não" onPress={leave} />}</>}>
        <Says mood="forte" size={200}>Agora quero te conhecer! São poucas perguntas, uma de cada vez. Se não souber alguma, pode pular. Só preciso de pelo menos uma medida, como o seu peso.</Says>
        <Muted>Eu ajudo, mas não substituo médico, nutricionista ou treinador. Esta é uma versão de teste, para maiores de 18 anos.</Muted>
        {required ? <LinkButton label="Sair e usar outro e-mail" onPress={() => { void signOut(); }} /> : null}
        <ErrorMessage />
      </Page>
    );
  }
  if (at === RESULT) {
    return (
      <Page key={at} title="Olha o que eu descobri" onBack={() => go(at - 1)} footer={<><Alert>{error}</Alert><Button label="Salvar" onPress={save} />{error ? <Button variant="quiet" label="Dizer o meu peso" onPress={() => go(BODY)} /> : null}</>}>
        <Progress at={at} count={RESULT + 1} />
        <Says mood="forte">Confira comigo. Se algo estiver errado, volte e corrija.</Says>
        <AssessmentResult form={finalForm(form)} missing="Para estimar quanto você gasta por dia, preciso de peso, altura, idade, categoria e atividade." />
      </Page>
    );
  }
  const ask = ASKS[at];
  return (
    <Page key={at} title={ask.title} onBack={() => go(at - 1)}
      footer={<><Alert>{error}</Alert><Button variant={isAnswered(ask, form) ? 'primary' : 'quiet'} label={isAnswered(ask, form) ? 'Continuar' : 'Pular'} onPress={advance} /></>}>
      <Progress at={at} count={RESULT + 1} />
      <Says mood="oi">{ask.text}</Says>
      <Card><Answer ask={ask} form={form} set={set} /></Card>
    </Page>
  );
}

function Answer({ ask, form, set }: { ask: Ask; form: Record<string, string>; set: (id: string, value: string) => void }) {
  const sex = <Choice label="Categoria das fórmulas: a que combina com o seu corpo" options={SEXES} value={form.sex ?? ''} onChange={(value) => set('sex', value)} />;
  switch (ask.id) {
    case 'goal':
      return <RankedChoice label="Toque na ordem de importância" options={GOALS} values={goalsOf(form)} max={3}
        onChange={([primary = '', secondary = '', tertiary = '']) => { set('primary', primary); set('secondary', secondary); set('tertiary', tertiary); }} />;
    case 'health': return <MultiChoice label="Marque o que vale para você" options={HEALTH} values={readHealth(form.health)} onChange={(values) => set('health', pickHealth(readHealth(form.health), values).join(','))} />;
    case 'body': return <NumberFields fields={BASICS.filter(({ id }) => id !== 'age')} form={form} onChange={set} />;
    case 'about': return <><NumberFields fields={BASICS.filter(({ id }) => id === 'age')} form={form} onChange={set} />{sex}</>;
    case 'activity': return <Choice label="Atividade física" options={ACTIVITIES} value={form.activityLevel ?? ''} onChange={(value) => set('activityLevel', value)} />;
    case 'training':
      return (
        <>
          <MultiChoice label="Dias de treino" options={DAYS.map(({ id, short }) => ({ value: id, label: short }))} values={(form.trainingDays ?? '').split(',').filter(Boolean)} onChange={(values) => set('trainingDays', values.join(','))} />
          <Choice label="Experiência com musculação" options={LEVELS} value={form.trainingLevel ?? ''} onChange={(value) => set('trainingLevel', value)} />
        </>
      );
    case 'food': return <TextField multiline label="Restrições e alergias" value={form.foodRestrictions ?? ''} onChange={(value) => set('foodRestrictions', value)} />;
    case 'tape':
      return form.sex ? <>{tapeGuide(form.sex).map((line) => <Muted key={line}>• {line}</Muted>)}<NumberFields fields={CIRCUMFERENCES.filter(({ id }) => TAPE_FIELDS[form.sex]?.includes(id))} form={form} onChange={set} /></>
        : <><Muted>As medidas mudam com a categoria.</Muted>{sex}</>;
  }
}

/** O Norbi com o balão de fala. */
function Says({ mood, size = 112, children }: { mood: Mood; size?: number; children: string }) {
  const local = useLocal();
  return (
    <View style={[local.says, size > 150 && local.tall]}>
      <Norbi mood={mood} size={size} />
      <View style={[local.bubble, size <= 150 && local.beside]}><Text style={local.text}>{children}</Text></View>
    </View>
  );
}

const useLocal = themed((colors) => ({
  says: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tall: { flexDirection: 'column' },
  bubble: { padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  beside: { flex: 1 },
  text: { color: colors.text, fontSize: 18, lineHeight: 26 },
}));

import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Text, View } from 'react-native';

import { Choice, MultiChoice, NumberFields, RankedChoice, TextField } from '@/components/form';
import { Alert, Button, Card, formatNumber, More, Muted, Row, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { ACTIVITIES, BASICS, CIRCUMFERENCES, FOCUS, LEVELS, MANUAL_SOURCES, methodFields, METHODS, parseDate, previewAssessment, SEXES } from '@/domain/assessment';
import { GOALS, goalsOf } from '@/domain/goals';
import { DAYS, formatDate, localDateKey } from '@/domain/orbe-state';
import { themed, spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/evolucao'));
/** O método Navy usa estas circunferências; nos outros elas são opcionais. */
const NAVY_FIELDS: Record<string, string[]> = { male: ['abdomen', 'neck'], female: ['waist', 'hip', 'neck'] };
/** Cada método em palavras simples. O nome técnico fica na ajuda do cartão e no resultado. */
const PLAIN: Record<string, { label: string; how: string }> = {
  navy: { label: 'Fita métrica', how: 'Você mede algumas partes do corpo com uma fita, e uma conta estima a gordura.' },
  army: { label: 'Só a cintura', how: 'Você mede a cintura três vezes na altura do umbigo. Mostra a cintura em relação à altura, não a gordura.' },
  jp3: { label: 'Pinça, 3 dobras', how: 'Alguém treinado mede a espessura de 3 dobras da pele com uma pinça (adipômetro).' },
  jp7: { label: 'Pinça, 7 dobras', how: 'Alguém treinado mede a espessura de 7 dobras da pele com uma pinça (adipômetro).' },
  manual: { label: 'Exame ou laudo', how: 'Você copia a porcentagem de gordura que veio no exame ou na avaliação.' },
};
const METHOD_OPTIONS = METHODS.map(({ value, label }) => ({ value, label: PLAIN[value]?.label ?? label }));
const STEPS = ['Você', 'Medidas', 'Objetivos', 'Resultado'];
const LAST = STEPS.length - 1;

export default function AssessmentScreen() {
  const { snapshot } = useOrbe();
  if (snapshot?.source === 'cloud') return <AssessmentForm />;
  return (
    <Screen title="Nova avaliação" onBack={close}>
      <WithSnapshot>
        {() => <StateCard text="Para registrar uma avaliação, busque os dados da nuvem." action="Entrar e buscar" onPress={() => router.push('/conectar')} />}
      </WithSnapshot>
    </Screen>
  );
}

function AssessmentForm() {
  const local = useLocal();
  const { addAssessment } = useOrbe();
  const [form, setForm] = useState<Record<string, string>>(() => ({ date: formatDate(localDateKey()), manualSource: 'dxa' }));
  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (id: string, value: string) => {
    setForm((current) => ({ ...current, [id]: value }));
    setError(null);
  };
  const go = (next: number) => {
    setError(null);
    setStep(next);
  };
  const typed = Object.entries(form).some(([id, value]) => id !== 'date' && id !== 'manualSource' && value);
  const back = () => {
    if (step > 0) go(step - 1);
    else if (typed) setLeaving(!leaving);
    else close();
  };

  // O botão voltar do Android também volta um passo, sem perder o que foi digitado.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => subscription.remove();
  });

  const advance = () => {
    try {
      parseDate(form.date ?? '');
      previewAssessment(form);
      go(step + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Confira o que foi digitado.');
    }
  };

  // Dois toques seguidos não podem gravar duas avaliações.
  const saved = useRef(false);
  const save = (withPhotos: boolean) => {
    if (saved.current) return;
    try {
      addAssessment(form);
      saved.current = true;
      if (withPhotos) router.replace({ pathname: '/fotos', params: { data: parseDate(form.date) } });
      else close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };

  const footer = leaving ? (
    <>
      <Alert>Se você sair agora, o que digitou será perdido.</Alert>
      <Button label="Continuar preenchendo" onPress={() => setLeaving(false)} />
      <Button variant="danger" label="Sair sem salvar" onPress={close} />
    </>
  ) : (
    <>
      <Alert>{error}</Alert>
      {step === LAST ? <Button variant="quiet" icon={{ ios: 'camera', android: 'photo_camera', web: 'photo_camera' }} label="Salvar e adicionar fotos" onPress={() => save(true)} /> : null}
      <View style={local.actions}>
        <View style={local.action}><Button variant="quiet" label={step ? 'Voltar' : 'Cancelar'} onPress={back} /></View>
        <View style={local.action}><Button label={step === LAST ? 'Salvar' : 'Continuar'} onPress={step === LAST ? () => save(false) : advance} /></View>
      </View>
    </>
  );

  // `key`: cada passo começa no alto da tela. O que foi digitado fica em `form`.
  return (
    <Screen key={step} title="Nova avaliação" subtitle={`Passo ${step + 1} de ${STEPS.length}: ${STEPS[step]}`} onBack={back} footer={footer}>
      <View aria-hidden style={local.steps}>
        {STEPS.map((name, index) => <View key={name} style={[local.step, index <= step && local.stepOn]} />)}
      </View>
      {step === 0 ? <You form={form} set={set} /> : null}
      {step === 1 ? <Measures form={form} set={set} onMissingSex={() => go(0)} /> : null}
      {step === 2 ? <Goals form={form} set={set} /> : null}
      {step === LAST ? <Result form={form} /> : null}
    </Screen>
  );
}

type StepProps = { form: Record<string, string>; set: (id: string, value: string) => void };

function You({ form, set }: StepProps) {
  return (
    <Card title="Você" help="As fórmulas têm uma versão masculina e uma feminina: escolha a que combina com o seu corpo. Peso, altura, idade, categoria e atividade servem para estimar quanta energia você gasta por dia.">
      <Muted>Preencha só o que você souber. Pode deixar em branco.</Muted>
      <TextField label="Data da avaliação (dia/mês/ano)" value={form.date} onChange={(value) => set('date', value)} />
      <NumberFields fields={BASICS} form={form} onChange={set} />
      <Choice label="Categoria usada nas fórmulas" options={SEXES} value={form.sex ?? ''} onChange={(value) => set('sex', value)} />
      <Choice label="Atividade física" options={ACTIVITIES} value={form.activityLevel ?? ''} onChange={(value) => set('activityLevel', value)} />
    </Card>
  );
}

function Measures({ form, set, onMissingSex }: StepProps & { onMissingSex: () => void }) {
  const needed = form.method === 'navy' ? NAVY_FIELDS[form.sex] ?? [] : [];
  const fields = form.method ? [...CIRCUMFERENCES.filter(({ id }) => needed.includes(id)), ...methodFields(form.method, form.sex)] : [];
  const others = CIRCUMFERENCES.filter(({ id }) => !needed.includes(id));
  const filled = others.filter(({ id }) => form[id]).length;
  return (
    <>
      <Card title="Como você mediu a gordura?" help="Nomes técnicos: fita métrica é o método Navy; só a cintura é o método Army; as dobras são de Jackson e Pollock; o exame mais comum é o DXA.">
        <Choice label="Não mediu? Deixe em branco e continue." options={METHOD_OPTIONS} value={form.method ?? ''} onChange={(value) => set('method', value)} />
        {form.method ? <Muted>{PLAIN[form.method]?.how}</Muted> : null}
        {form.method === 'manual' ? <Choice required label="De onde veio o resultado" options={MANUAL_SOURCES} value={form.manualSource} onChange={(value) => set('manualSource', value)} /> : null}
        {fields.length ? <NumberFields fields={fields} form={form} onChange={set} /> : null}
        {form.method && !fields.length ? (
          <>
            <Muted>As medidas mudam com a categoria masculina ou feminina, que está no passo 1.</Muted>
            <Button variant="quiet" label="Escolher a categoria" onPress={onMissingSex} />
          </>
        ) : null}
      </Card>
      <Card>
        <More label={filled ? `Outras medidas do corpo (${filled} preenchidas)` : 'Outras medidas do corpo'}>
          <NumberFields fields={others} form={form} onChange={set} />
        </More>
      </Card>
    </>
  );
}

function Goals({ form, set }: StepProps) {
  return (
    <Card title="Seus objetivos" help="A dieta e a semana de treinos saem destas respostas.">
      <Muted>Pode pular. Mas, em branco, o app não aproveita as respostas da avaliação anterior.</Muted>
      <RankedChoice label="Até três objetivos. Toque na ordem de importância" options={GOALS} values={goalsOf(form)} max={3}
        onChange={([primary = '', secondary = '', tertiary = '']) => { set('primary', primary); set('secondary', secondary); set('tertiary', tertiary); }} />
      <MultiChoice label="Dias de treino" options={DAYS.map(({ id, short }) => ({ value: id, label: short }))} values={(form.trainingDays ?? '').split(',').filter(Boolean)} onChange={(values) => set('trainingDays', values.join(','))} />
      <TextField multiline label="Restrições e alergias" value={form.foodRestrictions ?? ''} onChange={(value) => set('foodRestrictions', value)} />
      <More label="Mais sobre treino e alimentação">
        <Choice label="Experiência com musculação" options={LEVELS} value={form.trainingLevel ?? ''} onChange={(value) => set('trainingLevel', value)} />
        {FOCUS.map(({ id, label, options }) => <Choice key={id} label={label} options={options} value={form[id] ?? ''} onChange={(value) => set(id, value)} />)}
        <TextField multiline label="Alimentos que você gosta" value={form.foodPreferences ?? ''} onChange={(value) => set('foodPreferences', value)} />
      </More>
    </Card>
  );
}

function Result({ form }: { form: Record<string, string> }) {
  const styles = useStyles();
  // Os passos anteriores já recusaram número inválido.
  const { result, energy } = previewAssessment(form);
  const main = result.bf !== null ? `${formatNumber(result.bf, 1)}%` : result.whtr !== null ? formatNumber(result.whtr, 3) : null;
  return (
    <Card title="Resultado" help="Massa magra é o peso do corpo sem a gordura: músculos, ossos, órgãos e água. Metabolismo basal é a energia que o corpo gasta por dia mesmo parado, só para funcionar.">
      <Muted>Avaliação de {form.date}</Muted>
      {main ? (
        <View>
          <Text style={styles.big}>{main} <Text style={styles.unit}>{result.bf === null ? 'cintura ÷ altura' : 'de gordura'}</Text></Text>
          <Muted>{result.methodLabel}. {result.message}</Muted>
        </View>
      ) : <Muted>{form.method ? result.message : 'Gordura não medida. Você pode salvar mesmo assim, com ao menos uma medida.'}</Muted>}
      {form.weight ? <Row label="Peso" value={`${form.weight.trim().replace('.', ',')} kg`} /> : null}
      {result.leanMass !== null ? <Row label="Massa magra" value={`${formatNumber(result.leanMass, 1)} kg`} /> : null}
      {energy.tmb !== null && energy.get !== null ? (
        <>
          <Row label="Você gasta por dia, cerca de" value={`${formatNumber(energy.get)} kcal`} />
          <Row label="Metabolismo basal" value={`${formatNumber(energy.tmb)} kcal`} />
        </>
      ) : <Muted>{energy.status === 'missing' ? 'Para estimar quanto você gasta por dia, preencha todo o passo 1.' : energy.message}</Muted>}
      <Muted>São estimativas, não um diagnóstico.</Muted>
    </Card>
  );
}

const useLocal = themed((colors) => ({
  steps: { flexDirection: 'row', gap: spacing.sm },
  step: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.track },
  stepOn: { backgroundColor: colors.progress },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
}));

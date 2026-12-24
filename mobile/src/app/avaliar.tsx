import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { Choice, MultiChoice, NumberFields, RankedChoice, TextField } from '@/components/form';
import { Button, Card, formatNumber, Muted, Row, Screen, styles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { ACTIVITIES, BASICS, CIRCUMFERENCES, FOCUS, LEVELS, MANUAL_SOURCES, methodFields, METHODS, previewAssessment, SEXES } from '@/domain/assessment';
import { GOALS, goalsOf } from '@/domain/goals';
import { DAYS, formatDate, localDateKey } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/evolucao'));
/** O método Navy usa estas circunferências; nos outros elas são opcionais. */
const NAVY_FIELDS: Record<string, string[]> = { male: ['abdomen', 'neck'], female: ['waist', 'hip', 'neck'] };

export default function AssessmentScreen() {
  return (
    <Screen title="Nova avaliação" subtitle="Preencha só o que você mediu" onBack={close}>
      <WithSnapshot>
        {(snapshot) => snapshot.source === 'cloud' ? <AssessmentForm /> : (
          <Card>
            <Muted>Para registrar uma avaliação, busque os dados da nuvem em Mais.</Muted>
            <Button variant="quiet" label="Voltar" onPress={close} />
          </Card>
        )}
      </WithSnapshot>
    </Screen>
  );
}

function AssessmentForm() {
  const { addAssessment } = useOrbe();
  const [form, setForm] = useState<Record<string, string>>(() => ({ date: formatDate(localDateKey()), method: 'navy', manualSource: 'dxa' }));
  const [more, setMore] = useState(false);
  const [focus, setFocus] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (id: string, value: string) => {
    setForm((current) => ({ ...current, [id]: value }));
    setError(null);
  };

  const needed = form.method === 'navy' ? NAVY_FIELDS[form.sex] ?? [] : [];
  const required = [...CIRCUMFERENCES.filter(({ id }) => needed.includes(id)), ...methodFields(form.method, form.sex)];
  let preview = null;
  let invalid = null;
  try {
    preview = previewAssessment(form);
  } catch (cause) {
    invalid = cause instanceof Error ? cause.message : null;
  }

  // Dois toques seguidos não podem gravar duas avaliações.
  const saved = useRef(false);
  const save = () => {
    if (saved.current) return;
    try {
      addAssessment(form);
      saved.current = true;
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };

  return (
    <>
      <Card title="Você">
        <TextField label="Data (dia/mês/ano)" value={form.date} onChange={(value) => set('date', value)} />
        <NumberFields fields={BASICS} form={form} onChange={set} />
        <Choice label="Categoria usada nas equações" options={SEXES} value={form.sex ?? ''} onChange={(value) => set('sex', value)} />
        <Choice label="Atividade física" options={ACTIVITIES} value={form.activityLevel ?? ''} onChange={(value) => set('activityLevel', value)} />
      </Card>
      <Card title="Gordura corporal">
        <Choice required label="Método" options={METHODS} value={form.method} onChange={(value) => set('method', value)} />
        {form.method === 'manual' ? <Choice required label="Origem do resultado" options={MANUAL_SOURCES} value={form.manualSource} onChange={(value) => set('manualSource', value)} /> : null}
        {required.length ? <NumberFields fields={required} form={form} onChange={set} /> : <Muted>Escolha a categoria acima para ver as medidas deste método.</Muted>}
      </Card>
      <Card title="Outras circunferências">
        {more ? <NumberFields fields={CIRCUMFERENCES.filter(({ id }) => !needed.includes(id))} form={form} onChange={set} /> : <Button variant="quiet" label="Informar outras medidas" onPress={() => setMore(true)} />}
      </Card>
      <Card title="Objetivos, treino e dieta">
        {focus ? (
          <>
            <RankedChoice label="Até três objetivos. Toque na ordem de importância" options={GOALS} values={goalsOf(form)} max={3}
              onChange={([primary = '', secondary = '', tertiary = '']) => { setForm((current) => ({ ...current, primary, secondary, tertiary })); setError(null); }} />
            <MultiChoice label="Dias de treino" options={DAYS.map(({ id, short }) => ({ value: id, label: short }))} values={(form.trainingDays ?? '').split(',').filter(Boolean)} onChange={(values) => set('trainingDays', values.join(','))} />
            <Choice label="Experiência com musculação" options={LEVELS} value={form.trainingLevel ?? ''} onChange={(value) => set('trainingLevel', value)} />
            {FOCUS.map(({ id, label, options }) => <Choice key={id} label={label} options={options} value={form[id] ?? ''} onChange={(value) => set(id, value)} />)}
            <TextField multiline label="Alimentos que você gosta" value={form.foodPreferences ?? ''} onChange={(value) => set('foodPreferences', value)} />
            <TextField multiline label="Restrições e alergias" value={form.foodRestrictions ?? ''} onChange={(value) => set('foodRestrictions', value)} />
          </>
        ) : (
          <>
            <Muted>A dieta e a semana de treinos saem daqui. Se você deixar em branco, o app não aproveita as respostas da avaliação anterior.</Muted>
            <Button variant="quiet" label="Informar objetivos e treino" onPress={() => setFocus(true)} />
          </>
        )}
      </Card>
      <Card title="Resultado">
        {preview ? (
          <>
            <View>
              <Text style={styles.big}>
                {preview.result.bf !== null ? `${formatNumber(preview.result.bf, 1)}%` : preview.result.whtr !== null ? formatNumber(preview.result.whtr, 3) : '—'}{' '}
                <Text style={styles.unit}>{preview.result.whtr !== null ? 'cintura ÷ altura' : 'de gordura'}</Text>
              </Text>
              <Muted>{preview.result.message}</Muted>
            </View>
            {preview.result.leanMass !== null ? <Row label="Massa magra" value={`${formatNumber(preview.result.leanMass, 1)} kg`} /> : null}
            {preview.energy.tmb !== null && preview.energy.get !== null ? (
              <>
                <Row label="Metabolismo basal" value={`${formatNumber(preview.energy.tmb)} kcal`} />
                <Row label="Gasto diário estimado" value={`${formatNumber(preview.energy.get)} kcal`} />
              </>
            ) : <Muted>{preview.energy.message}</Muted>}
          </>
        ) : <Muted>{invalid}</Muted>}
        <Muted>São estimativas, não um diagnóstico.</Muted>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Button label="Salvar avaliação" onPress={save} />
        <Button variant="quiet" label="Cancelar" onPress={close} />
      </Card>
    </>
  );
}

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Text } from 'react-native';

import { Choice, MultiChoice, TextField } from '@/components/form';
import { Alert, Button, Card, More, Muted, Screen, useStyles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { exportReport } from '@/data/report-file';
import { readSince } from '@/data/training-history';
import type { OrbeSnapshot } from '@/domain/orbe-state';
import { buildReport, REPORT_SECTIONS, REPORT_WEEKS, type ReportSection, type ReportWeeks } from '@/domain/report';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const PERIODS = REPORT_WEEKS.map((weeks) => ({ value: String(weeks), label: `${weeks} semanas` }));

const HEADER = { title: 'Relatório em PDF', subtitle: 'Para levar ao nutricionista ou médico', onBack: close };

export default function ReportScreen() {
  const { refreshTraining, snapshot } = useOrbe();
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));
  if (snapshot) return <ReportForm snapshot={snapshot} />;
  return <Screen {...HEADER}><WithSnapshot>{() => null}</WithSnapshot></Screen>;
}

function ReportForm({ snapshot }: { snapshot: OrbeSnapshot }) {
  const styles = useStyles();
  const { training, trainingStatus, readTraining } = useOrbe();
  const [weeks, setWeeks] = useState('8');
  const [sections, setSections] = useState<string[]>(() => REPORT_SECTIONS.map(({ value }) => value));
  // Só na tela: o nome não é guardado.
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingTraining = trainingStatus === 'loading' && sections.includes('training');

  async function generate() {
    if (busy) return;
    if (!sections.length) return setError('Escolha ao menos uma parte do relatório.');
    setBusy(true);
    setError(null);
    try {
      const today = new Date();
      const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - Number(weeks) * 7);
      const full = training && sections.includes('training') ? await readSince(training, since, readTraining) : training;
      await exportReport(buildReport(snapshot, full, { weeks: Number(weeks) as ReportWeeks, sections: sections as ReportSection[], name }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível gerar o relatório.');
    } finally {
      setBusy(false);
    }
  }

  const chosen = REPORT_SECTIONS.filter(({ value }) => sections.includes(value)).map(({ label }) => label);
  return (
    <Screen {...HEADER} footer={
      <>
        <Alert>{error}</Alert>
        <Button icon={{ ios: 'doc.text', android: 'description', web: 'description' }} label={busy ? 'Gerando…' : 'Gerar PDF'} busy={busy} onPress={generate} />
      </>
    }>
      <Card title="O que vai no PDF">
        <Text style={styles.body}>Últimas {weeks} semanas</Text>
        {chosen.length ? chosen.map((label) => <Text key={label} style={styles.body}>•  {label}</Text>) : <Muted>Nenhuma parte escolhida.</Muted>}
        {name.trim() ? <Text style={styles.body}>•  Seu nome: {name.trim()}</Text> : null}
        <More label="Mudar o que entra">
          <Choice required label="Período" options={PERIODS} value={weeks} onChange={setWeeks} />
          <MultiChoice label="Partes do relatório" options={[...REPORT_SECTIONS]} values={sections} onChange={(values) => { setSections(values); setError(null); }} />
          <TextField label="Seu nome (opcional, não fica guardado)" value={name} onChange={setName} maxLength={80} />
        </More>
      </Card>
      <Card title="Seus dados">
        <Muted>O arquivo contém dados de saúde. Ele só sai do aparelho se você compartilhar.</Muted>
        {Platform.OS === 'web' ? <Muted>Na janela de impressão, escolha “Salvar como PDF”.</Muted> : null}
        {loadingTraining ? <Muted>Ainda buscando seus treinos. Se gerar agora, eles podem sair incompletos.</Muted> : null}
      </Card>
    </Screen>
  );
}

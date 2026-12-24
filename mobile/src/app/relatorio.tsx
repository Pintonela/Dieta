import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

import { Choice, MultiChoice, TextField } from '@/components/form';
import { Alert, Button, Card, Muted, Screen, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { exportReport } from '@/data/report-file';
import { readSince } from '@/data/training-history';
import type { OrbeSnapshot } from '@/domain/orbe-state';
import { buildReport, REPORT_SECTIONS, REPORT_WEEKS, type ReportSection, type ReportWeeks } from '@/domain/report';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const PERIODS = REPORT_WEEKS.map((weeks) => ({ value: String(weeks), label: `${weeks} semanas` }));

export default function ReportScreen() {
  const { refreshTraining } = useOrbe();
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));
  return (
    <Screen title="Relatório de evolução" subtitle="Um PDF para levar ao nutricionista ou médico">
      <WithSnapshot>{(snapshot) => <ReportForm snapshot={snapshot} />}</WithSnapshot>
    </Screen>
  );
}

function ReportForm({ snapshot }: { snapshot: OrbeSnapshot }) {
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

  return (
    <>
      <Card title="O que entra">
        <Choice required label="Período" options={PERIODS} value={weeks} onChange={setWeeks} />
        <MultiChoice label="Partes do relatório" options={[...REPORT_SECTIONS]} values={sections} onChange={(values) => { setSections(values); setError(null); }} />
        <TextField label="Seu nome (opcional, não fica guardado)" value={name} onChange={setName} maxLength={80} />
      </Card>
      <Card title="Seus dados">
        <Muted>O arquivo contém dados de saúde. Ele só sai do aparelho se você compartilhar.</Muted>
        {Platform.OS === 'web' ? <Muted>Na janela de impressão, escolha “Salvar como PDF”.</Muted> : null}
        {loadingTraining ? <Muted>Ainda buscando seus treinos. Se gerar agora, eles podem sair incompletos.</Muted> : null}
        <Alert>{error}</Alert>
        <Button label={busy ? 'Gerando…' : 'Gerar PDF'} onPress={generate} />
        <Button variant="quiet" label="Voltar" onPress={close} />
      </Card>
    </>
  );
}

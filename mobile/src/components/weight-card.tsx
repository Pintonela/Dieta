import { useState } from 'react';
import { Text } from 'react-native';

import { TextField } from '@/components/form';
import { TrendChart } from '@/components/trend-chart';
import { Alert, Button, Card, formatNumber, LinkButton, Muted, SyncStatus, useStyles } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate, localDateKey, type OrbeSnapshot } from '@/domain/orbe-state';
import { looksWrong, readWeight, trendOf, weeklyChange, weightsOf } from '@/domain/weight';

/** Pesagens que o gráfico mostra. */
const SHOWN = 90;

/** Só o peso, sem abrir uma avaliação. A linha mostra o rumo; os pontos, cada pesagem. */
export function WeightCard({ snapshot }: { snapshot: OrbeSnapshot }) {
  const styles = useStyles();
  const { weigh } = useOrbe();
  const [typed, setTyped] = useState<string | null>(null);
  const [doubt, setDoubt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editable = snapshot.source === 'cloud';
  const today = localDateKey();
  const saved = snapshot.diary?.[today]?.weight ?? null;
  const weights = weightsOf(snapshot);
  const trend = trendOf(weights);
  const weekly = weeklyChange(snapshot);
  if (!editable && weights.length < 2) return null;
  const save = () => {
    try {
      const kg = readWeight(typed ?? '');
      const last = looksWrong(snapshot, kg);
      // Diferença grande: confirma uma vez, porque pode ser um número trocado.
      if (last && doubt !== typed) {
        setDoubt(typed);
        setError(`Seu último peso foi ${formatNumber(last.value, 1)} kg, em ${formatDate(last.date)}. Se ${typed} kg está certo, toque em salvar de novo.`);
        return;
      }
      weigh(localDateKey(), kg);
      setTyped(null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };
  return (
    <Card title="Peso do dia" help="O peso sobe e desce até 2 kg de um dia para o outro por causa da água, do sal e do intestino. A linha é a tendência: ela suaviza esse vaivém e mostra o rumo de verdade. Os pontos são cada pesagem. Pese-se de manhã, antes de comer, sempre do mesmo jeito.">
      {trend.length > 1 ? <TrendChart points={trend.slice(-SHOWN)} raw={weights.slice(-SHOWN)} unit="kg" label="Tendência do peso" /> : null}
      {weekly !== null ? <Text style={styles.body}>{Math.abs(weekly) < 0.05 ? 'Peso estável nas últimas 4 semanas.' : `Ritmo das últimas 4 semanas: ${weekly > 0 ? '+' : '−'}${formatNumber(Math.abs(weekly), 1)} kg por semana.`}</Text> : null}
      {!editable ? null : saved !== null && typed === null ? (
        <>
          <Text style={styles.body}>Hoje: <Text style={styles.value}>{formatNumber(saved, 1)} kg</Text></Text>
          <LinkButton label="Corrigir o peso de hoje" onPress={() => setTyped(String(saved).replace('.', ','))} />
        </>
      ) : (
        <>
          <TextField decimal label="Seu peso hoje (kg)" maxLength={6} value={typed ?? ''} onChange={(value) => { setTyped(value); setError(null); }} />
          <Alert>{error}</Alert>
          <Button variant="quiet" label="Salvar peso" onPress={save} />
          {saved !== null ? <LinkButton label="Apagar o peso de hoje" onPress={() => { weigh(today, null); setTyped(null); setError(null); }} /> : null}
        </>
      )}
      {editable && weights.length < 2 ? <Muted>Com dois pesos, aparece o gráfico. Não precisa ser todo dia: três ou mais por semana já bastam.</Muted> : null}
      {editable ? <SyncStatus /> : null}
    </Card>
  );
}

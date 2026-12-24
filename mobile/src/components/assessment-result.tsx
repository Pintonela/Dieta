import { Text, View } from 'react-native';

import { Card, formatNumber, Muted, Row, useStyles } from '@/components/ui';
import { previewAssessment } from '@/domain/assessment';

/** Resumo do que será salvo, com o que falta para calcular o resto. */
export function AssessmentResult({ form, missing = 'Para estimar quanto você gasta por dia, preencha todo o passo 1.' }: { form: Record<string, string>; missing?: string }) {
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
      ) : <Muted>{energy.status === 'missing' ? missing : energy.message}</Muted>}
      <Muted>São estimativas, não um diagnóstico.</Muted>
    </Card>
  );
}

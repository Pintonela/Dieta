import { useState } from 'react';
import { Text } from 'react-native';

import { Alert, Card, ConfirmButton, formatNumber, More, Muted, Row, useStyles } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate, type OrbeSnapshot } from '@/domain/orbe-state';
import { realSpend, SPEND_RULES, spendToSave } from '@/domain/weight';

/** Gasto calculado pelo que a pessoa comeu e pelo que o peso fez. Nunca muda a meta sozinho. */
export function SpendCard({ snapshot, current }: { snapshot: OrbeSnapshot; current: number | null }) {
  const styles = useStyles();
  const { setProjection } = useOrbe();
  const [error, setError] = useState<string | null>(null);
  if (snapshot.source !== 'cloud') return null;
  const spend = realSpend(snapshot);
  const use = (kcal: number) => {
    try {
      setProjection({ getDaily: spendToSave(kcal) });
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };
  return (
    <Card title="Seu gasto real" help="As fórmulas dão uma média de pessoas parecidas com você. Aqui a conta usa o seu corpo: se você comeu 2.000 kcal por dia e perdeu peso, gastou mais que isso. Ela supõe que você registrou tudo o que comeu; o que ficou de fora faz o gasto parecer menor.">
      {spend.status === 'ready' ? (
        <>
          <Text style={styles.big}>{formatNumber(spend.kcal)} <Text style={styles.unit}>kcal por dia</Text></Text>
          <Muted>Estimativa. O valor deve estar entre {formatNumber(spend.low)} e {formatNumber(spend.high)}.</Muted>
          {current !== null && spendToSave(spend.kcal) !== current ? (
            <ConfirmButton label="Usar este gasto na meta" confirm={`Usar ${formatNumber(spend.kcal)} kcal`} onConfirm={() => use(spend.kcal)}
              explanation={`Hoje a sua meta usa ${formatNumber(current)} kcal. A previsão muda; a sua dieta continua igual.`} />
          ) : null}
          <Alert>{error}</Alert>
          <More label="Ver a conta">
            <Row label="Você comeu por dia" detail={`Média de ${spend.fullDays} dias completos, de ${spend.days}`} value={`${formatNumber(spend.intake)} kcal`} />
            <Row label="Seu peso mudou" detail={`De ${formatDate(spend.from)} a ${formatDate(spend.to)}`} value={`${spend.weekly < 0 ? '−' : '+'}${formatNumber(Math.abs(spend.weekly), 2)} kg por semana`} />
            <Muted>Cada quilo de peso vale cerca de 7.700 kcal.</Muted>
          </More>
        </>
      ) : spend.status === 'collecting' ? (
        <>
          <Muted>Com algumas semanas de registro, o app calcula quanto o seu corpo gasta de verdade. Falta completar:</Muted>
          <Row label="Pesos anotados" detail="Nas últimas 4 semanas" value={`${Math.min(spend.weights, SPEND_RULES.weights)} de ${SPEND_RULES.weights}`} />
          <Row label="Dias entre o primeiro e o último peso" value={`${Math.min(spend.span, SPEND_RULES.span)} de ${SPEND_RULES.span}`} />
          <Row label="Dias com a comida toda registrada" detail="Use “Concluir o dia” em Hoje" value={`${Math.min(spend.fullDays, spend.neededDays)} de ${spend.neededDays}`} />
        </>
      ) : (
        <Muted>{spend.status === 'noisy' ? 'Seu peso ainda oscila muito para fechar a conta. Continue anotando, de manhã e antes de comer.' : 'A conta deu um valor que não é possível para uma pessoa. Quase sempre falta registrar comida ou há um peso errado.'}</Muted>
      )}
    </Card>
  );
}

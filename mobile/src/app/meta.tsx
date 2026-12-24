import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Choice, TextField } from '@/components/form';
import { SpendCard } from '@/components/spend-card';
import { TrendChart } from '@/components/trend-chart';
import { Alert, Button, Card, formatNumber, More, Muted, Row, Screen, StateCard, useStyles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate, localDateKey, type OrbeSnapshot } from '@/domain/orbe-state';
import { lowDietWarning, missingBasis, missingReason, project, readSpend, TARGETS, unsafeTarget, type Projection, type SpendSource } from '@/domain/projection';

const close = () => (router.canGoBack() ? router.back() : router.replace('/evolucao'));
const kg = (value: number, digits = 1) => `${formatNumber(value, digits)} kg`;
const SOURCES: Record<SpendSource, string> = {
  assessment: 'Calculado na sua avaliação mais recente', typed: 'Valor que você informou', missing: 'Sua avaliação mais recente não calculou o gasto. Informe aqui se você souber',
};

export default function GoalScreen() {
  return (
    <Screen title="Sua meta" subtitle="Quanto falta para chegar lá" onBack={close}>
      <WithSnapshot>
        {(snapshot) => {
          const goal = project(snapshot);
          const warning = lowDietWarning(snapshot);
          return (
            <>
              {goal ? <Goal key={goal.spend} goal={goal} snapshot={snapshot} />
                : unsafeTarget(snapshot) ? <StateCard text={missingBasis(snapshot)} />
                : <StateCard text={missingBasis(snapshot)} action="Nova avaliação" onPress={() => router.push('/avaliar')} />}
              {!goal && warning ? <Card><Alert>{warning}</Alert></Card> : null}
              <SpendCard snapshot={snapshot} current={goal?.spend ?? null} />
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}

function Goal({ goal, snapshot }: { goal: Projection; snapshot: OrbeSnapshot }) {
  const styles = useStyles();
  const { setProjection } = useOrbe();
  const [spend, setSpend] = useState(goal.spend === null ? '' : String(Math.round(goal.spend)));
  const [error, setError] = useState<string | null>(null);
  const measured = snapshot.measurements[0]?.get;
  const attempt = (action: () => void) => {
    try {
      action();
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };
  const saveSpend = (value: string) => attempt(() => { setProjection({ getDaily: readSpend(value) }); setSpend(value); });
  return (
    <>
      <Card title="Previsão" help="O corpo não perde peso em linha reta, e a conta supõe que você mantém a massa magra: músculos, ossos, órgãos e água.">
        <View>
          <Text style={styles.big}>{goal.fatToLose <= 0 ? 'Meta atingida' : goal.date ? formatDate(localDateKey(goal.date)) : 'Sem previsão'}</Text>
          <Muted>
            {goal.fatToLose <= 0 ? 'Sua gordura já está na meta escolhida.'
              : missingReason(goal) ?? `Cerca de ${goal.weeks} ${goal.weeks === 1 ? 'semana' : 'semanas'}, se a dieta planejada for seguida.`}
          </Muted>
        </View>
        <Alert>{lowDietWarning(snapshot)}</Alert>
        <Muted>É uma estimativa, pela avaliação de {formatDate(goal.basis.date)}.</Muted>
        {goal.progress !== null ? <Row label="Caminho percorrido" detail="Desde a primeira avaliação com gordura" value={`${Math.round(goal.progress * 100)}%`} /> : null}
        {goal.curve.length > 1 ? <TrendChart points={goal.curve} unit="kg" label="Peso previsto" /> : null}
      </Card>
      <Card title="Mudar a meta" help="Gasto diário é a energia que seu corpo usa em um dia inteiro, contando o descanso e os exercícios.">
        <Choice required label="Gordura corporal desejada" options={TARGETS.map((value) => ({ value: String(value), label: `${formatNumber(value, value % 1 ? 1 : 0)}%` }))} value={String(goal.targetBf)} onChange={(value) => attempt(() => setProjection({ targetBf: Number(value) }))} />
        <TextField numeric label="Gasto diário (kcal)" value={spend} onChange={setSpend} />
        <Muted>{SOURCES[goal.spendSource]}.</Muted>
        {spend && spend !== String(Math.round(goal.spend ?? 0)) ? <Button label="Usar este gasto" onPress={() => saveSpend(spend)} /> : null}
        {measured && goal.spendSource === 'typed' && Math.round(measured) !== goal.spend ? <Button variant="quiet" label={`Usar o da avaliação: ${formatNumber(measured)} kcal`} onPress={() => saveSpend(String(Math.round(measured)))} /> : null}
        <Alert>{error}</Alert>
        <SyncStatus />
      </Card>
      <Card>
        <More label="Ver a conta passo a passo">
          <Muted>Comer menos do que você gasta faz o corpo usar a gordura guardada. O nome disso é déficit calórico.</Muted>
          <Row label="Você gasta por dia" value={goal.spend === null ? '—' : `${formatNumber(goal.spend)} kcal`} />
          <Row label="Sua dieta tem por dia" detail="Média dos sete dias" value={goal.planned === null ? '—' : `${formatNumber(goal.planned)} kcal`} />
          {goal.dailyDeficit !== null ? <Row label={goal.dailyDeficit >= 0 ? 'Você come a menos, por dia' : 'Você come a mais, por dia'} detail={`${formatNumber(Math.abs(goal.dailyDeficit) * 7)} kcal por semana`} value={`${formatNumber(Math.abs(goal.dailyDeficit))} kcal`} /> : null}
          <Row label="Perda prevista por semana" detail="1 kg de gordura vale cerca de 7.700 kcal" value={goal.dailyDeficit === null ? '—' : kg(goal.weeklyLoss, 2)} />
          <Row label="Peso e gordura de partida" detail={`Avaliação de ${formatDate(goal.basis.date)}`} value={`${kg(goal.basis.weight)} · ${formatNumber(goal.basis.bodyFat, 1)}%`} />
          <Row label="Massa magra" value={kg(goal.leanMass)} />
          <Row label="Massa de gordura" value={kg(goal.fatMass)} />
          <Row label="Peso na meta" value={kg(goal.targetWeight)} />
        </More>
      </Card>
    </>
  );
}

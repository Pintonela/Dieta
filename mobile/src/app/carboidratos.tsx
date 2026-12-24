import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { Choice } from '@/components/form';
import { Page } from '@/components/nutri-brain';
import { Alert, Button, Card, ConfirmButton, formatNumber, LinkButton, MacroRow, More, Muted, Row, Screen, StateCard, useStyles, SyncStatus, WithSnapshot } from '@/components/ui';
import { WeekBars } from '@/components/week-bars';
import { useOrbe } from '@/data/orbe-provider';
import { canDistribute, planCarbWeek, suggestLoads, type CarbWeek, type Load, type WeekLoads } from '@/domain/carb-week';
import { dayIdOf, DAYS, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));
const LOADS: { value: Load; label: string }[] = [{ value: 'heavy', label: 'Pesado' }, { value: 'light', label: 'Leve' }, { value: 'rest', label: 'Descanso' }];
const TITLE = 'Dieta conforme o treino';
/** Só completa os dias que não entram na conta. */
const REST = Object.fromEntries(DAYS.map(({ id }) => [id, 'rest'])) as WeekLoads;

export default function CarbWeekScreen() {
  const { loading, snapshot, training, refreshTraining } = useOrbe();
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));
  // A sugestão muda quando os treinos chegam; as escolhas da pessoa ficam.
  if (!loading && snapshot?.source === 'cloud' && snapshot.plan) return <WeekForm snapshot={snapshot} suggestion={suggestLoads(snapshot, training)} />;
  return (
    <Screen title={TITLE} onBack={close}>
      <WithSnapshot>
        {() => <StateCard text="Atualize os dados da nuvem em Mais para mudar a dieta." action="Voltar" onPress={close} />}
      </WithSnapshot>
    </Screen>
  );
}

function WeekForm({ snapshot, suggestion }: { snapshot: OrbeSnapshot; suggestion: ReturnType<typeof suggestLoads> }) {
  const { applyDiet, revertDay } = useOrbe();
  const [edits, setEdits] = useState<Partial<WeekLoads>>({});
  const [preview, setPreview] = useState<CarbWeek | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const loads: Partial<WeekLoads> = { ...suggestion?.loads, ...edits };
  const covered = DAYS.filter(({ id }) => canDistribute(snapshot.plan?.meals[id]));
  const unanswered = covered.filter(({ id }) => !loads[id]);
  // Dia que não precisou mudar não tem versão anterior: a volta vale para os outros.
  const undoable = covered.filter(({ id }) => snapshot.plan?.revertible.includes(id));
  const attempt = (action: () => void) => {
    try {
      action();
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível calcular a semana.');
    }
  };

  if (done) {
    return (
      <Screen key="pronto" title={done} onBack={close} footer={<Button label="Ver minha semana" onPress={() => router.replace('/planejar')} />}>
        <Card><SyncStatus /><Muted>Confira os alimentos de cada dia na aba Dieta.</Muted></Card>
      </Screen>
    );
  }
  const health = <Muted>Se você tem diabetes ou usa remédio para a glicose, fale com seu médico antes de mudar os carboidratos.</Muted>;
  if (preview) {
    // Só os dias em que alguma quantidade muda são gravados.
    const changes = preview.days.filter(({ foods }) => foods.length).map(({ change }) => change);
    const change = () => { setPreview(null); setError(null); };
    return (
      <Page key="previa" title="Como a semana fica" onBack={change}
        footer={
          <>
            <Alert>{error}</Alert>
            <Button label={changes.length ? `Aplicar em ${changes.length} ${changes.length === 1 ? 'dia' : 'dias'}` : 'Aplicar'} onPress={() => attempt(() => {
              if (!changes.length) throw new Error('Nenhuma quantidade precisa mudar.');
              applyDiet(...changes);
              setDone('Dieta da semana ajustada');
            })} />
            <LinkButton label="Mudar os dias" onPress={change} />
          </>
        }>
        <Preview preview={preview} />
        {health}
        <Muted>Depois de aplicar, você pode voltar à dieta anterior por aqui ou na aba Dieta.</Muted>
      </Page>
    );
  }
  return (
    <Screen key="dias" title={TITLE} subtitle="Mais arroz, pão e massa nos dias de treino pesado" onBack={close}
      footer={
        <>
          <Alert>{error}</Alert>
          <Button label="Ver como a semana fica" onPress={() => attempt(() => {
            if (unanswered.length) throw new Error(`Falta responder: ${unanswered.map(({ name }) => name.toLowerCase()).join(', ')}.`);
            setPreview(planCarbWeek(snapshot, { ...REST, ...loads }));
          })} />
        </>
      }>
      <Card title="Como é o treino de cada dia?" help="O total de calorias da semana continua quase igual. Parte dos carboidratos sai do descanso e vai para os dias pesados. Só mudam alimentos como arroz, pão, aveia e batata; o resto da dieta fica como está. É um ajuste fino: para o resultado, o total da semana pesa mais do que a distribuição.">
        <Muted>{suggestion ? `Já marcado para você conferir. ${suggestion.from}` : 'Não sei em quais dias você treina: responda em cada dia.'}</Muted>
        {covered.map(({ id, name }) => (
          <Choice key={id} required label={name} options={LOADS} value={loads[id] ?? ''} onChange={(value) => { setEdits({ ...edits, [id]: value as Load }); setError(null); }} />
        ))}
        {covered.length < DAYS.length ? <Muted>Dias sem dieta ou com refeição livre não entram na conta.</Muted> : null}
      </Card>
      {health}
      <Muted>Nada muda até você aplicar.</Muted>
      {undoable.length ? (
        <More label="Desfazer a última mudança">
          <ConfirmButton label="Voltar à dieta anterior" explanation={`${undoable.map(({ name }) => name).join(', ')}: ${undoable.length === 1 ? 'volta' : 'voltam'} a ser como antes da última mudança de dieta de cada dia, mesmo que ela não tenha sido feita aqui. As quantidades de agora não ficam guardadas.`} confirm="Voltar à anterior"
            onConfirm={() => attempt(() => { revertDay(...undoable.map(({ id }) => id)); setDone('Voltando à dieta anterior'); })} />
        </More>
      ) : null}
    </Screen>
  );
}

function Preview({ preview: { days, before, after, swing } }: { preview: CarbWeek }) {
  const styles = useStyles();
  const [selected, setSelected] = useState<DayId>(days[0].day);
  const entry = days.find(({ day }) => day === selected);
  const gap = (after - before) / before;
  return (
    <>
      <Card>
        <View>
          <Text style={styles.big}>{formatNumber(after / days.length)} <Text style={styles.unit}>kcal por dia, em média</Text></Text>
          <Muted>Hoje a média é de {formatNumber(before / days.length)} kcal.</Muted>
        </View>
        {Math.abs(gap) > 0.03 ? <Muted>O total da semana {gap > 0 ? 'sobe' : 'cai'} {formatNumber(Math.abs(gap) * 100)}%, porque pão é contado por unidade e as porções têm limite.</Muted> : null}
        {swing < 0.25 ? <Muted>A diferença entre os dias foi reduzida para respeitar os limites de porção e o mínimo de energia que seu corpo gasta parado.</Muted> : null}
        <WeekBars values={Object.fromEntries(days.map(({ day, after: total }) => [day, total.kcal]))} selected={selected} today={dayIdOf()} onSelect={setSelected} />
        <Muted>Toque em um dia para ver os alimentos.</Muted>
      </Card>
      {entry ? (
        <Card title={`${DAYS.find(({ id }) => id === selected)?.name}: ${LOADS.find(({ value }) => value === entry.load)?.label.toLowerCase()}`}>
          <Row strong label="Carboidratos" detail={`Hoje ${formatNumber(entry.before.c)} g`} value={`${formatNumber(entry.after.c)} g`} />
          <MacroRow macros={{ kcal: entry.after.kcal, protein: entry.after.p, carbs: entry.after.c, fat: entry.after.g }} />
          {entry.foods.length ? entry.foods.map((food, index) => <Row key={index} label={food.name} detail={`${food.meal} · antes ${food.from}`} value={food.to} />) : <Muted>Nenhuma quantidade muda neste dia.</Muted>}
        </Card>
      ) : null}
    </>
  );
}

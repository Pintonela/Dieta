import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { Choice } from '@/components/form';
import { Alert, Button, Card, ConfirmButton, formatNumber, MacroRow, Muted, Row, Screen, styles, SyncStatus, WithSnapshot } from '@/components/ui';
import { WeekBars } from '@/components/week-bars';
import { useOrbe } from '@/data/orbe-provider';
import { canDistribute, planCarbWeek, suggestLoads, type CarbWeek, type Load, type WeekLoads } from '@/domain/carb-week';
import { dayIdOf, DAYS, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));
const LOADS: { value: Load; label: string }[] = [{ value: 'heavy', label: 'Pesado' }, { value: 'light', label: 'Leve' }, { value: 'rest', label: 'Descanso' }];
const REST = Object.fromEntries(DAYS.map(({ id }) => [id, 'rest'])) as WeekLoads;

export default function CarbWeekScreen() {
  const { training, refreshTraining } = useOrbe();
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));
  return (
    <Screen title="Dieta conforme o treino" subtitle="Mais carboidratos quando você treina pesado" onBack={close}>
      <WithSnapshot>
        {(snapshot) => snapshot.source === 'cloud' && snapshot.plan
          // A sugestão muda quando os treinos chegam; as escolhas da pessoa ficam.
          ? <WeekForm snapshot={snapshot} suggestion={suggestLoads(snapshot, training)} />
          : <Card><Muted>Atualize os dados da nuvem em Mais para mudar a dieta.</Muted><Button variant="quiet" label="Voltar" onPress={close} /></Card>}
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
  const loads: WeekLoads = { ...(suggestion?.loads ?? REST), ...edits };
  const covered = DAYS.filter(({ id }) => canDistribute(snapshot.mealsByDay[id]));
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

  if (done) return <Card title={done}><SyncStatus /><Muted>Confira os alimentos de cada dia em Planejar.</Muted><Button label="Ver minha semana" onPress={() => router.replace('/planejar')} /></Card>;
  return (
    <>
      <Card title="Como funciona">
        <Muted>O total de calorias da semana continua quase igual. Parte dos carboidratos sai do descanso e vai para os dias pesados. Só mudam alimentos como arroz, pão, aveia e batata; o resto da dieta fica como está.</Muted>
        <Muted>É um ajuste fino: para o resultado, o total da semana pesa mais do que a distribuição.</Muted>
      </Card>
      <Card title="Seus dias">
        <Muted>{suggestion?.from ?? 'Não sei em quais dias você treina: marque abaixo.'} Mude o que não estiver certo.</Muted>
        {covered.map(({ id, name }) => (
          <Choice key={id} required label={name} options={LOADS} value={loads[id]} onChange={(value) => { setEdits({ ...edits, [id]: value as Load }); setPreview(null); setError(null); }} />
        ))}
        {covered.length < DAYS.length ? <Muted>Dias sem dieta ou com refeição livre não entram na conta.</Muted> : null}
      </Card>
      {preview ? <Preview preview={preview} /> : null}
      <Card>
        <Alert>{error}</Alert>
        {preview ? (
          <Button label={`Aplicar em ${preview.days.length} dias`} onPress={() => attempt(() => {
            const changes = preview.days.filter(({ foods }) => foods.length).map(({ change }) => change);
            if (!changes.length) throw new Error('Nenhuma quantidade precisa mudar.');
            applyDiet(...changes);
            setDone('Dieta da semana ajustada');
          })} />
        ) : <Button label="Ver como a semana fica" onPress={() => attempt(() => setPreview(planCarbWeek(snapshot, loads)))} />}
        {!preview && undoable.length ? (
          <ConfirmButton label="Voltar à dieta anterior" explanation={`${undoable.map(({ name }) => name).join(', ')}: ${undoable.length === 1 ? 'volta' : 'voltam'} a ser como antes da última mudança de dieta de cada dia, mesmo que ela não tenha sido feita aqui. As quantidades de agora não ficam guardadas.`} confirm="Voltar à anterior"
            onConfirm={() => attempt(() => { revertDay(...undoable.map(({ id }) => id)); setDone('Voltando à dieta anterior'); })} />
        ) : null}
        <Button variant="quiet" label="Cancelar" onPress={close} />
        <Muted>{preview ? 'Depois de aplicar, você pode voltar à dieta anterior por aqui ou em Planejar.' : 'Nada muda até você aplicar.'}</Muted>
        <Muted>Se você tem diabetes ou usa remédio para a glicose, fale com seu médico antes de mudar os carboidratos.</Muted>
      </Card>
    </>
  );
}

function Preview({ preview: { days, before, after, swing } }: { preview: CarbWeek }) {
  const [selected, setSelected] = useState<DayId>(days[0].day);
  const entry = days.find(({ day }) => day === selected);
  const gap = (after - before) / before;
  return (
    <>
      <Card title="Como a semana fica">
        <View>
          <Text style={styles.big}>{formatNumber(after / days.length)} <Text style={styles.unit}>kcal por dia, em média</Text></Text>
          <Muted>Hoje a média é de {formatNumber(before / days.length)} kcal.</Muted>
        </View>
        {Math.abs(gap) > 0.03 ? <Muted>O total da semana {gap > 0 ? 'sobe' : 'cai'} {formatNumber(Math.abs(gap) * 100)}%, porque pão é contado por unidade e as porções têm limite.</Muted> : null}
        {swing < 0.25 ? <Muted>A diferença entre os dias foi reduzida para respeitar os limites de porção e o seu metabolismo basal.</Muted> : null}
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

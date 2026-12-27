import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { Choice, MultiChoice, TextField } from '@/components/form';
import { Alert, Button, Card, ConfirmButton, formatNumber, Muted, Row, Screen, StateCard, useStyles, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { hasUnknownFood } from '@/domain/free-meal';
import { DAYS, formatDate, localDateKey, sumMacros, type DayId, type TemplateSummary } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));
const dayOptions = DAYS.map(({ id, short }) => ({ value: id as string, label: short }));

const PARTS = [{ value: 'copy', label: 'Copiar este dia' }, { value: 'bring', label: 'Trazer de outro dia' }, { value: 'saved', label: 'Dietas salvas' }];
type Place = 'copy' | 'bring' | 'save' | 'list';

export default function TemplatesScreen() {
  const styles = useStyles();
  const { day, parte } = useLocalSearchParams<{ day: DayId; parte?: string }>();
  const { loading, snapshot, copyDay, saveTemplate, applyTemplate, deleteTemplate } = useOrbe();
  const [part, setPart] = useState(parte === 'bring' ? 'bring' : 'copy');
  const [from, setFrom] = useState('');
  const [days, setDays] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState('');
  // O erro aparece junto do botão que falhou.
  const [error, setError] = useState<{ place: Place; text: string } | null>(null);
  const dayName = DAYS.find((entry) => entry.id === day)?.name.toLowerCase() ?? 'este dia';
  const errorAt = (place: Place) => <Alert>{error?.place === place ? error.text : null}</Alert>;
  const attempt = (place: Place, action: () => void, leave = true) => {
    try {
      action();
      setError(null);
      if (leave) close();
    } catch (cause) {
      setError({ place, text: cause instanceof Error ? cause.message : 'Não foi possível concluir.' });
    }
  };
  const chosen = DAYS.filter(({ id }) => days.includes(id)).map((entry) => entry.name.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' e $1');
  const copying = !loading && part === 'copy' && Boolean(snapshot?.mealsByDay[day]?.length);
  const source = DAYS.find(({ id }) => id === from)?.name.toLowerCase();
  const bringing = !loading && part === 'bring' && Boolean(source);
  return (
    <Screen title="Copiar ou salvar" subtitle={`Dieta de ${dayName}`} onBack={close}
      footer={copying ? (
        <>
          {errorAt('copy')}
          {asking && days.length ? (
            <>
              <Text accessibilityRole="alert" style={styles.cardTitle}>Copiar a dieta de {dayName} para {chosen}?</Text>
              <Muted>A dieta que está {days.length === 1 ? 'nesse dia' : 'nesses dias'} será trocada.</Muted>
              <Button label="Sim, copiar" onPress={() => { setAsking(false); attempt('copy', () => copyDay(day, days as DayId[])); }} />
              <Button variant="quiet" label="Não" onPress={() => setAsking(false)} />
            </>
          ) : <Button disabled={!days.length} label={days.length ? `Copiar para ${days.length} ${days.length === 1 ? 'dia' : 'dias'}` : 'Escolha os dias'} onPress={() => setAsking(true)} />}
        </>
      ) : bringing ? (
        <>
          {errorAt('bring')}
          <Text style={styles.cardTitle}>Usar a dieta de {source} em {dayName}?</Text>
          <Button label="Sim, usar" onPress={() => attempt('bring', () => copyDay(from as DayId, [day]))} />
        </>
      ) : undefined}>
      <WithSnapshot>
        {({ plan, mealsByDay }) => (
          <>
            <Choice required label="O que você quer fazer?" options={PARTS} value={part} onChange={(value) => { setPart(value); setError(null); setAsking(false); }} />
            {part === 'copy' ? copying ? (
              <Card title={`Copiar ${dayName} para`}>
                <MultiChoice label="Escolha um ou mais dias" options={dayOptions.filter(({ value }) => value !== day)} values={days} onChange={(value) => { setDays(value); setAsking(false); }} />
                <Muted>A dieta e a meta desses dias são trocadas, e as marcações de consumo deles são apagadas. Dá para voltar na aba Dieta.</Muted>
              </Card>
            ) : <StateCard text="Não há dieta neste dia para copiar." /> : part === 'bring' ? (
              DAYS.some(({ id }) => id !== day && mealsByDay[id]?.length) ? (
                <Card title={`Trazer para ${dayName}`}>
                  {DAYS.filter(({ id }) => id !== day && mealsByDay[id]?.length).map(({ id, name: label }) => (
                    <Row key={id} strong={id === from} label={`${id === from ? '✓ ' : ''}${label}`} detail={mealsByDay[id]!.map(({ title }) => title).join(', ')} value={hasUnknownFood(mealsByDay[id]) ? '— kcal' : `${formatNumber(sumMacros(mealsByDay[id]!.flatMap(({ items }) => items)).kcal)} kcal`} hint="Escolhe este dia" onPress={() => { setFrom(id); setError(null); }} />
                  ))}
                  <Muted>Vale para {dayName} em todas as semanas. A dieta e a meta desse dia são trocadas, e o que já foi marcado nele é apagado. Dá para voltar na aba Dieta.</Muted>
                </Card>
              ) : <StateCard text="Nenhum outro dia tem dieta para trazer." />
            ) : (
              <>
                {plan?.templates.length ? (
                  <Card title="Toque em uma dieta para usar">
                    {errorAt('list')}
                    {plan.templates.map((template) => (
                      <Template key={template.id} template={template} day={day}
                        onApply={(targets) => attempt('list', () => applyTemplate(template.id, targets))} onDelete={() => attempt('list', () => deleteTemplate(template.id), false)} />
                    ))}
                  </Card>
                ) : <StateCard text="Nenhuma dieta salva ainda. As que você salvar aqui ou no site aparecem nesta lista." />}
                <Card title={`Salvar a dieta de ${dayName}`}>
                  <TextField label="Dê um nome" maxLength={60} value={name} onChange={setName} />
                  {errorAt('save')}
                  <Button variant={plan?.templates.length ? 'quiet' : 'primary'} label="Salvar" onPress={() => attempt('save', () => { saveTemplate(name, day); setName(''); }, false)} />
                </Card>
              </>
            )}
            <SyncStatus />
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}

function Template({ template, day, onApply, onDelete }: { template: TemplateSummary; day: DayId; onApply: (days: DayId[]) => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<string[]>([day]);
  const created = new Date(template.createdAt);
  return (
    <>
      <Row
        label={template.name}
        detail={`${Number.isFinite(created.getTime()) ? `${formatDate(localDateKey(created))} · ` : ''}Proteína ${formatNumber(template.p)} g · Carboidratos ${formatNumber(template.c)} g · Gorduras ${formatNumber(template.g)} g`}
        value={`${formatNumber(template.kcal)} kcal`}
        hint={open ? 'Fecha as opções' : 'Abre as opções'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <>
          <MultiChoice label="Em quais dias?" options={dayOptions} values={days} onChange={setDays} />
          {days.length ? <ConfirmButton label="Usar esta dieta" confirm="Trocar a dieta" explanation="A dieta e as marcações dos dias escolhidos dão lugar a esta. Dá para voltar na aba Dieta." onConfirm={() => onApply(days as DayId[])} /> : null}
          <ConfirmButton label="Excluir" explanation="A dieta salva sai do app e do site. As dietas dos dias não mudam." confirm="Excluir de vez" onConfirm={onDelete} />
        </>
      ) : null}
    </>
  );
}

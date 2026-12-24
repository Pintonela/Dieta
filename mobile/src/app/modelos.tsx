import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { MultiChoice, TextField } from '@/components/form';
import { Alert, Button, Card, ConfirmButton, formatNumber, Muted, Row, Screen, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { DAYS, formatDate, localDateKey, type DayId, type TemplateSummary } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/planejar'));
const dayOptions = DAYS.map(({ id, short }) => ({ value: id as string, label: short }));

export default function TemplatesScreen() {
  const { day } = useLocalSearchParams<{ day: DayId }>();
  const { copyDay, saveTemplate, applyTemplate, deleteTemplate } = useOrbe();
  const [days, setDays] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dayName = DAYS.find((entry) => entry.id === day)?.name.toLowerCase() ?? 'este dia';
  const attempt = (action: () => void, leave = true) => {
    try {
      action();
      setError(null);
      if (leave) close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir.');
    }
  };
  return (
    <Screen title="Copiar e modelos" subtitle={`A partir de ${dayName}`} onBack={close}>
      <WithSnapshot>
        {(snapshot) => (
          <>
            <Card title={`Copiar ${dayName} para`}>
              {snapshot.mealsByDay[day]?.length ? (
                <>
                  <MultiChoice label="Escolha um ou mais dias" options={dayOptions.filter(({ value }) => value !== day)} values={days} onChange={setDays} />
                  <Muted>A dieta desses dias é substituída, com a meta. As marcações de consumo deles são apagadas. Dá para voltar em Planejar.</Muted>
                  {days.length ? <Button label={`Copiar para ${days.length} ${days.length === 1 ? 'dia' : 'dias'}`} onPress={() => attempt(() => copyDay(day, days as DayId[]))} /> : null}
                </>
              ) : <Muted>Não há dieta neste dia para copiar.</Muted>}
            </Card>
            <Card title="Guardar como modelo">
              <TextField label="Nome" maxLength={60} value={name} onChange={setName} />
              <Button variant="quiet" label={`Salvar a dieta de ${dayName}`} onPress={() => attempt(() => { saveTemplate(name, day); setName(''); }, false)} />
              <Alert>{error}</Alert>
              <SyncStatus />
            </Card>
            <Card title="Modelos salvos">
              {snapshot.plan?.templates.length
                ? snapshot.plan.templates.map((template) => (
                  <Template key={template.id} template={template} day={day}
                    onApply={(targets) => attempt(() => applyTemplate(template.id, targets))} onDelete={() => attempt(() => deleteTemplate(template.id), false)} />
                ))
                : <Muted>Nenhum modelo ainda. Os que você salvar aqui ou no site aparecem nesta lista.</Muted>}
            </Card>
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
        detail={`${Number.isFinite(created.getTime()) ? `${formatDate(localDateKey(created))} · ` : ''}P ${formatNumber(template.p)} · C ${formatNumber(template.c)} · G ${formatNumber(template.g)}`}
        value={`${formatNumber(template.kcal)} kcal`}
        hint={open ? 'Fecha as opções' : 'Abre as opções'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <>
          <MultiChoice label="Usar em" options={dayOptions} values={days} onChange={setDays} />
          {days.length ? <ConfirmButton label="Usar este modelo" confirm="Trocar a dieta" explanation="A dieta e as marcações dos dias escolhidos dão lugar ao modelo. Dá para voltar em Planejar." onConfirm={() => onApply(days as DayId[])} /> : null}
          <ConfirmButton label="Excluir modelo" explanation="O modelo sai do app e do site. As dietas dos dias não mudam." confirm="Excluir de vez" onConfirm={onDelete} />
        </>
      ) : null}
    </>
  );
}

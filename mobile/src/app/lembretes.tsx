import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { Choice } from '@/components/form';
import { Alert, Button, Card, LinkButton, Muted, Screen, StateCard, WithSnapshot } from '@/components/ui';
import { askReminders, keepReminders, openReminderSettings, readReminders, remindersAllowed, remindersNeedHome, remindersSupported, syncReminders } from '@/data/reminders';
import { useSaved } from '@/data/use-saved';
import type { OrbeSnapshot } from '@/domain/orbe-state';
import { NO_REMINDERS, remindersFor, trainingDays, type ReminderSettings } from '@/domain/reminders';

const close = () => (router.canGoBack() ? router.back() : router.replace('/conta'));
const ON_OFF = [{ value: 'sim', label: 'Ligado' }, { value: '', label: 'Desligado' }];
const hours = (...list: string[]) => [...list.map((value) => ({ value, label: value })), { value: '', label: 'Desligado' }];

export default function RemindersScreen() {
  return (
    <Screen title="Lembretes" subtitle="Avisos neste aparelho, na hora certa" onBack={close}>
      {remindersSupported ? <WithSnapshot>{(snapshot) => <Settings snapshot={snapshot} />}</WithSnapshot>
        : remindersNeedHome ? <StateCard text="No iPhone, os lembretes funcionam com o Norbi na Tela de Início. Adicione, abra pelo ícone do Norbi e volte aqui." action="Ver como adicionar" onPress={() => router.push('/como-usar')} />
        : <StateCard text="Este navegador não consegue mostrar avisos." />}
      <LinkButton label="Voltar" onPress={close} />
    </Screen>
  );
}

function Settings({ snapshot }: { snapshot: OrbeSnapshot }) {
  const { plans } = useSaved();
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [issue, setIssue] = useState<'denied' | 'failed' | null>(null);
  const latest = useRef<ReminderSettings>(NO_REMINDERS);
  useEffect(() => {
    readReminders().then((saved) => { latest.current = saved; setSettings(saved); }, () => setSettings(NO_REMINDERS));
    // Bloquear os avisos no celular não desliga nada aqui: a tela precisa dizer.
    const look = () => {
      if (!Object.values(latest.current).some(Boolean)) return;
      remindersAllowed().then((allowed) => setIssue((now) => (allowed ? (now === 'denied' ? null : now) : 'denied')), () => {});
    };
    const first = setTimeout(look, 500);
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') look(); });
    return () => { clearTimeout(first); listener.remove(); };
  }, []);
  if (!settings) return <StateCard busy text="Abrindo os lembretes…" />;
  const change = async (part: Partial<ReminderSettings>) => {
    const next = { ...latest.current, ...part };
    try {
      setIssue(null);
      if (Object.values(part).some(Boolean) && !(await askReminders())) return setIssue('denied');
      latest.current = next;
      setSettings(next);
      await keepReminders(next);
      await syncReminders(remindersFor(next, snapshot, plans ?? []));
    } catch {
      setIssue('failed');
    }
  };
  const meals = remindersFor({ ...NO_REMINDERS, meals: true }, snapshot).length > 0;
  return (
    <>
      <Alert>{issue === 'denied' ? 'Os avisos do Norbi estão bloqueados neste aparelho. Ative as notificações dele nas configurações.' : issue === 'failed' ? 'Não consegui mudar o lembrete. Tente de novo.' : null}</Alert>
      {issue === 'denied' && openReminderSettings ? <Button label="Abrir configurações" onPress={openReminderSettings} /> : null}
      <Card title="Refeições">
        {meals ? <Muted>Nos horários da sua dieta. Se ela mudar, os avisos mudam junto.</Muted> : <Muted>A sua dieta ainda não tem horários.</Muted>}
        <Choice required paired label="Avisar?" options={ON_OFF} value={settings.meals ? 'sim' : ''} onChange={(value) => void change({ meals: value === 'sim' })} />
      </Card>
      <Card title="Água">
        <Muted>Às 10 h, 13 h, 16 h e 19 h.</Muted>
        <Choice required paired label="Avisar?" options={ON_OFF} value={settings.water ? 'sim' : ''} onChange={(value) => void change({ water: value === 'sim' })} />
      </Card>
      <Card title="Treino">
        <Muted>{trainingDays(snapshot, plans ?? []).length ? 'Só nos dias de treino da sua semana.' : 'Monte a sua semana em Treino ou faça a avaliação para o Norbi saber os seus dias.'}</Muted>
        <Choice required paired label="Que horas?" options={hours('07:00', '12:00', '17:00')} value={settings.training} onChange={(training) => void change({ training })} />
      </Card>
      <Card title="Diário">
        <Muted>Para anotar café, álcool e estresse antes de dormir.</Muted>
        <Choice required paired label="Que horas?" options={hours('20:00', '21:00', '22:00')} value={settings.diary} onChange={(diary) => void change({ diary })} />
      </Card>
      <Card title="Conversa de domingo">
        <Muted>Aos domingos, às 18 h: um resumo da semana e uma ideia para a próxima.</Muted>
        <Choice required paired label="Avisar?" options={ON_OFF} value={settings.sunday ? 'sim' : ''} onChange={(value) => void change({ sunday: value === 'sim' })} />
      </Card>
      <Muted>O celular pode atrasar o aviso alguns minutos para poupar bateria.</Muted>
    </>
  );
}

import { router } from 'expo-router';
import { useEffect } from 'react';

import { useOrbe } from '@/data/orbe-provider';
import { onReminderTap, readReminders, remindersSupported, syncReminders } from '@/data/reminders';
import { remindersFor } from '@/domain/reminders';

/** Mantém os avisos iguais à dieta e aos dias de treino de agora. Sem conta no aparelho, não sobra nenhum. */
export function ReminderSync() {
  const { snapshot, loading } = useOrbe();
  useEffect(() => {
    if (!remindersSupported || loading) return;
    void readReminders().then((settings) => syncReminders(remindersFor(settings, snapshot))).catch(() => {});
  }, [snapshot, loading]);
  useEffect(() => (remindersSupported && !loading ? onReminderTap((url) => router.navigate(url as '/')) : undefined), [loading]);
  return null;
}

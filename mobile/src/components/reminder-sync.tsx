import { router } from 'expo-router';
import { useEffect } from 'react';

import { useOrbe } from '@/data/orbe-provider';
import { onReminderTap, readReminders, remindersSupported, syncReminders } from '@/data/reminders';
import { readPlans } from '@/data/snapshot-storage';
import { onSavedChange } from '@/data/use-saved';
import { remindersFor } from '@/domain/reminders';
import { parseSaved, plansOf } from '@/domain/saved-items';

/** Mantém os avisos iguais à dieta e aos dias de treino de agora. Sem conta no aparelho, não sobra nenhum. */
export function ReminderSync() {
  const { snapshot, loading } = useOrbe();
  useEffect(() => {
    if (!remindersSupported || loading) return;
    let active = true;
    const sync = () => {
      Promise.all([readReminders(), readPlans().catch(() => null)])
        .then(([settings, saved]) => (active ? syncReminders(remindersFor(settings, snapshot, plansOf(parseSaved(saved)))) : undefined)).catch(() => {});
    };
    sync();
    const stop = onSavedChange(sync);
    return () => { active = false; stop(); };
  }, [snapshot, loading]);
  useEffect(() => (remindersSupported && !loading ? onReminderTap((url) => router.navigate(url as '/')) : undefined), [loading]);
  return null;
}

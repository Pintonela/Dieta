import { parseReminders, type Reminder, type ReminderSettings } from '@/domain/reminders';

/** O navegador não avisa com o Norbi fechado. No teste local, `localStorage['teste-lembretes'] = '1'` mostra a tela sem avisar de verdade. */
export const remindersSupported = typeof __DEV__ !== 'undefined' && __DEV__ && typeof localStorage !== 'undefined' && localStorage.getItem('teste-lembretes') !== null;
const KEY = 'orbe-lembretes';
export const readReminders = async (): Promise<ReminderSettings> => parseReminders(localStorage.getItem(KEY));
export const keepReminders = async (settings: ReminderSettings) => localStorage.setItem(KEY, JSON.stringify(settings));
export const askReminders = async () => true;
export const openReminderSettings = () => {};
export const syncReminders = async (_list: Reminder[]) => {};
export const onReminderTap = (_open: (url: string) => void) => () => {};

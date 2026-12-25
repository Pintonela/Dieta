import type * as ExpoNotifications from 'expo-notifications';
import { File, Paths } from 'expo-file-system';
import { Linking, Platform } from 'react-native';

import { parseReminders, REMINDER_URLS, type Reminder, type ReminderSettings } from '@/domain/reminders';

export const remindersSupported = Platform.OS === 'android';
const CHANNEL = 'lembretes';
const file = () => new File(Paths.document, 'orbe-lembretes.json');
// Só carrega quando é usada: no Expo Go, a biblioteca avisa que faltam as mensagens pela internet, que o Norbi não usa.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const library = () => require('expo-notifications') as typeof ExpoNotifications;

export async function readReminders(): Promise<ReminderSettings> {
  const target = file();
  return parseReminders(target.exists ? await target.text() : null);
}
export async function keepReminders(settings: ReminderSettings) {
  const target = file();
  if (!target.exists) target.create();
  await target.write(JSON.stringify(settings));
}

export async function askReminders(): Promise<boolean> {
  // No Android 13 em diante, o pedido só aparece depois de existir um canal.
  await library().setNotificationChannelAsync(CHANNEL, { name: 'Lembretes', importance: library().AndroidImportance.DEFAULT });
  return (await library().requestPermissionsAsync()).granted;
}
export const openReminderSettings = () => { void Linking.openSettings(); };

let last: string | null = null;
let queue: Promise<void> = Promise.resolve();
/** Troca todos os avisos pelos da lista. Um de cada vez, para uma troca não atravessar a outra. */
export function syncReminders(list: Reminder[]): Promise<void> {
  const run = queue.then(async () => {
    const key = JSON.stringify(list);
    if (key === last) return;
    const { cancelAllScheduledNotificationsAsync, scheduleNotificationAsync, setNotificationChannelAsync, AndroidImportance, SchedulableTriggerInputTypes: Types } = library();
    last = null;
    await cancelAllScheduledNotificationsAsync();
    if (list.length) await setNotificationChannelAsync(CHANNEL, { name: 'Lembretes', importance: AndroidImportance.DEFAULT });
    for (const { hour, minute, weekday, title, body, url } of list) {
      await scheduleNotificationAsync({
        content: { title, body, data: { url } },
        trigger: weekday ? { type: Types.WEEKLY, weekday, hour, minute, channelId: CHANNEL } : { type: Types.DAILY, hour, minute, channelId: CHANNEL },
      });
    }
    last = key;
  });
  queue = run.catch(() => {});
  return run;
}

/** Leva à tela do aviso tocado, também quando o toque abriu o app. */
export function onReminderTap(open: (url: string) => void): () => void {
  const { addNotificationResponseReceivedListener, clearLastNotificationResponse, getLastNotificationResponse, setNotificationHandler } = library();
  setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
  const handle = (response: ExpoNotifications.NotificationResponse | null) => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url !== 'string' || !REMINDER_URLS.includes(url)) return;
    clearLastNotificationResponse();
    open(url);
  };
  handle(getLastNotificationResponse());
  const listener = addNotificationResponseReceivedListener(handle);
  return () => listener.remove();
}

import { WEB_CLOUD } from '@/data/cloud';
import { versionOf } from '@/domain/how-to';
import { parseReminders, REMINDER_URLS, slotsOf, type Reminder, type ReminderSettings } from '@/domain/reminders';

const inBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';
/** No teste local, `localStorage['teste-lembretes'] = '1'` mostra a tela sem avisar de verdade. */
const pretend = inBrowser && typeof __DEV__ !== 'undefined' && __DEV__ && localStorage.getItem('teste-lembretes') !== null;
const able = inBrowser && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const remindersSupported = pretend || able;
/** O iPhone só oferece avisos ao Norbi aberto pela Tela de Início. */
export const remindersNeedHome = inBrowser && !remindersSupported && versionOf('web', navigator.userAgent, navigator.maxTouchPoints) === 'iphone';

const KEY = 'orbe-lembretes';
/** O que o servidor já sabe deste aparelho: sem mudança, nada é enviado de novo. */
const SENT_KEY = 'norbi-avisos-enviados';
/** Depois de um mês, confirma com o servidor mesmo sem mudança. */
const FRESH_MS = 30 * 86_400_000;
export const readReminders = async (): Promise<ReminderSettings> => parseReminders(localStorage.getItem(KEY));
export const keepReminders = async (settings: ReminderSettings) => localStorage.setItem(KEY, JSON.stringify(settings));
export const askReminders = async () => pretend || (await Notification.requestPermission()) === 'granted';
/** Sem perguntar: a pessoa pode ter bloqueado os avisos depois de ligar. */
export const remindersAllowed = async () => pretend || (able && Notification.permission === 'granted');
/** O navegador não abre as próprias configurações a pedido de uma página. */
export const openReminderSettings: (() => void) | null = null;

async function call<T>(path: string, value?: unknown): Promise<T> {
  const response = await fetch(WEB_CLOUD + path, { credentials: 'same-origin', redirect: 'manual', cache: 'no-store',
    ...(value ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) } : {}) });
  if (!response.ok) throw new Error('avisos');
  return await response.json() as T;
}
const bytesOf = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

async function subscribe(registration: ServiceWorkerRegistration) {
  const { key } = await call<{ key: string | null }>('/api/push');
  if (!key) throw new Error('avisos');
  const options = { userVisibleOnly: true, applicationServerKey: bytesOf(key) };
  const old = await registration.pushManager.getSubscription();
  const same = old?.options.applicationServerKey && new Uint8Array(old.options.applicationServerKey).join() === options.applicationServerKey.join();
  if (old && same) return old;
  await old?.unsubscribe();
  return registration.pushManager.subscribe(options);
}

async function turnOff() {
  localStorage.removeItem(SENT_KEY);
  await caches.delete('norbi-avisos');
  const registration = await navigator.serviceWorker.getRegistration('/');
  const old = await registration?.pushManager.getSubscription();
  if (!old) return;
  // Sem sessão o servidor não responde, mas cancelar aqui já basta: ele descobre no próximo envio e apaga.
  await call('/api/push/remove', { endpoint: old.endpoint }).catch(() => {});
  await old.unsubscribe();
}

let queue: Promise<void> = Promise.resolve();
/** Deixa o aparelho e o servidor com os horários de agora. Um de cada vez, para uma troca não atravessar a outra. */
export function syncReminders(list: Reminder[]): Promise<void> {
  if (!able || pretend) return Promise.resolve();
  const run = queue.then(async () => {
    if (!list.length) return turnOff();
    if (Notification.permission !== 'granted') return;
    const slots = slotsOf(list);
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const text = JSON.stringify([zone, slots]);
    const sent = JSON.parse(localStorage.getItem(SENT_KEY) ?? 'null') as { text: string; endpoint: string; at: number } | null;
    await navigator.serviceWorker.register('/avisos.js', { scope: '/' });
    const registration = await navigator.serviceWorker.ready;
    const current = await registration.pushManager.getSubscription();
    if (current && sent?.text === text && sent.endpoint === current.endpoint && Date.now() - sent.at < FRESH_MS) return;
    await (await caches.open('norbi-avisos')).put('/avisos.json', new Response(JSON.stringify(slots)));
    const { endpoint } = await subscribe(registration);
    await call('/api/push/save', { endpoint, zone, times: [...new Set(slots.map(({ at }) => at))] });
    localStorage.setItem(SENT_KEY, JSON.stringify({ text, endpoint, at: Date.now() }));
  });
  queue = run.catch(() => {});
  return run;
}

/** Com o Norbi aberto, o toque no aviso leva à tela dele. Fechado, o próprio aviso já abre no lugar certo. */
export function onReminderTap(open: (url: string) => void) {
  if (!able) return () => {};
  const listen = ({ data }: MessageEvent) => {
    if (data?.norbi === 'aviso' && REMINDER_URLS.includes(data.url)) open(data.url);
  };
  navigator.serviceWorker.addEventListener('message', listen);
  return () => navigator.serviceWorker.removeEventListener('message', listen);
}

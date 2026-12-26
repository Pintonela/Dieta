import { requireOptionalNativeModule } from 'expo';
import type * as ExpoNotifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { restClock } from '@/domain/live-workout';

export const restNoticeSupported = Platform.OS === 'android';
/** O começo do nome separa estes avisos dos lembretes diários. */
export const REST_NOTICE = 'descanso-';
const OVER = `${REST_NOTICE}fim`;
const COUNTING = `${REST_NOTICE}contando`;
const CHANNEL = 'descanso';
const QUIET = 'descanso-contando';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const library = () => require('expo-notifications') as typeof ExpoNotifications;

/** A contagem que o próprio Android faz. Só existe no app instalado a partir da versão 1.4: antes dela, fica o aviso com a hora do fim. */
const counter = requireOptionalNativeModule<{ start: (until: number, title: string, body: string) => void; stop: () => void }>('Descanso');

const channels = async () => {
  const { setNotificationChannelAsync, AndroidImportance } = library();
  await setNotificationChannelAsync(CHANNEL, { name: 'Fim do descanso', importance: AndroidImportance.HIGH, vibrationPattern: [0, 500, 300, 500] });
  await setNotificationChannelAsync(QUIET, { name: 'Descanso em andamento', importance: AndroidImportance.LOW });
};
async function read() {
  const { granted, canAskAgain } = await library().getPermissionsAsync();
  return granted ? 'on' as const : canAskAgain ? 'ask' as const : 'off' as const;
}
async function request() {
  await channels();
  return (await library().requestPermissionsAsync()).granted;
}

/** `ask`: ainda dá para pedir. A pessoa que recusou muda isso nas configurações do celular. */
export function useRestNotice() {
  const [state, setState] = useState<'loading' | 'ask' | 'on' | 'off'>('loading');
  useEffect(() => { let active = true; read().catch(() => 'off' as const).then((next) => { if (active) setState(next); }); return () => { active = false; }; }, []);
  return { state, ask: () => { request().then((granted) => setState(granted ? 'on' : 'off'), () => setState('off')); } };
}

let queue: Promise<unknown> = Promise.resolve();
const inLine = (job: () => Promise<unknown>) => { queue = queue.then(job).catch(() => {}); };

/** Marca o aviso do fim e, com o app fora da tela, mostra até que horas vai o descanso. Devolve como desfazer. */
export function noticeRest(until: number): () => void {
  if (!restNoticeSupported) return () => {};
  const drop = async () => {
    counter?.stop();
    await library().cancelScheduledNotificationAsync(OVER);
    await library().dismissNotificationAsync(COUNTING);
  };
  inLine(async () => {
    if (until <= Date.now() || !(await library().getPermissionsAsync()).granted) return;
    await channels();
    counter?.start(until, 'Descanso', 'O Norbi avisa quando acabar.');
    await library().scheduleNotificationAsync({ identifier: OVER, content: { title: 'Descanso acabou!', body: 'Hora da próxima série.', sound: true }, trigger: { type: library().SchedulableTriggerInputTypes.DATE, date: until, channelId: CHANNEL } });
  });
  const listener = AppState.addEventListener('change', (state) => {
    if (state === 'active') return inLine(async () => { await library().dismissNotificationAsync(COUNTING); await library().dismissNotificationAsync(OVER); });
    if (counter || state !== 'background' || until <= Date.now()) return;
    inLine(async () => {
      if (!(await library().getPermissionsAsync()).granted) return;
      await library().scheduleNotificationAsync({ identifier: COUNTING, content: { title: `Descansando até ${restClock(until)}`, body: 'O Norbi avisa quando acabar.' }, trigger: { channelId: QUIET } });
    });
  });
  return () => { listener.remove(); inLine(drop); };
}
/** No celular, o aviso marcado já aparece sozinho. */
export const showRestOver = () => {};

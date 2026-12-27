import { useEffect, useState } from 'react';

import { versionOf } from '@/domain/how-to';

const able = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
/** O iPhone congela a página fora da tela: lá, o aviso não chegaria na hora, e o Norbi não promete. */
export const restNoticeSupported = able && versionOf('web', navigator.userAgent, navigator.maxTouchPoints) !== 'iphone';
const read = async () => (Notification.permission === 'granted' ? 'on' as const : Notification.permission === 'default' ? 'ask' as const : 'off' as const);
const request = async () => (await Notification.requestPermission()) === 'granted';

/** `ask`: ainda dá para pedir. A pessoa que recusou muda isso nas configurações do celular. */
export function useRestNotice() {
  const [state, setState] = useState<'loading' | 'ask' | 'on' | 'off'>('loading');
  useEffect(() => { let active = true; read().catch(() => 'off' as const).then((next) => { if (active) setState(next); }); return () => { active = false; }; }, []);
  return { state, ask: () => { request().then((granted) => setState(granted ? 'on' : 'off'), () => setState('off')); } };
}

export const noticeRest = (_until: number): (() => void) => () => {};
/** Com o Norbi em outra aba, o fim do descanso aparece como aviso do navegador. */
export function showRestOver() {
  if (!restNoticeSupported || !document.hidden || Notification.permission !== 'granted') return;
  navigator.serviceWorker.register('/avisos.js', { scope: '/' }).then(() => navigator.serviceWorker.ready)
    .then((registration) => registration.showNotification('Descanso acabou!', { body: 'Hora da próxima série.', icon: '/norbi-n-192.png', lang: 'pt-BR', tag: 'descanso', data: { url: '/' } })).catch(() => {});
}

/* Lembretes do Norbi no iPhone e no navegador. O aviso chega vazio: o texto está guardado neste aparelho. */
const WEEK = 7 * 1440;
const TICK = 5;
/** O servidor olha de cinco em cinco minutos: avisos da mesma janela chegam em um sinal só. */
function pick(slots, now) {
  const age = ({ at }) => (now - at + WEEK) % WEEK;
  const recent = slots.filter((slot) => age(slot) <= 45);
  if (!recent.length) return [];
  const window = ({ at }) => Math.ceil(at / TICK);
  const last = recent.reduce((best, slot) => (age(slot) < age(best) ? slot : best));
  return recent.filter((slot) => window(slot) === window(last));
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => event.waitUntil((async () => {
  const saved = await (await caches.open('norbi-avisos')).match('/avisos.json');
  const slots = saved ? await saved.json().catch(() => []) : [];
  const date = new Date();
  const found = pick(slots, date.getDay() * 1440 + date.getHours() * 60 + date.getMinutes());
  // O iPhone cancela os avisos de quem recebe um sinal e não mostra nada.
  const list = found.length ? found : [{ at: 0, title: 'Oi! É o Norbi', body: 'Toque para ver o seu dia.', url: '/' }];
  await Promise.all(list.map(({ title, body, url, at }) => self.registration.showNotification(title, { body, icon: '/norbi-n-192.png', badge: '/norbi-n-192.png', lang: 'pt-BR', tag: `${at}:${title}`, data: { url } })));
})()));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? '/';
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!open) return self.clients.openWindow(url);
    await open.focus();
    open.postMessage({ norbi: 'aviso', url });
  })());
});

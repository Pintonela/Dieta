import { router, usePathname } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';

import { TABS } from '@/components/tab-bar';

const PATHS = TABS.map(({ name }) => (name === 'index' ? '/' : `/${name}`));
const TIME = 260;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const nativeSwipe = false;

/** Fica fora do gesto quem já rola para os lados. */
function scrollsSideways(from: EventTarget | null, root: HTMLElement) {
  for (let node = from as HTMLElement | null; node && node !== root; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}

/**
 * Deslizar entre as abas no navegador. O paginador da biblioteca anima por JavaScript, com uma mola lenta, e só troca a tela no fim.
 * Aqui o dedo move a faixa direto, e o encaixe é uma transição do próprio navegador: continua lisa enquanto a tela nova é montada.
 */
export function TabSwipe({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const at = useRef(PATHS.indexOf(path));
  useEffect(() => { at.current = PATHS.indexOf(path); }, [path]);
  useEffect(() => {
    const box = root.current;
    if (!box) return;
    let drag: { x: number; y: number; moved: number; time: number; speed: number; last: number; on: boolean | null; sheet: HTMLElement } | null = null;
    const sheetOf = () => [...box.querySelectorAll<HTMLElement>('div')].slice(0, 12).find((node) => node.offsetWidth > box.offsetWidth * (TABS.length - 0.5));
    const place = (sheet: HTMLElement, x: number) => { sheet.style.transform = `translateX(${x}px)`; };
    const start = (event: TouchEvent) => {
      const [touch] = event.touches;
      const sheet = sheetOf();
      if (event.touches.length > 1 || at.current < 0 || !sheet || scrollsSideways(event.target, box)) { if (!drag?.on) drag = null; return; }
      sheet.style.willChange = 'transform';
      drag = { x: touch.clientX, y: touch.clientY, moved: 0, time: event.timeStamp, speed: 0, last: touch.clientX, on: null, sheet };
    };
    const move = (event: TouchEvent) => {
      if (!drag) return;
      const [touch] = event.touches;
      const [dx, dy] = [touch.clientX - drag.x, touch.clientY - drag.y];
      if (drag.on === null) {
        if (Math.hypot(dx, dy) < 8) return;
        drag.on = Math.abs(dx) > Math.abs(dy) * 1.2;
        if (!drag.on) { drag = null; return; }
        drag.sheet.style.transition = 'none';
        drag.x = touch.clientX;
        drag.last = touch.clientX;
        return;
      }
      if (event.cancelable) event.preventDefault();
      const spent = Math.max(1, event.timeStamp - drag.time);
      drag.speed = drag.speed * 0.3 + ((touch.clientX - drag.last) / spent) * 0.7;
      drag.time = event.timeStamp;
      drag.last = touch.clientX;
      const edge = (at.current === 0 && dx > 0) || (at.current === PATHS.length - 1 && dx < 0);
      drag.moved = edge ? dx * 0.2 : dx;
      place(drag.sheet, -at.current * box.offsetWidth + drag.moved);
    };
    const end = (event: TouchEvent) => {
      if (!drag?.on) { drag = null; return; }
      const { moved, speed, time, sheet } = drag;
      drag = null;
      // Dedo parado antes de soltar não é um empurrão.
      const push = event.timeStamp - time < 80 ? speed : 0;
      const wants = event.type === 'touchend' && (Math.abs(moved) > box.offsetWidth * 0.3 || (Math.abs(push) > 0.25 && Math.sign(push) === Math.sign(moved)));
      const next = Math.min(PATHS.length - 1, Math.max(0, at.current + (wants ? -Math.sign(moved) : 0)));
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      sheet.style.transition = still ? 'none' : `transform ${TIME}ms ${EASE}`;
      place(sheet, -next * box.offsetWidth);
      window.setTimeout(() => { if (!drag) { sheet.style.transition = ''; sheet.style.willChange = ''; } }, TIME + 60);
      if (next !== at.current) {
        at.current = next;
        router.navigate(PATHS[next] as '/');
      }
    };
    box.addEventListener('touchstart', start, { passive: true });
    box.addEventListener('touchmove', move, { passive: false });
    box.addEventListener('touchend', end);
    box.addEventListener('touchcancel', end);
    return () => {
      box.removeEventListener('touchstart', start);
      box.removeEventListener('touchmove', move);
      box.removeEventListener('touchend', end);
      box.removeEventListener('touchcancel', end);
    };
  }, []);
  return <div ref={root} style={{ position: 'absolute', inset: 0, display: 'flex', touchAction: 'pan-y', overflow: 'hidden' }}>{children}</div>;
}

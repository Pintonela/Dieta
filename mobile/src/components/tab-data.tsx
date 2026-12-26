import { useIsFocused } from 'expo-router';
import { startTransition, useEffect, useState, type ReactNode } from 'react';

import { OrbeContext, useOrbe } from '@/data/orbe-provider';

/** Ao abrir o app, só a aba vista é montada; as outras vêm depois, uma por vez, ou assim que forem abertas. */
const FIRST_MS = 1500;
const EACH_MS = 350;
let queued = 0;
const nextTurn = () => FIRST_MS + EACH_MS * (queued++ % 4);

/** Vários toques seguidos viram uma atualização só das telas escondidas. */
const WAIT_MS = 1200;

/**
 * As cinco abas ficam montadas. Sem isto, marcar um copo de água redesenha todas de uma vez, e o celular engasga.
 * A aba aberta recebe tudo na hora; as escondidas recebem um pouco depois, ou assim que forem abertas.
 */
export function TabData({ children }: { children: ReactNode }) {
  const now = useOrbe();
  const focused = useIsFocused();
  const [held, setHeld] = useState(now);
  const [ready, setReady] = useState(focused);
  if (focused && !ready) setReady(true);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => startTransition(() => setReady(true)), nextTurn());
    return () => clearTimeout(timer);
  }, [ready]);
  // Outra conta, dados apagados ou ainda abrindo: nenhuma tela espera, nem escondida.
  const urgent = focused || held.wipes !== now.wipes || held.loading !== now.loading || held.snapshot?.account !== now.snapshot?.account;
  if (urgent && held !== now) setHeld(now);
  useEffect(() => {
    if (held === now) return;
    const timer = setTimeout(() => startTransition(() => setHeld(now)), WAIT_MS);
    return () => clearTimeout(timer);
  }, [held, now]);
  return <OrbeContext value={urgent ? now : held}>{ready || focused ? children : null}</OrbeContext>;
}

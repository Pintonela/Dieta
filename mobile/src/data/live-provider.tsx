import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { useOrbe } from '@/data/orbe-provider';
import { startRestAlarm, stopRestAlarm } from '@/data/rest-alert';
import { readLive, writeLive } from '@/data/snapshot-storage';
import { parseLive, type LiveWorkout } from '@/domain/live-workout';

type Live = {
  /** `undefined` enquanto o aparelho ainda não respondeu. */
  live: LiveWorkout | null | undefined;
  restOver: boolean;
  problem: string | null;
  /** Muda o treino e guarda no aparelho. Um erro da mudança sobe para quem chamou. */
  update: (change: (live: LiveWorkout) => LiveWorkout) => void;
  begin: (live: LiveWorkout) => void;
  discard: () => void;
  dismissRest: () => void;
};

const ALARM_LIMIT = 5 * 60_000;
const Context = createContext<Live | null>(null);
export function useLive() {
  const value = useContext(Context);
  if (!value) throw new Error('useLive fora do LiveProvider');
  return value;
}

/** O treino segue contando em qualquer tela e sobrevive a fechar o app. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const { loading, snapshot } = useOrbe();
  const [live, setLive] = useState<LiveWorkout | null | undefined>(undefined);
  const [restOver, setRestOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef<LiveWorkout | null>(null);
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    readLive().catch(() => null).then((content) => {
      if (!active || latest.current) return;
      latest.current = parseLive(content);
      setLive(latest.current);
    });
    return () => {
      active = false;
    };
  }, []);

  function store(next: LiveWorkout | null) {
    latest.current = next;
    setLive(next);
    writing.current = writing.current.then(() => writeLive(next ? JSON.stringify(next) : null))
      .then(() => setProblem(null), () => setProblem('Não foi possível guardar o treino neste aparelho. Não feche o app antes de concluir.'));
  }

  // Quem apaga os dados do app apaga também o treino aberto.
  const wiped = !loading && !snapshot;
  useEffect(() => {
    if (wiped && latest.current) latest.current = null;
  }, [wiped]);
  if (wiped && live) setLive(null);

  const restUntil = live?.restUntil ?? null;
  useEffect(() => {
    if (restUntil === null) return;
    const timer = setTimeout(() => {
      // Um descanso que acabou há muito tempo, com o app fechado, só some.
      if (Date.now() - restUntil < 60_000) {
        setRestOver(true);
      }
      if (latest.current?.restUntil === restUntil) store({ ...latest.current, restUntil: null });
    }, Math.max(0, restUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [restUntil]);

  // Toca até a pessoa parar ou voltar ao treino. Esquecido, cala sozinho para não gastar a bateria.
  useEffect(() => {
    if (!restOver) return;
    startRestAlarm();
    const tired = setTimeout(stopRestAlarm, ALARM_LIMIT);
    return () => {
      clearTimeout(tired);
      stopRestAlarm();
    };
  }, [restOver]);

  const update = (change: (current: LiveWorkout) => LiveWorkout) => {
    if (!latest.current) return;
    store(change(latest.current));
    setRestOver(false);
  };
  return (
    <Context value={{ live, restOver, problem, update, begin: (next) => { store(next); setRestOver(false); }, discard: () => { store(null); setRestOver(false); }, dismissRest: () => setRestOver(false) }}>
      {children}
    </Context>
  );
}

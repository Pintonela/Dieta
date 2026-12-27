import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { useOrbe } from '@/data/orbe-provider';
import { noticeRest, showRestOver } from '@/data/rest-notice';
import { startRestAlarm, stopRestAlarm } from '@/data/rest-alert';
import { readLight, readLive, writeLight, writeLive } from '@/data/snapshot-storage';
import { activeWeek, lighten, NO_LIGHT, parseLight, type LightState } from '@/domain/light-week';
import { parseLive, sameWorkout, type LiveWorkout } from '@/domain/live-workout';

type Live = {
  /** `undefined` enquanto o aparelho ainda não respondeu. */
  live: LiveWorkout | null | undefined;
  restOver: boolean;
  problem: string | null;
  /** Muda o treino e guarda no aparelho. Um erro da mudança sobe para quem chamou. */
  update: (change: (live: LiveWorkout) => LiveWorkout) => void;
  /** Na semana leve, o treino já começa com menos séries. */
  begin: (live: LiveWorkout) => void;
  /** `undefined` enquanto o aparelho ainda não respondeu. */
  light: LightState | undefined;
  changeLight: (next: LightState) => void;
  /** Com o treino enviado, só apaga se ele ainda for o mesmo: a pessoa pode ter voltado e marcado mais séries. */
  discard: (sent?: LiveWorkout) => boolean;
  dismissRest: () => void;
  /** O último treino chegou à nuvem, e nenhum outro começou. */
  saved: boolean;
};

const ALARM_LIMIT = 5 * 60_000;
const Context = createContext<Live | null>(null);
/** O que as outras telas precisam saber do treino aberto. */
type Brief = Omit<Live, 'live'> & { live: Pick<LiveWorkout, 'title' | 'startedAt' | 'finishedAt' | 'restUntil' | 'restTotal'> | null | undefined };
const BriefContext = createContext<Brief | null>(null);
/** Só muda quando o treino abre, termina ou descansa: digitar um peso não redesenha as outras telas. */
export function useOpenWorkout() {
  const value = useContext(BriefContext);
  if (!value) throw new Error('useOpenWorkout fora do LiveProvider');
  return value;
}
const FIELDS = ['title', 'startedAt', 'finishedAt', 'restUntil', 'restTotal'] as const;
const sameBrief = (one: Brief, other: Brief) => one.light === other.light && one.restOver === other.restOver && one.problem === other.problem && one.saved === other.saved
  && (one.live && other.live ? FIELDS.every((field) => one.live![field] === other.live![field]) : one.live === other.live);
function BriefProvider({ value, children }: { value: Brief; children: ReactNode }) {
  const [held, setHeld] = useState(value);
  const same = sameBrief(held, value);
  if (!same) setHeld(value);
  return <BriefContext value={same ? held : value}>{children}</BriefContext>;
}
export function useLive() {
  const value = useContext(Context);
  if (!value) throw new Error('useLive fora do LiveProvider');
  return value;
}

/** O treino segue contando em qualquer tela e sobrevive a fechar o app. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const { loading, wipes } = useOrbe();
  const [live, setLive] = useState<LiveWorkout | null | undefined>(undefined);
  const [light, setLight] = useState<LightState | undefined>(undefined);
  const [restOver, setRestOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sentLast, setSentLast] = useState(false);
  const latest = useRef<LiveWorkout | null>(null);
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  // Só depois de os dados abrirem: antes disso, o arquivo ainda pode ser de outra conta.
  useEffect(() => {
    if (loading) return;
    let active = true;
    readLive().catch(() => null).then((content) => {
      if (!active || latest.current) return;
      latest.current = parseLive(content);
      setLive(latest.current);
    });
    readLight().catch(() => null).then((content) => {
      if (active) setLight(parseLight(content));
    });
    return () => {
      active = false;
    };
  }, [loading]);

  function changeLight(next: LightState) {
    setLight(next);
    writeLight(JSON.stringify(next)).catch(() => {});
  }

  function store(next: LiveWorkout | null) {
    latest.current = next;
    setLive(next);
    writing.current = writing.current.then(() => writeLive(next ? JSON.stringify(next) : null))
      .then(() => setProblem(null), () => setProblem('Não foi possível guardar o treino neste aparelho. Não feche o app antes de concluir.'));
  }

  // Quem apaga os dados do app, ou entra com outra conta, apaga também o treino aberto. Abrir sem a cópia dos dados não apaga.
  const [seen, setSeen] = useState(wipes);
  useEffect(() => {
    if (wipes) latest.current = null;
  }, [wipes]);
  if (wipes !== seen) {
    setSeen(wipes);
    setLive((current) => (current ? null : current));
    setLight((current) => (current ? NO_LIGHT : current));
  }

  const restUntil = live?.restUntil ?? null;
  useEffect(() => {
    if (restUntil === null) return;
    const timer = setTimeout(() => {
      // Um descanso que acabou há muito tempo, com o app fechado, só some.
      if (Date.now() - restUntil < 60_000) {
        setRestOver(true);
        showRestOver();
      }
      if (latest.current?.restUntil === restUntil) store({ ...latest.current, restUntil: null });
    }, Math.max(0, restUntil - Date.now()));
    const undo = noticeRest(restUntil);
    return () => {
      clearTimeout(timer);
      undo();
    };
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
  const value: Live = { live, restOver, problem, saved: sentLast, update, light, changeLight, begin: (next) => { setSentLast(false); store(lighten(next, light ? activeWeek(light) : null)); setRestOver(false); }, discard: (sent) => {
      if (sent && !sameWorkout(latest.current, sent)) return false;
      store(null);
      setRestOver(false);
      setSentLast(Boolean(sent));
      return true;
    }, dismissRest: () => setRestOver(false) };
  return (
    <Context value={value}>
      <BriefProvider value={value}>{children}</BriefProvider>
    </Context>
  );
}

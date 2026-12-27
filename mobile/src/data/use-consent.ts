import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { READ_CONSENT_SCRIPT } from '@/data/cloud-privacy';
import { useOrbe } from '@/data/orbe-provider';
import { keepConsent, readConsent } from '@/data/snapshot-storage';
import { isAccepted, parseConsent, type Consent } from '@/domain/privacy';

/** `off`: o servidor ainda não tem esta parte. `failed`: não deu para conferir agora. */
type State = { account: string; status: 'accepted' | 'needed' | 'failed' | 'off'; acceptedAt: string | null; /** Aceitou uma versão anterior: a tela mostra o que mudou. */ renewed?: boolean };
let state: State | null = null;
const listeners = new Set<() => void>();
const put = (next: State | null) => {
  state = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = () => state;

/** Guarda o aceite na memória e no aparelho, para o app abrir sem internet. */
export function acceptConsent(account: string, consent: Consent) {
  put({ account, status: 'accepted', acceptedAt: consent.acceptedAt });
  keepConsent(JSON.stringify({ account, ...consent })).catch(() => {});
}
export const forgetConsent = () => put(null);
/** O aceite guardado no aparelho não vale mais no servidor: pergunta ao servidor de novo. */
export const recheckConsent = () => keepConsent('null').catch(() => {}).then(() => put(null));

async function kept(account: string): Promise<Consent | null> {
  try {
    const raw = JSON.parse((await readConsent()) ?? 'null') as (Consent & { account?: string }) | null;
    return raw?.account === account && isAccepted(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** `null` enquanto confere ou sem conta aberta. */
export function useConsent() {
  const { snapshot, readTraining } = useOrbe();
  const current = useSyncExternalStore(subscribe, read, read);
  const ask = useRef(readTraining);
  useEffect(() => { ask.current = readTraining; });
  const account = snapshot?.source === 'cloud' ? snapshot.account ?? 'nuvem' : null;
  return { account, ask, consent: current && current.account === account ? current : null };
}

/** Uma vez por conta: primeiro o aparelho, depois o servidor. Se a conferência falhou, tenta de novo quando a pessoa volta ao app. */
export function useConsentCheck() {
  const { account, ask, consent } = useConsent();
  const [turn, setTurn] = useState(0);
  const tried = useRef(0);
  const status = consent?.status ?? null;
  useEffect(() => {
    const listener = AppState.addEventListener('change', (next) => { if (next === 'active' && state?.status === 'failed') setTurn((value) => value + 1); });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!account || (status !== null && (status !== 'failed' || tried.current === turn))) return;
    tried.current = turn;
    let active = true;
    const check = async (): Promise<State> => {
      const local = await kept(account);
      if (local) return { account, status: 'accepted', acceptedAt: local.acceptedAt };
      const answer = await ask.current(READ_CONSENT_SCRIPT);
      if (answer.type !== 'loaded') return { account, status: answer.type === 'failed' && (answer.status === 404 || answer.status === 503) ? 'off' : 'failed', acceptedAt: null };
      const found = parseConsent(answer.body);
      if (!isAccepted(found)) return { account, status: 'needed', acceptedAt: null, renewed: found.version !== null };
      keepConsent(JSON.stringify({ account, ...found })).catch(() => {});
      return { account, status: 'accepted', acceptedAt: found.acceptedAt };
    };
    check().catch((): State => ({ account, status: 'failed', acceptedAt: null })).then((next) => { if (active) put(next); });
    return () => { active = false; };
  }, [account, ask, status, turn]);
  return consent;
}

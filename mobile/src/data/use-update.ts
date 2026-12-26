import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { applyUpdate, checkUpdate, type UpdateState } from '@/data/app-update';

/** Trocar de aba não procura de novo a cada vez. */
const QUIET_MS = 10 * 60_000;
let last: { at: number; state: UpdateState } | null = null;

/** Confere ao abrir a tela e quando a pessoa volta para o app. `state` null: ainda não dá para saber. */
export function useUpdate() {
  const [state, setState] = useState<UpdateState | null>(last?.state ?? null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = useCallback(async (force = false) => {
    if (!force && last && Date.now() - last.at < QUIET_MS) {
      setState(last.state);
      return setChecked(true);
    }
    const next = await checkUpdate();
    if (next) last = { at: Date.now(), state: next };
    setState(next ?? last?.state ?? null);
    setChecked(true);
  }, []);
  useFocusEffect(useCallback(() => {
    void check();
    const listener = AppState.addEventListener('change', (status) => { if (status === 'active') void check(); });
    return () => listener.remove();
  }, [check]));
  const again = async () => {
    setBusy(true);
    setError(null);
    await check(true);
    setBusy(false);
  };
  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      await applyUpdate();
    } catch {
      setBusy(false);
      setError('Não consegui baixar. Confira a internet e tente de novo.');
    }
  };
  return { state, checked, busy, error, again, apply };
}

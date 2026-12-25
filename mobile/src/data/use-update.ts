import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { applyUpdate, checkUpdate, type UpdateState } from '@/data/app-update';

/** Confere ao abrir a tela e quando a pessoa volta para o app. `state` null: ainda não dá para saber. */
export function useUpdate() {
  const [state, setState] = useState<UpdateState | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = useCallback(async () => {
    const next = await checkUpdate();
    if (next) setState(next);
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
    await check();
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

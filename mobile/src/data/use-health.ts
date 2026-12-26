import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { askHealth, healthStatus, healthSupported, healthPartial, readHealth, signalsGranted } from '@/data/health';
import { useOrbe } from '@/data/orbe-provider';
import { tirednessOf, type HealthDay, type HealthStatus } from '@/domain/health';

/** Lê ao abrir a tela e ao voltar ao app. Fica só na memória: nada é gravado nem enviado. */
export function useHealth() {
  const [status, setStatus] = useState<HealthStatus | null>(healthSupported ? null : 'off');
  const [days, setDays] = useState<HealthDay[] | null>(null);
  const [complete, setComplete] = useState(true);
  const [partial, setPartial] = useState(false);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async (get: () => Promise<HealthStatus> = healthStatus) => {
    if (!healthSupported) return;
    try {
      const next = await get();
      if (next === 'ready') {
        setDays(await readHealth());
        setPartial(healthPartial());
        setComplete(await signalsGranted());
      } else setDays(null);
      setStatus(next);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useFocusEffect(useCallback(() => {
    void refresh();
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    return () => listener.remove();
  }, [refresh]));
  return { status, days, complete, partial, failed, ask: () => refresh(askHealth), refresh: () => refresh() };
}

/** Energia baixa por vários dias, ou null: sem relógio, sem dado bastante ou tudo bem. */
export function useTiredness() {
  const { snapshot } = useOrbe();
  const { status, days } = useHealth();
  return status === 'ready' && days ? tirednessOf(days, snapshot?.measurements[0]?.body?.age ?? null) : null;
}

import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { askHealth, healthStatus, healthSupported, readHealth } from '@/data/health';
import type { HealthDay, HealthStatus } from '@/domain/health';

/** Lê ao abrir a tela e ao voltar ao app. Nada é guardado nem enviado. */
export function useHealth() {
  const [status, setStatus] = useState<HealthStatus | null>(healthSupported ? null : 'off');
  const [days, setDays] = useState<HealthDay[] | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async (get: () => Promise<HealthStatus> = healthStatus) => {
    if (!healthSupported) return;
    try {
      const next = await get();
      setDays(next === 'ready' ? await readHealth() : null);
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
  return { status, days, failed, ask: () => refresh(askHealth), refresh: () => refresh() };
}

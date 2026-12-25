import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { askHealth, healthStatus, healthSupported, heartGranted, readHealth } from '@/data/health';
import type { HealthDay, HealthStatus } from '@/domain/health';

/** Lê ao abrir a tela e ao voltar ao app. Fica só na memória: nada é gravado nem enviado. */
export function useHealth() {
  const [status, setStatus] = useState<HealthStatus | null>(healthSupported ? null : 'off');
  const [days, setDays] = useState<HealthDay[] | null>(null);
  const [heart, setHeart] = useState(true);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async (get: () => Promise<HealthStatus> = healthStatus) => {
    if (!healthSupported) return;
    try {
      const next = await get();
      if (next === 'ready') {
        const allowed = await heartGranted();
        setDays(await readHealth(allowed));
        setHeart(allowed);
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
  return { status, days, heart, failed, ask: () => refresh(askHealth), refresh: () => refresh() };
}

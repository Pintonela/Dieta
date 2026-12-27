import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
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
  const round = useRef(0);
  const refresh = useCallback(async (get: () => Promise<HealthStatus> = healthStatus) => {
    if (!healthSupported) return;
    // Fechar a janela de permissão também volta ao app e relê: só o pedido mais novo muda a tela.
    const mine = ++round.current;
    const old = () => mine !== round.current;
    try {
      const next = await get();
      if (old()) return;
      // Antes da leitura: a primeira demora, e a tela precisa dizer que está lendo.
      setStatus(next);
      setFailed(false);
      if (next !== 'ready') return setDays(null);
      const read = await readHealth();
      const granted = await signalsGranted();
      if (old()) return;
      setDays(read);
      setPartial(healthPartial());
      setComplete(granted);
    } catch {
      if (!old()) setFailed(true);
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

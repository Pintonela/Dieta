import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { readHeart } from '@/data/health';
import { HEALTH_DAYS } from '@/domain/health';
import type { HeartSlice } from '@/domain/heart';

/** Os batimentos do dia, só com o relógio ligado e a tela aberta. Nada é gravado nem enviado. */
export function useHeart(on: boolean) {
  const [slices, setSlices] = useState<HeartSlice[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'denied' | 'failed'>('loading');
  /** Os dias além da primeira leitura. Enquanto não chegam, um dia antigo não pode dizer que faltam medidas. */
  const [rest, setRest] = useState<'loading' | 'ready' | 'failed'>('loading');
  useFocusEffect(useCallback(() => {
    if (!on) return;
    let active = true;
    const show = (next: HeartSlice[] | null) => {
      if (!active) return;
      setSlices(next);
      setState(next ? 'ready' : 'denied');
    };
    // Primeiro o que a tela de hoje usa; depois, sem pressa, o resto do mês. A falha do resto não apaga o que já apareceu.
    const load = () => readHeart().then((next) => {
      show(next);
      if (active && next) {
        readHeart(HEALTH_DAYS).then((all) => {
          show(all);
          if (active) setRest('ready');
        }, () => { if (active) setRest('failed'); });
      }
    }, () => { if (active) setState('failed'); });
    void load();
    const listener = AppState.addEventListener('change', (status) => { if (status === 'active') void load(); });
    return () => { active = false; listener.remove(); };
  }, [on]));
  return { slices, state, rest };
}

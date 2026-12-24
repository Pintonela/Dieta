import { useEffect, useRef, useState } from 'react';

import { PREVIEW_CLOUD, type BridgeFailure } from '@/data/cloud';

/** No navegador roda o mesmo script do celular, mas só contra a nuvem simulada de `npm run teste`. */
export function CloudBridge<T>({ script, onResult }: { script: string; timeout?: number; onResult: (result: T | BridgeFailure) => void }) {
  const [task] = useState(script);
  const latest = useRef(onResult);
  useEffect(() => {
    latest.current = onResult;
  });
  useEffect(() => {
    let active = true;
    const finish = (result: T | BridgeFailure) => {
      if (active) latest.current(result);
      active = false;
    };
    const send = (path: string, { mode: _, ...options }: RequestInit) =>
      PREVIEW_CLOUD ? fetch(PREVIEW_CLOUD + path, options) : Promise.reject(new Error('Sem nuvem no navegador.'));
    new Function('fetch', 'window', task)(send, { ReactNativeWebView: { postMessage: (text: string) => finish(JSON.parse(text)) } });
    return () => {
      active = false;
    };
  }, [task]);
  return null;
}

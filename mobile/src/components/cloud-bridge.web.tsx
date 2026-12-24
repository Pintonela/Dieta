import { useEffect, useRef, useState } from 'react';

import { WEB_CLOUD, type BridgeFailure } from '@/data/cloud';

const TIMEOUT_MS = 30_000;

/** No navegador roda o mesmo script do celular, com a sessão da própria página. */
export function CloudBridge<T>({ script, timeout = TIMEOUT_MS, onResult }: { script: string; timeout?: number; onResult: (result: T | BridgeFailure) => void }) {
  const [task] = useState(script);
  const [limit] = useState(timeout);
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
    // A nuvem simulada fica em outra porta: lá o pedido não é da mesma origem.
    const send = (path: string, { mode, ...options }: RequestInit) => fetch(WEB_CLOUD + path, WEB_CLOUD ? options : { mode, ...options });
    const timer = setTimeout(() => finish({ type: 'failed', status: 0, error: 'timeout' }), limit);
    new Function('fetch', 'window', task)(send, { ReactNativeWebView: { postMessage: (text: string) => finish(JSON.parse(text)) } });
    return () => {
      clearTimeout(timer);
      active = false;
    };
  }, [task, limit]);
  return null;
}

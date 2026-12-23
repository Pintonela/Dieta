import type { BridgeFailure } from '@/data/cloud';

/** Na prévia do navegador não há sessão do Access: nada é enviado nem buscado. */
export function CloudBridge<T>(_: { script: string; onResult: (result: T | BridgeFailure) => void }) {
  return null;
}

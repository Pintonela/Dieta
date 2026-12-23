import type { WriteResult } from '@/data/cloud-write';
import type { Change } from '@/domain/marks';

/** Na prévia do navegador não há sessão do Access: as alterações ficam só na fila. */
export function CloudWriter(_: { changes: Change[]; onResult: (sent: Change[], result: WriteResult) => void }) {
  return null;
}

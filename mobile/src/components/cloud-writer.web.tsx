import type { WriteResult } from '@/data/cloud-write';
import type { Mark } from '@/domain/marks';

/** Na prévia do navegador não há sessão do Access: as marcações ficam só na fila. */
export function CloudWriter(_: { marks: Mark[]; onResult: (sent: Mark[], result: WriteResult) => void }) {
  return null;
}

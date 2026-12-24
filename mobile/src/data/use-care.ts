import { useEffect, useState } from 'react';

import { readCare, writeCare } from '@/data/snapshot-storage';
import { parseCare, type SavedCare } from '@/domain/body-care';

/** O que a pessoa contou do corpo, guardado só neste aparelho. `null` enquanto ele não respondeu. */
export function useCare() {
  const [saved, setSaved] = useState<SavedCare | null>(null);
  useEffect(() => {
    let active = true;
    readCare().catch(() => null).then((content) => {
      if (active) setSaved(parseCare(content));
    });
    return () => {
      active = false;
    };
  }, []);
  const change = async (action: (care: SavedCare) => SavedCare) => {
    const next = action(parseCare(await readCare().catch(() => null)));
    setSaved(next);
    await writeCare(JSON.stringify(next));
  };
  return { saved, change };
}

import { useEffect, useRef, useState } from 'react';

import { Muted } from '@/components/ui';
import { PREVIEW_CLOUD } from '@/data/cloud';

/** No navegador só existe a nuvem simulada de `npm run teste`, com dados inventados. */
export function CloudLogin({ onResponse }: { onResponse: (body: string) => void }) {
  const [failed, setFailed] = useState(!PREVIEW_CLOUD);
  const latest = useRef(onResponse);
  useEffect(() => {
    if (!PREVIEW_CLOUD) return;
    let active = true;
    fetch(`${PREVIEW_CLOUD}/api/state`)
      .then((response) => response.text())
      .then((body) => active && latest.current(body))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);
  return <Muted>{failed ? 'O login na nuvem funciona só no celular. Aqui, use a importação de backup.' : 'Buscando os dados de teste…'}</Muted>;
}

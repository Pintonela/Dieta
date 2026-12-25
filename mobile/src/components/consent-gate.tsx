import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';

import { useOrbe } from '@/data/orbe-provider';
import { useConsentCheck } from '@/data/use-consent';
import { isBlank } from '@/domain/orbe-state';
import { asksConsent } from '@/domain/privacy';

/** Sem o aceite do termo, qualquer tela da conta leva ao pedido. Voltar no navegador não pula. */
export function ConsentGate() {
  const { snapshot } = useOrbe();
  const path = usePathname();
  const consent = useConsentCheck();
  const blank = snapshot ? isBlank(snapshot) : false;
  // Sem internet, quem já tem dados continua usando; conta vazia só começa depois de aceitar.
  const pending = consent?.status === 'needed' || (consent?.status === 'failed' && blank);
  const ask = pending && asksConsent(path, blank);
  useEffect(() => { if (ask) router.push('/consentimento'); }, [ask]);
  return null;
}

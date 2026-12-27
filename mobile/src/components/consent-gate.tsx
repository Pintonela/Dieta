import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';

import { useOrbe } from '@/data/orbe-provider';
import { REFUSED } from '@/data/cloud-write';
import { recheckConsent, useConsentCheck } from '@/data/use-consent';
import { isBlank } from '@/domain/orbe-state';
import { asksConsent } from '@/domain/privacy';

/** Quem perdeu o acesso vê o aviso, e não a cópia antiga do aparelho. Sem o aceite do termo, qualquer tela da conta leva ao pedido. Voltar no navegador não pula. */
export function ConsentGate() {
  const { snapshot, sessionIssue, syncMessage } = useOrbe();
  const path = usePathname();
  const consent = useConsentCheck();
  const blank = snapshot ? isBlank(snapshot) : false;
  // Sem internet, quem já tem dados continua usando; conta vazia só começa depois de aceitar.
  const pending = consent?.status === 'needed' || (consent?.status === 'failed' && blank);
  const denied = sessionIssue === 'denied' && snapshot?.source === 'cloud';
  const block = denied && path !== '/sem-acesso';
  const ask = !denied && pending && asksConsent(path, blank);
  const refused = syncMessage === REFUSED;
  useEffect(() => { if (refused) void recheckConsent(); }, [refused]);
  useEffect(() => { if (block) router.replace('/sem-acesso'); }, [block, path]);
  useEffect(() => { if (ask) router.push('/consentimento'); }, [ask]);
  return null;
}

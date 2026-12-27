import { Card, Muted } from '@/components/ui';
import { healthSupported } from '@/data/health';
import { useOrbe } from '@/data/orbe-provider';
import { useHealth } from '@/data/use-health';
import { energyNow, energyScore } from '@/domain/health';
import { dayTip, loadBalance, readinessOf } from '@/domain/readiness';

/** Antes da primeira série: a energia medida pelo relógio e o que fazer com ela. Sem relógio, não aparece nada. */
export function EnergyToday() {
  return healthSupported ? <Reading /> : null;
}

function Reading() {
  const { snapshot } = useOrbe();
  const { status, days } = useHealth();
  if (status !== 'ready' || !days?.length) return null;
  const age = snapshot?.measurements[0]?.body?.age ?? null;
  const energy = energyScore(days, days.length - 1, age);
  return energy ? <Card title={`Energia ao acordar: ${energy.value} de 100`}><Muted>{dayTip(energy.value, readinessOf(days, days.length - 1, age)?.value ?? null, loadBalance(days), energyNow(days, age))}</Muted></Card> : null;
}

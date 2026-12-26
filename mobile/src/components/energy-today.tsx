import { Card, Muted } from '@/components/ui';
import { healthSupported } from '@/data/health';
import { useOrbe } from '@/data/orbe-provider';
import { useHealth } from '@/data/use-health';
import { energyScore, energyTip } from '@/domain/health';

/** Antes da primeira série: a energia medida pelo relógio e o que fazer com ela. Sem relógio, não aparece nada. */
export function EnergyToday() {
  return healthSupported ? <Reading /> : null;
}

function Reading() {
  const { snapshot } = useOrbe();
  const { status, days } = useHealth();
  if (status !== 'ready' || !days?.length) return null;
  const energy = energyScore(days, days.length - 1, snapshot?.measurements[0]?.body?.age ?? null);
  return energy ? <Card title={`Energia de hoje: ${energy.value} de 100`}><Muted>{energyTip(energy.value)}</Muted></Card> : null;
}

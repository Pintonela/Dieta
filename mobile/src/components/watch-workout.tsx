import { useEffect, useState } from 'react';

import { formatNumber, Muted, Row } from '@/components/ui';
import { healthSupported, readWorkout } from '@/data/health';
import type { WatchWorkout as Reading } from '@/domain/health';

/** O que o relógio mediu entre o começo e o fim do treino. O dado costuma chegar minutos depois: durante o treino, enganaria. */
export function WatchWorkout({ from, to, fresh }: { from: number; to: number; fresh?: boolean }) {
  const [reading, setReading] = useState<Reading | null | undefined>();
  useEffect(() => {
    if (!healthSupported) return;
    let active = true;
    readWorkout(from, to).then((value) => { if (active) setReading(value); }, () => { if (active) setReading(null); });
    return () => { active = false; };
  }, [from, to]);
  if (!reading || reading === 'off') return null;
  const { kcal, heart, peak } = reading;
  if (kcal === null && heart === null) return fresh ? <Muted>O relógio ainda não mandou este treino. Quando chegar, aparece no seu histórico.</Muted> : null;
  return (
    <>
      {kcal === null ? null : <Row label="Gasto no treino" detail="Estimativa do relógio. Não muda a dieta" value={`${formatNumber(kcal)} kcal`} />}
      {heart === null ? null : <Row label="Coração no treino" detail={peak === null ? 'Média' : `Média. O mais alto foi ${peak}`} value={`${heart} bpm`} />}
    </>
  );
}

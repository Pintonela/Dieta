import { Choice, TextField } from '@/components/form';
import { formatNumber, Muted } from '@/components/ui';
import { freeRangeText, freeRanges } from '@/domain/free-meal';
import { latestAssessment } from '@/domain/latest-assessment';
import type { OrbeSnapshot } from '@/domain/orbe-state';

/** Calorias da refeição livre: a faixa indicada, atalhos dentro dela e o campo para digitar. */
export function FreeKcal({ snapshot, label, value, onChange }: { snapshot: OrbeSnapshot; label: string; value: string; onChange: (value: string) => void }) {
  const ranges = freeRanges(latestAssessment(snapshot)?.body?.sex);
  const [from, to] = [ranges[0].range[0], ranges[ranges.length - 1].range[1]];
  const step = ranges.length > 1 ? 500 : 250;
  const values = Array.from({ length: (to - from) / step + 1 }, (_, index) => String(from + index * step));
  const typed = Number(value);
  return (
    <>
      <Muted>{freeRangeText(ranges)}</Muted>
      <Choice label="Escolha um valor ou digite abaixo" options={values.map((kcal) => ({ value: kcal, label: `${formatNumber(Number(kcal))} kcal` }))} value={value.trim()} onChange={onChange} />
      <TextField numeric label={label} maxLength={4} value={value} onChange={onChange} />
      {typed > to ? <Muted>Passa da indicação de {formatNumber(to)} kcal. Pode usar assim mesmo.</Muted> : null}
    </>
  );
}

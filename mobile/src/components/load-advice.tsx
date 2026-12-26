import { useState } from 'react';
import { Text, View } from 'react-native';

import { MultiChoice } from '@/components/form';
import { Norbi } from '@/components/norbi';
import { Button, Muted, useStyles } from '@/components/ui';
import type { LiveExercise } from '@/domain/live-workout';
import { adviseLoad, canApply, recordOf } from '@/domain/load-advice';
import { formatDate } from '@/domain/orbe-state';
import { radius, spacing, themed } from '@/theme';

/** Tripla progressão: execução, controle e só então carga. Critério do profissional de educação física em 25/12/2026. */
const CONTROL = [{ value: 'execucao', label: 'Execução correta' }, { value: 'controle', label: 'Controlei a subida e a descida' }];

/** Sugestão antes da primeira série, sempre com o motivo. A pessoa decide. */
export function AdviceBox({ exercise, onUse }: { exercise: LiveExercise; onUse: (weight: number) => void }) {
  const styles = useStyles();
  const local = useLocal();
  const [checked, setChecked] = useState<string[]>([]);
  const advice = adviseLoad(exercise);
  if (!advice) return null;
  return (
    <View style={local.box}>
      <Text style={styles.small}>Sugestão para as séries válidas</Text>
      <Text style={styles.cardTitle}>{advice.text}</Text>
      <Muted>{advice.why}</Muted>
      {advice.move === 'up' && canApply(exercise, advice) ? (
        <>
          <MultiChoice label="Antes de subir, confirme como foi da última vez:" options={CONTROL} values={checked} onChange={setChecked} />
          {checked.length < CONTROL.length ? <Muted>Se ainda não foi assim, repita a carga anterior e capriche no movimento.</Muted> : null}
        </>
      ) : null}
      {canApply(exercise, advice) ? <Button variant="quiet" disabled={advice.move === 'up' && checked.length < CONTROL.length} label={`Usar ${String(advice.weight).replace('.', ',')} kg`} onPress={() => onUse(advice.weight)} /> : null}
    </View>
  );
}

export function RecordBox({ exercise }: { exercise: LiveExercise }) {
  const styles = useStyles();
  const local = useLocal();
  const record = recordOf(exercise);
  if (!record) return null;
  return (
    <View accessible accessibilityLiveRegion="polite" style={[local.box, local.record, styles.row]}>
      <Norbi mood="festa" size={64} />
      <View style={styles.rowLabel}>
        <Text style={styles.cardTitle}>Novo recorde: {record.now}</Text>
        <Text style={styles.small}>{record.partial ? 'Melhor marca no histórico que o app já tem' : 'Antes'}: {record.before}, em {formatDate(record.date)}</Text>
      </View>
    </View>
  );
}

const useLocal = themed((colors) => ({
  box: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface },
  record: { borderWidth: 1, borderColor: colors.goldSoft },
}));

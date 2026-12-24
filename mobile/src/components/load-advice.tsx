import { Text, View } from 'react-native';

import { Norbi } from '@/components/norbi';
import { Button, Muted, useStyles } from '@/components/ui';
import type { LiveExercise } from '@/domain/live-workout';
import { adviseLoad, canApply, recordOf } from '@/domain/load-advice';
import { formatDate } from '@/domain/orbe-state';
import { radius, spacing, themed } from '@/theme';

/** Sugestão antes da primeira série, sempre com o motivo. A pessoa decide. */
export function AdviceBox({ exercise, onUse }: { exercise: LiveExercise; onUse: (weight: number) => void }) {
  const styles = useStyles();
  const local = useLocal();
  const advice = adviseLoad(exercise);
  if (!advice) return null;
  return (
    <View style={local.box}>
      <Text style={styles.small}>Sugestão para as séries válidas</Text>
      <Text style={styles.cardTitle}>{advice.text}</Text>
      <Muted>{advice.why}</Muted>
      {canApply(exercise, advice) ? <Button variant="quiet" label={`Usar ${String(advice.weight).replace('.', ',')} kg`} onPress={() => onUse(advice.weight)} /> : null}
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

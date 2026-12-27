import { Pressable, Text, View } from 'react-native';

import { formatNumber } from '@/components/ui';
import { DAYS, type DayId } from '@/domain/orbe-state';
import { themed, spacing } from '@/theme';

const HEIGHT = 120;

/** Calorias planejadas por dia. Dia sem dieta aparece sem barra, e não como zero. */
export function WeekBars({ values, selected, today, onSelect }: {
  values: Partial<Record<DayId, number>>; selected: DayId; today: DayId; onSelect: (day: DayId) => void;
}) {
  const styles = useStyles();
  const top = Math.max(1, ...Object.values(values));
  return (
    <View style={styles.row}>
      {DAYS.map((day) => {
        const value = values[day.id];
        const active = day.id === selected;
        return (
          <Pressable
            key={day.id}
            accessibilityRole="radio"
            accessibilityLabel={`${day.name}${day.id === today ? ', hoje' : ''}: ${value === undefined ? 'sem dieta' : `${formatNumber(value)} quilocalorias`}`}
            accessibilityState={{ checked: active }}
            aria-checked={active}
            onPress={() => onSelect(day.id)}
            style={({ pressed }) => [styles.day, pressed && styles.pressed]}>
            <View style={styles.column}>
              {value === undefined
                ? <View style={styles.missing} />
                : <View style={[styles.bar, { height: Math.max(4, (value / top) * HEIGHT) }, active && styles.barActive]} />}
            </View>
            <Text maxFontSizeMultiplier={1.3} style={[styles.label, active && styles.labelActive]}>{day.short}</Text>
            <View style={[styles.today, day.id === today && styles.todayOn]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = themed((colors) => ({
  // Sai um pouco da margem do cartão: em tela estreita, cada dia fica com 48 pontos para o dedo.
  row: { flexDirection: 'row', marginHorizontal: -spacing.md },
  day: { flex: 1, alignItems: 'center', gap: spacing.xs },
  column: { height: HEIGHT, justifyContent: 'flex-end' },
  bar: { width: 20, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: colors.purple },
  barActive: { backgroundColor: colors.progress },
  missing: { width: 20, height: 2, backgroundColor: colors.track },
  label: { color: colors.muted, fontSize: 15 },
  labelActive: { color: colors.text, fontWeight: '700' },
  today: { width: 5, height: 5, borderRadius: 3 },
  todayOn: { backgroundColor: colors.progress },
  pressed: { opacity: 0.7 },
}));

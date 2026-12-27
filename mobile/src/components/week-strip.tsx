import { router } from 'expo-router';
import { SymbolView } from '@/components/symbol';
import { Pressable, Text, View } from 'react-native';

import { Orbit } from '@/components/orbit';
import { useStyles } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { humorOf } from '@/domain/humor';
import { localDateKey, type OrbeSnapshot } from '@/domain/orbe-state';
import { summarizeWeek, type DietDay } from '@/domain/week-summary';
import { themed, useColors, spacing } from '@/theme';

const SHARE: Record<DietDay['status'], number> = { full: 1, part: 0.5, none: 0, empty: 0 };
const SAID: Record<DietDay['status'], string> = { full: 'dieta registrada', part: 'dieta registrada em parte', none: 'dieta sem registro', empty: 'sem dieta' };

/** A semana em um olhar: o anel é o registro da dieta e o haltere, o treino. Não julga o que foi comido. */
export function WeekStrip({ snapshot, now }: { snapshot: OrbeSnapshot; now: Date }) {
  const styles = useStyles();
  const local = useLocal();
  const colors = useColors();
  const { training } = useOrbe();
  const { days } = summarizeWeek(snapshot, training, now).diet;
  const { streak } = humorOf(snapshot, training, now);
  const trained = new Set(training?.workouts.map(({ startTime }) => localDateKey(new Date(startTime))));
  const text = (day: DietDay) => `${day.today ? 'Hoje' : day.name}: ${SAID[day.status]}${trained.has(day.key) ? ', com treino' : ''}`;
  return (
    <Pressable
      accessibilityRole="button" accessibilityHint="Abre o resumo da semana"
      accessibilityLabel={`Sua semana. ${streak > 1 ? `${streak} dias seguidos. ` : ''}${days.map(text).join('. ')}`}
      onPress={() => router.push('/resumo')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.row}>
        <Text style={[styles.cardTitle, styles.rowLabel]}>Sua semana</Text>
        {streak > 1 ? <Text style={local.streak}>{streak} dias seguidos</Text> : null}
        <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={colors.goldSoft} size={24} />
      </View>
      <View style={local.days}>
        {days.map((day) => (
          <View key={day.key} style={local.day}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.small, day.today && local.today]}>{day.short}</Text>
            <Orbit plain progress={SHARE[day.status]} size={32} stroke={4}>
              {trained.has(day.key) ? <SymbolView name={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} tintColor={colors.goldSoft} size={16} /> : null}
            </Orbit>
          </View>
        ))}
      </View>
      <Text style={styles.small}>Anel: dieta registrada. Haltere: dia com treino.</Text>
    </Pressable>
  );
}

const useLocal = themed((colors) => ({
  days: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: spacing.xs },
  today: { color: colors.text, fontWeight: '700' },
  streak: { color: colors.goldSoft, fontSize: 15, fontWeight: '700' },
}));

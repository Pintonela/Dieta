import { useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOrbe } from '@/data/orbe-provider';
import type { Macros, OrbeSnapshot } from '@/domain/orbe-state';
import { colors, radius, spacing } from '@/theme';

export const formatNumber = (value: number, digits = 0) => {
  const [integer, decimal] = value.toFixed(digits).split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimal ? `${grouped},${decimal}` : grouped;
};

/** Barra das telas internas. Fica fora da rolagem para o caminho de volta estar sempre à mão. */
export function BackBar({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.backBar, { paddingTop: insets.top }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={onBack} style={({ pressed }) => [styles.edit, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={colors.text} size={24} />
      </Pressable>
      <Text style={styles.brand}>ORBE SAÚDE</Text>
    </View>
  );
}

/** Com `onBack`, a tela ganha a barra fixa de volta. */
export function Screen({ title, subtitle, onBack, children }: { title: string; subtitle?: string; onBack?: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const content = (
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: onBack ? spacing.sm : insets.top + spacing.md }]}>
      <View>
        {onBack ? null : <Text style={styles.brand}>ORBE SAÚDE</Text>}
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.muted}>{subtitle}</Text> : null}
      </View>
      {children}
    </ScrollView>
  );
  return onBack ? <View style={styles.screen}><BackBar onBack={onBack} />{content}</View> : content;
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

/** Com `onPress`, a linha inteira abre o que ela mostra. */
export function Row({ label, detail, value, strong, onPress, hint }: {
  label: string; detail?: string; value: string; strong?: boolean; onPress?: () => void; hint?: string;
}) {
  if (onPress) {
    return (
      <Pressable accessibilityRole="button" accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [styles.checkRow, styles.pressRow, pressed && styles.pressed]}>
        <View style={styles.rowLabel}><Row label={label} detail={detail} value={value} strong={strong} /></View>
        <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={colors.purpleBright} size={20} />
      </Pressable>
    );
  }
  return (
    <View style={styles.row}>
      <View style={styles.rowLabel}>
        <Text style={strong ? styles.cardTitle : styles.body}>{label}</Text>
        {detail ? <Text style={styles.small}>{detail}</Text> : null}
      </View>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

/** Linha de alimento que marca ou desmarca o consumo e, com `onEdit`, abre a edição da quantidade. */
export function CheckRow({ label, detail, value, checked, onPress, onEdit }: {
  label: string; detail?: string; value: string; checked: boolean; onPress: () => void; onEdit?: () => void;
}) {
  return (
    <View style={styles.row}>
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${label}${detail ? `, ${detail}` : ''}, ${value}`}
      accessibilityState={{ checked }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, styles.rowLabel, styles.checkRow, pressed && styles.pressed]}>
      <View style={[styles.check, checked && styles.checkOn]}>{checked ? <Text style={styles.checkMark}>✓</Text> : null}</View>
      <View style={styles.rowLabel}>
        <Text style={styles.body}>{label}</Text>
        {detail ? <Text style={styles.small}>{detail}</Text> : null}
      </View>
      <Text style={styles.value}>{value}</Text>
    </Pressable>
    {onEdit ? (
      <Pressable accessibilityRole="button" accessibilityLabel={`Editar ${label}`} onPress={onEdit} style={({ pressed }) => [styles.edit, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={colors.purpleBright} size={20} />
      </Pressable>
    ) : null}
    </View>
  );
}

/** Situação do envio das alterações. */
export function SyncStatus() {
  const { pendingCount, syncStatus, syncMessage, retrySync } = useOrbe();
  if (!pendingCount) return syncMessage ? <Muted>{syncMessage}</Muted> : null;
  return (
    <>
      <Muted>{syncMessage ?? `Enviando ${pendingCount} ${pendingCount === 1 ? 'alteração' : 'alterações'}…`}</Muted>
      {syncStatus === 'login' ? <Button label="Entrar de novo" onPress={() => router.push('/conectar')} /> : null}
      {syncStatus === 'failed' ? <Button variant="quiet" label="Tentar enviar de novo" onPress={retrySync} /> : null}
    </>
  );
}

export function MacroRow({ macros }: { macros: Macros }) {
  const entries = [
    { label: 'Proteína', value: macros.protein, color: colors.protein },
    { label: 'Carboidratos', value: macros.carbs, color: colors.carbs },
    { label: 'Gorduras', value: macros.fat, color: colors.fat },
  ];
  return (
    <View style={styles.macros}>
      {entries.map((entry) => (
        <View key={entry.label} style={styles.macro}>
          <View style={[styles.macroMark, { backgroundColor: entry.color }]} />
          <Text style={styles.small}>{entry.label}</Text>
          <Text style={styles.value}>{formatNumber(entry.value)} g</Text>
        </View>
      ))}
    </View>
  );
}

/** Consumido e planejado de cada macro, com uma barra por macro. */
export function MacroProgress({ consumed, planned }: { consumed: Macros; planned: Macros }) {
  const entries = [
    { label: 'Proteína', eaten: consumed.protein, total: planned.protein, color: colors.protein },
    { label: 'Carboidratos', eaten: consumed.carbs, total: planned.carbs, color: colors.carbs },
    { label: 'Gorduras', eaten: consumed.fat, total: planned.fat, color: colors.fat },
  ];
  return (
    <View style={styles.bars}>
      {entries.map((entry) => (
        <View key={entry.label} accessible accessibilityLabel={`${entry.label}: ${formatNumber(entry.eaten)} de ${formatNumber(entry.total)} gramas`} style={styles.bar}>
          <View style={styles.barHeader}>
            <Text style={styles.barLabel}>{entry.label}</Text>
            <Text style={styles.value}>{formatNumber(entry.eaten)}<Text style={styles.small}> / {formatNumber(entry.total)} g</Text></Text>
          </View>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { backgroundColor: entry.color, width: `${entry.total > 0 ? Math.min(100, (entry.eaten / entry.total) * 100) : 0}%` }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function Button({ label, onPress, variant = 'primary' }: { label: string; onPress: () => void; variant?: 'primary' | 'quiet' }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, variant === 'quiet' && styles.buttonQuiet, pressed && styles.pressed]}>
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  );
}

/** Ação secundária, sem fundo, para não competir com a principal. */
export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text style={styles.linkLabel}>{label}</Text>
    </Pressable>
  );
}

/** Ação que substitui ou apaga dados: o primeiro toque explica, o segundo confirma. */
export function ConfirmButton({ label, explanation, confirm, onConfirm }: { label: string; explanation: string; confirm: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button variant="quiet" label={label} onPress={() => setAsking(true)} />;
  return (
    <View style={styles.section}>
      <Muted>{explanation}</Muted>
      <Button label={confirm} onPress={() => { setAsking(false); onConfirm(); }} />
      <Button variant="quiet" label="Cancelar" onPress={() => setAsking(false)} />
    </View>
  );
}

export const Alert = ({ children }: { children: string | null }) => (children ? <Text accessibilityRole="alert" style={styles.error}>{children}</Text> : null);

export function ErrorMessage() {
  const { error } = useOrbe();
  return error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null;
}

/** Mostra o conteúdo quando há dados; caso contrário, orienta a importação. */
export function WithSnapshot({ children }: { children: (snapshot: OrbeSnapshot) => ReactNode }) {
  const { loading, snapshot, importBackup } = useOrbe();
  if (loading) return <ActivityIndicator color={colors.gold} />;
  if (snapshot) return children(snapshot);
  return (
    <Card title="Traga seus dados">
      <Muted>
        Entre com a mesma conta do ORBE atual para buscar seus dados da nuvem, ou escolha um arquivo de backup.
      </Muted>
      <Button label="Entrar e buscar da nuvem" onPress={() => router.push('/conectar')} />
      <Button variant="quiet" label="Importar backup" onPress={importBackup} />
      <ErrorMessage />
    </Card>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  backBar: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: spacing.xs, backgroundColor: colors.background },
  brand: { color: colors.gold, fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  title: { color: colors.text, fontSize: 30, fontWeight: '800', marginTop: spacing.xs },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  mealTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  mealKcal: { color: colors.goldSoft, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  body: { color: colors.text, fontSize: 16 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 13, marginTop: 2 },
  value: { color: colors.text, fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowLabel: { flex: 1 },
  checkRow: { minHeight: 48 },
  pressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  edit: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 56, borderRadius: radius.md, borderWidth: 1, borderColor: colors.purpleBright, backgroundColor: colors.surface, color: colors.text, fontSize: 24, fontWeight: '700', paddingHorizontal: spacing.md },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.goldSoft, borderColor: colors.goldSoft },
  checkMark: { color: colors.background, fontSize: 15, fontWeight: '800', lineHeight: 18 },
  macroMark: { width: 24, height: 4, borderRadius: 2 },
  big: { color: colors.text, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  unit: { color: colors.muted, fontSize: 15, fontWeight: '400' },
  section: { gap: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  macros: { flexDirection: 'row', gap: spacing.sm },
  macro: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.sm, alignItems: 'center', gap: 2 },
  bars: { gap: spacing.md },
  bar: { gap: spacing.xs },
  barHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between' },
  barLabel: { color: colors.muted, fontSize: 14 },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: colors.track, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  button: { minHeight: 48, borderRadius: radius.md, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  buttonQuiet: { backgroundColor: colors.cardElevated },
  link: { minHeight: 48, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  linkLabel: { color: colors.purpleBright, fontSize: 14, fontWeight: '700' },
  buttonLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  error: { color: colors.danger, fontSize: 14 },
});

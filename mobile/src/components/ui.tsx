import type { ReactNode } from 'react';
import { router } from 'expo-router';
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

export function Screen({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md }]}>
      <View>
        <Text style={styles.brand}>ORBE SAÚDE</Text>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.muted}>{subtitle}</Text> : null}
      </View>
      {children}
    </ScrollView>
  );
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

export function Row({ label, detail, value }: { label: string; detail?: string; value: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLabel}>
        <Text style={styles.body}>{label}</Text>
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
      <Pressable accessibilityRole="button" accessibilityLabel={`Editar quantidade de ${label}`} onPress={onEdit} style={({ pressed }) => [styles.edit, pressed && styles.pressed]}>
        <Text style={styles.editLabel}>Editar</Text>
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
    { label: 'Proteína', value: macros.protein, color: colors.jade },
    { label: 'Carboidratos', value: macros.carbs, color: colors.purpleBright },
    { label: 'Gorduras', value: macros.fat, color: colors.goldSoft },
  ];
  return (
    <View style={styles.macros}>
      {entries.map((entry) => (
        <View key={entry.label} style={styles.macro}>
          <Text style={[styles.small, { color: entry.color }]}>{entry.label}</Text>
          <Text style={styles.value}>{formatNumber(entry.value)} g</Text>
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
  body: { color: colors.text, fontSize: 15 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 12, marginTop: 2 },
  value: { color: colors.text, fontSize: 15, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowLabel: { flex: 1 },
  checkRow: { minHeight: 48 },
  edit: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  editLabel: { color: colors.purpleBright, fontSize: 14, fontWeight: '700' },
  input: { minHeight: 56, borderRadius: radius.md, borderWidth: 1, borderColor: colors.purpleBright, backgroundColor: colors.surface, color: colors.text, fontSize: 24, fontWeight: '700', paddingHorizontal: spacing.md },
  check: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.purple, borderColor: colors.purple },
  checkMark: { color: colors.text, fontSize: 15, fontWeight: '800', lineHeight: 18 },
  macros: { flexDirection: 'row', gap: spacing.sm },
  macro: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.sm, alignItems: 'center', gap: 2 },
  button: { minHeight: 48, borderRadius: radius.md, backgroundColor: colors.purple, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  buttonQuiet: { backgroundColor: colors.cardElevated },
  buttonLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  error: { color: colors.danger, fontSize: 14 },
});

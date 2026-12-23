import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { styles as ui } from '@/components/ui';
import type { Field } from '@/domain/assessment';
import { colors, radius, spacing } from '@/theme';

/** Opções em botões. Tocar na escolhida desmarca, a não ser que `required`. */
export function Choice({ label, options, value, onChange, required }: {
  label: string; options: { value: string; label: string }[]; value: string; onChange: (value: string) => void; required?: boolean;
}) {
  return (
    <View style={local.group}>
      <Text style={ui.muted}>{label}</Text>
      <View accessibilityLabel={label} style={local.options}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(active && !required ? '' : option.value)}
              style={({ pressed }) => [local.option, active && local.optionOn, pressed && ui.pressed]}>
              <Text style={[ui.body, active && local.optionLabelOn]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function NumberFields({ fields, form, onChange }: { fields: Field[]; form: Record<string, string>; onChange: (id: string, value: string) => void }) {
  return (
    <View style={local.fields}>
      {fields.map((field) => (
        <View key={field.id} style={local.field}>
          <Text style={ui.muted}>{field.label} ({field.unit})</Text>
          <TextInput
            accessibilityLabel={`${field.label} em ${field.unit}`}
            inputMode={field.id === 'age' ? 'numeric' : 'decimal'}
            maxLength={6}
            onChangeText={(value) => onChange(field.id, value)}
            style={local.input}
            value={form[field.id] ?? ''}
          />
        </View>
      ))}
    </View>
  );
}

export function TextField({ label, value, onChange, multiline, numeric }: {
  label: string; value: string; onChange: (value: string) => void; multiline?: boolean; numeric?: boolean;
}) {
  return (
    <View style={local.group}>
      <Text style={ui.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        inputMode={numeric ? 'numeric' : 'text'}
        maxLength={multiline ? 500 : 10}
        multiline={multiline}
        onChangeText={onChange}
        style={[local.input, multiline && local.multiline]}
        value={value}
      />
    </View>
  );
}

const local = StyleSheet.create({
  group: { gap: spacing.sm },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  optionOn: { backgroundColor: colors.goldSoft, borderColor: colors.goldSoft },
  optionLabelOn: { color: colors.background, fontWeight: '700' },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  field: { flexGrow: 1, flexBasis: 130, justifyContent: 'flex-end', gap: spacing.sm },
  input: { minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 18, paddingHorizontal: spacing.md },
  multiline: { minHeight: 88, paddingVertical: spacing.sm, textAlignVertical: 'top', fontSize: 16 },
});

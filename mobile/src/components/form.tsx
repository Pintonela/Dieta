import { Pressable, Text, TextInput, View } from 'react-native';

import { useMissing, useStyles as useUi } from '@/components/ui';
import type { Field } from '@/domain/assessment';
import { themed, radius, spacing } from '@/theme';

/** Opções em botões. Tocar na escolhida desmarca, a não ser que `required`. */
/** Com `paired`, as opções formam duas colunas iguais. */
export function Choice({ label, options, value, onChange, required, paired }: {
  label: string; options: { value: string; label: string }[]; value: string; onChange: (value: string) => void; required?: boolean; paired?: boolean;
}) {
  const ui = useUi();
  const local = useLocal();
  const { field, missing } = useMissing(Boolean(required) && !options.some((option) => option.value === value));
  return (
    <View ref={field} collapsable={false} style={local.group}>
      <Text style={missing ? local.missing : ui.muted}>{missing ? `${label} (falta responder)` : label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={missing ? `${label} (falta responder)` : label} style={local.options}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              aria-checked={active}
              onPress={() => onChange(active && !required ? '' : option.value)}
              style={({ pressed }) => [local.option, paired && local.optionPaired, active && local.optionOn, pressed && ui.pressed]}>
              <Text style={[ui.body, active && local.optionLabelOn]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Escolha de vários: dias da semana, alimentos. */
export function MultiChoice({ label, options, values, onChange, required }: {
  required?: boolean; label: string; options: { value: string; label: string }[]; values: string[]; onChange: (values: string[]) => void;
}) {
  const ui = useUi();
  const local = useLocal();
  const { field, missing } = useMissing(Boolean(required) && !values.length);
  return (
    <View ref={field} collapsable={false} role="group" aria-label={missing ? `${label} (falta responder)` : label} style={local.group}>
      <Text style={missing ? local.missing : ui.muted}>{missing ? `${label} (falta responder)` : label}</Text>
      <View style={local.options}>
        {options.map((option) => {
          const active = values.includes(option.value);
          return (
            <Pressable
              key={option.value}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active }}
              aria-checked={active}
              onPress={() => onChange(active ? values.filter((value) => value !== option.value) : [...values, option.value])}
              style={({ pressed }) => [local.option, active && local.optionOn, pressed && ui.pressed]}>
              <Text style={[ui.body, active && local.optionLabelOn]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Escolha em ordem: o primeiro toque é o 1º lugar. Tocar de novo tira e os seguintes sobem. */
export function RankedChoice({ label, options, values, onChange, max }: {
  label: string; options: { value: string; label: string }[]; values: string[]; onChange: (values: string[]) => void; max: number;
}) {
  const ui = useUi();
  const local = useLocal();
  return (
    <View style={local.group}>
      <Text style={ui.muted}>{label}</Text>
      <View style={local.options}>
        {options.map((option) => {
          const place = values.indexOf(option.value) + 1;
          const full = !place && values.length >= max;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="checkbox"
              accessibilityLabel={place ? `${option.label}, ${place}º lugar` : option.label}
              accessibilityState={{ checked: place > 0, disabled: full }}
              aria-checked={place > 0}
              disabled={full}
              onPress={() => onChange(place ? values.filter((value) => value !== option.value) : [...values, option.value])}
              style={({ pressed }) => [local.option, place > 0 && local.optionOn, full && local.optionOff, pressed && ui.pressed]}>
              <Text style={[ui.body, place > 0 && local.optionLabelOn]}>{place ? `${place}. ` : ''}{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function NumberFields({ fields, form, onChange }: { fields: Field[]; form: Record<string, string>; onChange: (id: string, value: string) => void }) {
  const ui = useUi();
  const local = useLocal();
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

export function TextField({ label, value, onChange, multiline, numeric, decimal, maxLength }: {
  label: string; value: string; onChange: (value: string) => void; multiline?: boolean; numeric?: boolean; decimal?: boolean; maxLength?: number;
}) {
  const ui = useUi();
  const local = useLocal();
  return (
    <View style={local.group}>
      <Text style={ui.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        inputMode={decimal ? 'decimal' : numeric ? 'numeric' : 'text'}
        maxLength={maxLength ?? (multiline ? 500 : 10)}
        multiline={multiline}
        onChangeText={onChange}
        style={[local.input, multiline && local.multiline]}
        value={value}
      />
    </View>
  );
}

const useLocal = themed((colors) => ({
  group: { gap: spacing.sm },
  missing: { color: colors.danger, fontSize: 17, fontWeight: '700' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // Texto comprido quebra a linha dentro do botão, em vez de sair da tela.
  option: { maxWidth: '100%', flexShrink: 1, minHeight: 56, paddingVertical: spacing.sm, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.surface },
  optionPaired: { flexBasis: '45%', flexGrow: 1, alignItems: 'center' },
  optionOn: { backgroundColor: colors.action, borderColor: colors.goldSoft },
  optionOff: { opacity: 0.45 },
  optionLabelOn: { color: colors.onAction, fontWeight: '700' },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  field: { flexGrow: 1, flexBasis: 130, justifyContent: 'flex-end', gap: spacing.sm },
  input: { minHeight: 56, borderRadius: radius.md, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.surface, color: colors.text, fontSize: 18, paddingHorizontal: spacing.md },
  multiline: { minHeight: 88, paddingVertical: spacing.sm, textAlignVertical: 'top', fontSize: 16 },
}));

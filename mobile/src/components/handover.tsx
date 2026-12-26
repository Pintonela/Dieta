import { useState } from 'react';
import { Modal, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, ErrorMessage, Muted, useStyles } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { spacing, useColors } from '@/theme';

/** Entrou outra conta, e a anterior ainda tem algo só neste aparelho: nada é apagado sem perguntar. */
export function Handover() {
  const { handover } = useOrbe();
  const ui = useStyles();
  const colors = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  if (!handover) return null;
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    await action();
    setBusy(false);
  };
  return (
    <Modal visible animationType="none" onRequestClose={() => {}}>
      <View style={{ flex: 1, justifyContent: 'center', gap: spacing.md, padding: spacing.lg, paddingTop: top + spacing.lg, paddingBottom: bottom + spacing.lg, backgroundColor: colors.background }}>
        <Text accessibilityRole="header" style={ui.cardTitle}>Este aparelho era de outra conta</Text>
        <Muted>{handover.live ? 'A conta anterior deixou um treino aberto aqui. ' : ''}{handover.count ? `${handover.count === 1 ? 'Uma mudança dela ainda não foi enviada' : `${handover.count} mudanças dela ainda não foram enviadas`}. ` : ''}Se você continuar com a conta nova, isso será perdido, junto com os lembretes e os cuidados com o corpo guardados aqui.</Muted>
        <Button label="Voltar para a conta anterior" busy={busy} onPress={() => void run(handover.back)} />
        <Button variant="danger" label="Continuar e apagar" busy={busy} onPress={() => void run(handover.accept)} />
        <ErrorMessage />
      </View>
    </Modal>
  );
}

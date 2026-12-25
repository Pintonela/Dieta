import type { ErrorBoundaryProps } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { StateCard, useStyles } from '@/components/ui';

/** Uma falha inesperada mostra o Norbi e um botão, e nunca uma tela branca. */
export function Crash({ retry }: ErrorBoundaryProps) {
  const styles = useStyles();
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1, justifyContent: 'center' }]}>
        <StateCard text="Algo deu errado nesta tela. O que você já salvou continua guardado." action="Tentar de novo" onPress={() => { void retry(); }} />
      </ScrollView>
    </View>
  );
}

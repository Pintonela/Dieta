import { router } from 'expo-router';

import { Screen, StateCard } from '@/components/ui';

/** Endereço antigo ou digitado errado: um caminho de volta, em português. */
export default function NotFoundScreen() {
  const home = () => router.replace('/');
  return (
    <Screen title="Tela não encontrada" onBack={home}>
      <StateCard text="Este endereço não existe no Norbi. Seus dados estão guardados." action="Voltar para Hoje" onPress={home} />
    </Screen>
  );
}

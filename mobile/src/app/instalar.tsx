import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Card, LinkButton, More, Muted, Screen, useStyles } from '@/components/ui';

const close = () => (router.canGoBack() ? router.back() : router.replace('/mais'));

function Steps({ list }: { list: string[] }) {
  const styles = useStyles();
  return <View style={{ gap: 8 }}>{list.map((step, index) => <Text key={step} style={styles.body}>{index + 1}. {step}</Text>)}</View>;
}

/** Para onde o e-mail do app aponta. Os nomes seguem a ajuda da Samsung em português, conferida em 25/12/2026. */
export default function InstallScreen() {
  return (
    <Screen title="Instalar no Android" subtitle="Leva uns 3 minutos" mood="oi" onBack={close}>
      <Card title="Antes de começar">
        <Muted>O Norbi ainda está em teste e não fica na Play Store. Por isso o celular mostra avisos: eles aparecem para qualquer app de fora da loja.</Muted>
        <Muted>Instale só o arquivo que veio no e-mail do Norbi. Se outra pessoa mandou, não instale.</Muted>
      </Card>
      <Card title="Passo a passo">
        <Steps list={['No celular, abra o e-mail do Norbi e toque no link para baixar.', 'Quando terminar, toque no arquivo baixado.', 'Se o celular pedir para permitir esta fonte, toque em Configurações, ligue a permissão e volte.', 'Toque em Instalar e depois em Abrir.', 'Entre com o mesmo e-mail do convite.']} />
      </Card>
      <Card title="Apareceu “Bloqueador automático”?">
        <Muted>É uma proteção dos celulares Samsung Galaxy. Ela impede apps de fora da loja. Desligue só para instalar e ligue de novo depois.</Muted>
        <Steps list={['Abra Configurações.', 'Toque em Segurança e privacidade.', 'Toque em Bloqueador automático e desligue. O celular pode pedir a sua senha ou digital.', 'Volte ao arquivo baixado e instale o Norbi.', 'Volte ao Bloqueador automático e ligue de novo.']} />
        <Muted>O Norbi continua funcionando com ele ligado. Quase todas as novidades chegam por dentro do app. Só é preciso desligar outra vez se o Norbi pedir para instalar um arquivo novo.</Muted>
      </Card>
      <Card title="Outras dúvidas">
        <More label="Não acho o Bloqueador automático"><Muted>Nas Configurações, toque na lupa e escreva “bloqueador”. Se não aparecer, o seu celular não tem essa função: siga só o passo a passo.</Muted></More>
        <More label="O Play Protect mostrou um aviso"><Muted>Ele estranha apps que ainda não conhece. Confira se o arquivo veio do e-mail do Norbi. Se ele disser que o app é perigoso, não instale e responda ao e-mail.</Muted></More>
        <More label="Já tenho o Norbi instalado"><Muted>Se a sua versão for a 1.3 ou mais antiga, instale o novo, entre nele e só então apague o antigo: os dois aparecem lado a lado. Da 1.4 em diante, basta instalar por cima. Os seus dados ficam na conta.</Muted></More>
        <More label="Prefiro não mudar nada no celular"><Muted>Tudo bem. Use o Norbi pelo navegador: o relógio e o aviso de descanso com o celular bloqueado ficam de fora.</Muted></More>
      </Card>
      <LinkButton label="Voltar" onPress={close} />
    </Screen>
  );
}

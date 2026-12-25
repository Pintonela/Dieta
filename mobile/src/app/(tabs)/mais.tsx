import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Norbi } from '@/components/norbi';
import { UpdateNotice } from '@/components/update-notice';
import { Button, Card, LinkButton, Muted, Row, Screen, useStyles } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { trainedWeeks } from '@/domain/consistency';
import { STAGE_NAMES, stageOf } from '@/domain/norbi-art';

/** A história do Norbi e em que fase ele está. A conta fica a um toque, em uma tela própria. */
export default function MoreScreen() {
  const styles = useStyles();
  const { snapshot, training, pendingCount } = useOrbe();
  const stage = stageOf(trainedWeeks(training, snapshot?.measurements[0]).trained);
  return (
    <Screen title="Mais" subtitle="Conheça o Norbi">
      <Card>
        <View style={{ alignItems: 'center' }}><Norbi stage={stage} size={210} /></View>
        <Text accessibilityRole="header" style={styles.cardTitle}>Um panda que quis mudar</Text>
        <Text style={styles.body}>O Norbi nasceu para ser o seu assistente de saúde, com dieta e treino no mesmo lugar. Tem a força do tatu e a agilidade do mico-leão-dourado.</Text>
        <Button label="Como usar o Norbi" onPress={() => router.push('/como-usar')} />
        <Button variant="quiet" label="Ver a história do Norbi" onPress={() => router.push('/bem-vindo')} />
      </Card>
      <Card>
        <Row label="Fase do seu Norbi" detail={`${STAGE_NAMES[stage]}. Ele evolui com as suas semanas de treino`} value={`${stage} de 4`} />
        <Row label="Versão do app" value={Constants.expoConfig?.version ?? '—'} />
        <UpdateNotice />
      </Card>
      {pendingCount ? <Muted>{`${pendingCount} ${pendingCount === 1 ? 'alteração ainda não foi enviada' : 'alterações ainda não foram enviadas'}. Veja em Conta e dados.`}</Muted> : null}
      <LinkButton label="Conta e dados" onPress={() => router.push('/conta')} />
    </Screen>
  );
}

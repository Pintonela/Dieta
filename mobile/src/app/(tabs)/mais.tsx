import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { NorbiReveal } from '@/components/norbi-reveal';
import { UpdateNotice } from '@/components/update-notice';
import { Button, Card, LinkButton, Muted, Row, Screen, useStyles } from '@/components/ui';
import { READ_HELP_SCRIPT } from '@/data/cloud-help';
import { useOrbe } from '@/data/orbe-provider';
import { trainedWeeks } from '@/domain/consistency';
import { parseHelp } from '@/domain/help';

/** A história do Norbi e a constância da pessoa. A conta fica a um toque, em uma tela própria. */
export default function MoreScreen() {
  const styles = useStyles();
  const { snapshot, training, pendingCount } = useOrbe();
  const { trained, total } = trainedWeeks(training, snapshot?.measurements[0]);
  const waiting = useHelpCount(Boolean(snapshot?.hevy));
  return (
    <Screen title="Mais" subtitle="Conheça o Norbi">
      <Card>
        <View style={{ alignItems: 'center' }}><NorbiReveal size={210} /></View>
        <Text accessibilityRole="header" style={styles.cardTitle}>Um panda que quis mudar</Text>
        <Text style={styles.body}>O Norbi nasceu para ser o seu assistente de saúde, com dieta e treino no mesmo lugar. É um panda que é a própria laranja: come bem, usa faixa de guerreiro e não foge do treino.</Text>
        <Button label="Como usar o Norbi" onPress={() => router.push('/como-usar')} />
        <Button variant="quiet" label="Ver a história do Norbi" onPress={() => router.push('/bem-vindo')} />
        <Button variant="quiet" label={waiting ? `Pedidos de ajuda (${waiting})` : 'Preciso de ajuda'} onPress={() => router.push('/ajuda')} />
      </Card>
      <Card>
        {total ? <Row label="Semanas com treino" detail={`Nas últimas ${total} semanas`} value={`${trained} de ${total}`} /> : null}
        <Row label="Versão do app" value={Constants.expoConfig?.version ?? '—'} />
        <UpdateNotice />
      </Card>
      {pendingCount ? <Muted>{`${pendingCount} ${pendingCount === 1 ? 'alteração ainda não foi enviada' : 'alterações ainda não foram enviadas'}. Veja em Conta e dados.`}</Muted> : null}
      <LinkButton label="Conta e dados" onPress={() => router.push('/conta')} />
    </Screen>
  );
}

/** Só para o dono: quantos pedidos de ajuda esperam resposta. */
function useHelpCount(owner: boolean) {
  const { readTraining } = useOrbe();
  const read = useRef(readTraining);
  const [count, setCount] = useState(0);
  useFocusEffect(useCallback(() => {
    if (!owner) return;
    let active = true;
    read.current(READ_HELP_SCRIPT).then((answer) => { if (active && answer.type === 'loaded') setCount(parseHelp(answer.body).length); }).catch(() => {});
    return () => { active = false; };
  }, [owner]));
  return owner ? count : 0;
}

import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';

import { Button, Card, LinkButton, More, Muted, Screen, StateCard, useStyles } from '@/components/ui';
import { SourceList } from '@/components/nutri-brain';
import { useLive } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { useMuscles } from '@/data/use-muscles';
import { activeWeek, CEILING, FLOOR, GROW, LIGHT_STUDIES, muscleWeek } from '@/domain/light-week';
import { baseSource } from '@/domain/nutri-brain';
import { useColors } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

export default function VolumeScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { training, trainingStatus, refreshTraining } = useOrbe();
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));
  const reading = !training && trainingStatus === 'loading';
  const { light } = useLive();
  const muscleOf = useMuscles();
  const { rows, unknown } = muscleWeek(training?.workouts ?? [], muscleOf);
  const week = light && activeWeek(light);
  const top = Math.max(CEILING, ...rows.map(({ sets }) => sets));
  return (
    <Screen title="Séries por músculo" subtitle="Últimos 7 dias, sem o aquecimento" onBack={close}>
      {!training ? <StateCard busy={reading} text={reading ? 'Lendo os seus treinos…' : 'Seus treinos ainda não foram lidos.'} /> : !rows.length ? <StateCard text="Nenhuma série nos últimos 7 dias." /> : (
        <Card>
          {rows.map(({ muscle, name, sets, note, level }) => (
            <View key={muscle} accessible accessibilityLabel={`${name}: ${sets} séries. ${note}`} style={{ gap: 4 }}>
              <View style={styles.row}>
                <Text style={[styles.body, styles.rowLabel]}>{name}</Text>
                <Text style={styles.value}>{sets}</Text>
              </View>
              <View style={styles.barTrack}><View style={[styles.barFill, { backgroundColor: level === 'bom' ? colors.progress : colors.purpleBright, width: `${(sets / top) * 100}%` }]} /></View>
              <Text style={styles.small}>{note}</Text>
            </View>
          ))}
          {unknown ? <Muted>{unknown} {unknown === 1 ? 'série ficou' : 'séries ficaram'} de fora: o músculo do exercício não é conhecido.</Muted> : null}
        </Card>
      )}
      <Card title={week ? 'Você está na semana leve' : 'Está rendendo menos?'}>
        <Muted>{week ? 'Menos séries, com a mesma carga.' : 'Conte o motivo. O Norbi diz se vale ter uma semana mais leve.'}</Muted>
        <Button variant="quiet" label={week ? 'Ver a semana leve' : 'Contar o que houve'} onPress={() => router.push('/semana-leve')} />
      </Card>
      <More label="De onde vêm os números">
        <Muted>De {FLOOR} a {GROW - 1} séries por semana costumam manter o músculo. De {GROW} a {CEILING} ajudam a crescer. Acima de {CEILING}, o ganho extra é incerto e a recuperação fica mais difícil.</Muted>
        <Muted>O piso de {FLOOR} é uma margem de cautela do Norbi: nos estudos, até menos do que isso manteve o músculo por um tempo.</Muted>
        <SourceList sources={LIGHT_STUDIES.map(baseSource)} label="Estudo" />
      </More>
      <LinkButton label="Voltar" onPress={close} />
    </Screen>
  );
}

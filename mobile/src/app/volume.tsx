import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';

import { NorbiScene } from '@/components/norbi-scene';
import { Button, Card, LinkButton, More, Muted, Screen, StateCard, useStyles } from '@/components/ui';
import { StepsCard } from '@/components/steps-card';
import { SourceList } from '@/components/nutri-brain';
import { useOpenWorkout } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { useMuscles } from '@/data/use-muscles';
import { cardioWeek } from '@/domain/cardio';
import { activeWeek, CEILING, FLOOR, GROW, LIGHT_STUDIES, muscleWeek } from '@/domain/light-week';
import { BASE } from '@/domain/nutri-base';
import { baseSource } from '@/domain/nutri-brain';
import { useColors } from '@/theme';

const CARDIO_STUDIES = BASE.filter(({ id }) => id === 'treino-oms');
const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

export default function VolumeScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { snapshot, training, trainingStatus, refreshTraining } = useOrbe();
  useFocusEffect(useCallback(() => refreshTraining(), [refreshTraining]));
  const reading = !training && trainingStatus === 'loading';
  const { light } = useOpenWorkout();
  const muscleOf = useMuscles();
  const { rows, unknown } = muscleWeek(training?.workouts ?? [], muscleOf);
  const cardio = cardioWeek(training?.workouts ?? [], muscleOf);
  const effort = [
    { name: 'Alta intensidade', zones: 'Zonas 4 e 5', minutes: cardio.high },
    { name: 'Média intensidade', zones: 'Zona 3', minutes: cardio.mid },
    { name: 'Baixa intensidade', zones: 'Zonas 1 e 2', minutes: cardio.low },
    ...(cardio.noZone ? [{ name: 'Sem zona informada', zones: 'Marque a zona durante o treino', minutes: cardio.noZone }] : []),
  ];
  const longest = Math.max(1, ...effort.map(({ minutes }) => minutes));
  const week = light && activeWeek(light);
  const top = Math.max(CEILING, ...rows.map(({ sets }) => sets));
  return (
    <Screen scene="rosca" title="Volume da semana" subtitle="Últimos 7 dias" onBack={close}>
      {!training ? <StateCard busy={reading} text={reading ? 'Lendo os seus treinos…' : trainingStatus === 'login' ? 'Sua sessão terminou. Entre de novo para ver os seus treinos.' : snapshot?.source !== 'cloud' ? 'Entre na sua conta para ver os seus treinos.' : 'Não consegui ler os seus treinos agora. Confira a internet.'} {...(reading ? {} : trainingStatus === 'login' || snapshot?.source !== 'cloud' ? { action: 'Entrar', onPress: () => router.push('/conectar') } : { action: 'Tentar de novo', onPress: () => refreshTraining(true) })} /> : !rows.length ? <StateCard text="Nenhuma série de musculação nos últimos 7 dias." /> : (
        <Card title="Séries por músculo">
          <Muted>Só as séries válidas, sem o aquecimento.</Muted>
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
      {training ? (
        <Card title="Cardio">
          <View style={{ alignItems: 'center' }}><NorbiScene scene="bike" size={150} /></View>
          {effort.map(({ name, zones, minutes }) => (
            <View key={name} accessible accessibilityLabel={`${name}: ${minutes} minutos. ${zones}`} style={{ gap: 4 }}>
              <View style={styles.row}>
                <Text style={[styles.body, styles.rowLabel]}>{name}</Text>
                <Text style={styles.value}>{minutes} min</Text>
              </View>
              <View style={styles.barTrack}><View style={[styles.barFill, { backgroundColor: colors.purpleBright, width: `${(minutes / longest) * 100}%` }]} /></View>
              <Text style={styles.small}>{zones}</Text>
            </View>
          ))}
          {cardio.noTime ? <Muted>{cardio.noTime} {cardio.noTime === 1 ? 'cardio ficou' : 'cardios ficaram'} de fora: faltou o tempo.</Muted> : null}
        </Card>
      ) : null}
      <StepsCard />
      <Card title={week ? 'Você está na semana leve' : 'Está rendendo menos?'}>
        <Muted>{week ? 'Menos séries, com a mesma carga.' : 'Conte o motivo. O Norbi diz se vale ter uma semana mais leve.'}</Muted>
        <Button variant="quiet" label={week ? 'Ver a semana leve' : 'Contar o que houve'} onPress={() => router.push('/semana-leve')} />
      </Card>
      <More label="De onde vêm os números">
        <Muted>De {FLOOR} a {GROW - 1} séries por semana costumam manter o músculo. De {GROW} a {CEILING} ajudam a crescer. Acima de {CEILING}, o ganho extra é incerto e a recuperação fica mais difícil.</Muted>
        <Muted>O piso de {FLOOR} é uma margem de cautela do Norbi: nos estudos, até menos do que isso manteve o músculo por um tempo.</Muted>
        <Muted>No cardio, conta o tempo das séries marcadas como feitas. O aquecimento e o final leve entram na intensidade baixa, e as pausas não entram.</Muted>
        <Muted>A OMS indica de 150 a 300 minutos moderados ou de 75 a 150 intensos por semana.</Muted>
        <SourceList sources={[...LIGHT_STUDIES, ...CARDIO_STUDIES].map(baseSource)} label="Estudo" />
      </More>
      <LinkButton label="Voltar" onPress={close} />
    </Screen>
  );
}

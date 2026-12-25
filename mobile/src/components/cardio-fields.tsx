import { Text, View } from 'react-native';

import { NorbiScene } from '@/components/norbi-scene';
import { Choice } from '@/components/form';
import { Stepper } from '@/components/stepper';
import { Muted, useStyles } from '@/components/ui';
import { beatsOf, CARDIO_MAX, CARDIO_MIN, ZONES, zoneOf, type Cardio } from '@/domain/cardio';

/** Zona e tempo do cardio, com o jeito de reconhecer a zona sem relógio. */
export function CardioFields({ value, age, onChange }: { value: Cardio; age: number | null; onChange: (value: Cardio) => void }) {
  const styles = useStyles();
  const beats = beatsOf(value.zone, age);
  return (
    <View style={styles.section}>
      <View style={{ alignItems: 'center' }}><NorbiScene scene="bike" size={140} /></View>
      <Choice required label="Qual zona?" options={ZONES.map(({ zone, name }) => ({ value: String(zone), label: `${zone} · ${name.split(',')[0]}` }))} value={String(value.zone)} onChange={(zone) => onChange({ ...value, zone: Number(zone) })} />
      <Text style={styles.body}>Zona {value.zone}, {zoneOf(value.zone).name}. {zoneOf(value.zone).feel}</Text>
      {beats ? <Muted>Com relógio: cerca de {beats[0]} a {beats[1]} batimentos por minuto. É uma estimativa pela sua idade.</Muted> : null}
      <Muted>Quanto tempo de cardio?</Muted>
      <Stepper label="minutos de cardio" value={`${value.minutes} min`} canLess={value.minutes > CARDIO_MIN} canMore={value.minutes < CARDIO_MAX} onLess={() => onChange({ ...value, minutes: value.minutes - 5 })} onMore={() => onChange({ ...value, minutes: value.minutes + 5 })} />
    </View>
  );
}

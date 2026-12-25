import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Button, Card, Muted, useStyles } from '@/components/ui';
import { version } from '@/data/version';
import { VERSIONS, type Tip } from '@/domain/how-to';

export function Tips({ items }: { items: Tip[] }) {
  const styles = useStyles();
  return items.map(({ label, text }) => <View key={label}><Text style={styles.cardTitle}>{label}</Text><Text style={styles.body}>{text}</Text></View>);
}

export const mine = VERSIONS[version];

/** O que esta versão tem, sem prometer o que só existe na outra. */
export function ThisVersion() {
  const styles = useStyles();
  return (
    <>
      <Muted>{mine.has}</Muted>
      {mine.steps ? <Card title={mine.steps.title}>{mine.steps.list.map((step, index) => <Text key={step} style={styles.body}>{index + 1}. {step}</Text>)}</Card> : null}
      <Card><Tips items={mine.extra} />{mine.install ? <Button variant="quiet" label="Ver como instalar no Android" onPress={() => router.push('/instalar')} /> : null}</Card>
    </>
  );
}

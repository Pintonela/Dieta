import { router } from 'expo-router';
import { Text } from 'react-native';

import { mine, ThisVersion, Tips } from '@/components/how-to';
import { Button, Card, LinkButton, More, Screen, useStyles } from '@/components/ui';
import { BEST, DAILY, TOPICS } from '@/domain/how-to';

const close = () => (router.canGoBack() ? router.back() : router.replace('/mais'));

/** O guia inteiro, para consultar quando quiser. */
export default function HowToScreen() {
  const styles = useStyles();
  return (
    <Screen title="Como usar o Norbi" subtitle="Comece pelo dia a dia. O resto está a um toque" onBack={close}>
      <Card title="No dia a dia"><Tips items={DAILY} /></Card>
      <Card title="Tudo o que eu faço">
        {TOPICS.map(({ title, items, open }) => (
          <More key={title} label={title}><Tips items={items} /><Button variant="quiet" label={open.label} onPress={() => router.navigate(open.path)} /></More>
        ))}
      </Card>
      <Card title="Para aproveitar melhor"><Tips items={BEST} /></Card>
      <Text accessibilityRole="header" style={styles.cardTitle}>{mine.title}</Text>
      <ThisVersion />
      <LinkButton label="Voltar" onPress={close} />
    </Screen>
  );
}

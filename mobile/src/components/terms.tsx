import { Text } from 'react-native';

import { Card, useStyles } from '@/components/ui';
import { TERMS } from '@/domain/privacy';

export function Terms() {
  const styles = useStyles();
  return TERMS.map(({ title, text }) => <Card key={title} title={title}>{text.map((line) => <Text key={line} style={styles.body}>{line}</Text>)}</Card>);
}

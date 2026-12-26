import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, More, Muted, useStyles } from '@/components/ui';
import { LIBRARY_CREDIT, type LibraryExercise } from '@/domain/exercise-library';
import { radius } from '@/theme';

/** Animação, passo a passo e dicas. A mesma antes do treino e durante ele. */
export function Guide({ guide }: { guide: LibraryExercise }) {
  const styles = useStyles();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  return (
    <Card title="Como fazer">
      {guide.animation && !failed ? (
        <Image accessibilityLabel={`Animação de ${guide.title}`} source={guide.animation} contentFit="contain" cachePolicy="disk" onLoad={() => setReady(true)} onError={() => setFailed(true)} style={local.animation} />
      ) : null}
      {guide.animation && !ready && !failed ? <Muted>Carregando a animação…</Muted> : null}
      {failed ? <Muted>A animação precisa de internet para abrir.</Muted> : null}
      <Muted>Instruções em inglês, como na lista original.</Muted>
      {guide.steps.map((step, index) => <Text key={step} style={styles.body}>{index + 1}. {step}</Text>)}
      {guide.tips.length ? <More label="Ver dicas">{guide.tips.map((tip) => <Muted key={tip}>{tip}</Muted>)}</More> : null}
      {/* Crédito exigido pela licença: fica sempre à vista. */}
      <Text style={styles.small}>{LIBRARY_CREDIT.text}</Text>
      <View style={local.links}>
        <Link href={LIBRARY_CREDIT.source} asChild><Pressable accessibilityRole="link" style={local.link}><Text style={[styles.small, local.linkLabel]}>Ver a fonte</Text></Pressable></Link>
        <Link href={LIBRARY_CREDIT.license} asChild><Pressable accessibilityRole="link" style={local.link}><Text style={[styles.small, local.linkLabel]}>Ver a licença</Text></Pressable></Link>
      </View>
    </Card>
  );
}

const local = StyleSheet.create({
  animation: { width: '100%', height: 260, borderRadius: radius.md, backgroundColor: '#ffffff' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 24 },
  link: { minHeight: 48, minWidth: 48, justifyContent: 'center' },
  linkLabel: { textDecorationLine: 'underline' },
});

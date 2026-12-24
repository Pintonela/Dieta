import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Norbi, type Mood, type Stage } from '@/components/norbi';
import { Page } from '@/components/nutri-brain';
import { Button, Card, Muted, useStyles } from '@/components/ui';
import { Progress } from '@/components/workout-plan-view';
import { useOrbe } from '@/data/orbe-provider';
import { signIn } from '@/data/session';
import { keepWelcome } from '@/data/snapshot-storage';
import { spacing, themed } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
type Step = { title: string; mood: Mood; stage: Stage; text: string[]; items?: { label: string; text: string }[] };
const STEPS: Step[] = [
  { title: 'Oi, eu sou o Norbi!', mood: 'oi', stage: 4, text: ['Sou o seu assistente de saúde. Cuido da sua dieta e do seu treino no mesmo lugar.', 'Você ajusta tudo do seu jeito: troca alimentos, muda exercícios e conversa comigo quando quiser.'] },
  { title: 'Por que eu existo', mood: 'forte', stage: 4, text: ['Muito do que ajuda a cuidar do corpo fica em estudos difíceis de achar e de entender. Meu fundador me criou para trazer isso até você.', 'Sou um megacérebro: junto estudos científicos, prática de treinadores e o que você me ensina, para montar a sua dieta e o seu treino.'] },
  { title: 'Por que um panda diferente?', mood: 'oi', stage: 3, text: ['Tenho um pouco de três bichos:'], items: [
    { label: 'Panda: gente boa que quer mudar', text: 'Tranquilo e de bem com a vida, mas decidido a evoluir.' },
    { label: 'Tatu: força', text: 'O casco me protege e mostra que dá para ficar forte.' },
    { label: 'Mico-leão-dourado: agilidade', text: 'A juba lembra um corpo leve e pronto para se mexer.' },
  ] },
  { title: 'A gente evolui junto', mood: 'fogo', stage: 4, text: ['Começo magrinho e viro guerreiro conforme as suas semanas com treino. O que conta é a constância, nunca o seu peso.', 'Dias seguidos viram uma ofensiva e eu pego fogo. Se você sumir, fico bravo de saudade e até congelo!'] },
];

/** Primeiro acesso, e depois em Mais: quem é o Norbi e por que ele existe. */
export default function WelcomeScreen() {
  const styles = useStyles();
  const local = useLocal();
  const { snapshot } = useOrbe();
  const [at, setAt] = useState(0);
  useEffect(() => { keepWelcome().catch(() => {}); }, []);
  const { title, mood, stage, text, items } = STEPS[at];
  const last = at === STEPS.length - 1;
  return (
    <Page key={at} title={title} onBack={at ? () => setAt(at - 1) : close}
      footer={
        <>
          <Button label={last ? 'Começar' : 'Continuar'} onPress={() => (last ? close() : setAt(at + 1))} />
          {last || snapshot ? null : <Button variant="quiet" label="Pular" onPress={close} />}
        </>
      }>
      <Progress at={at} count={STEPS.length} />
      {last ? (
        <View style={local.stages}>{([1, 2, 3, 4] as const).map((value) => <Norbi key={value} mood={value === 4 ? 'fogo' : 'oi'} stage={value} size={value === 4 ? 128 : 96} />)}</View>
      ) : <View style={local.hero}><Norbi mood={mood} stage={stage} size={items ? 150 : 230} /></View>}
      {text.map((line) => <Text key={line} style={local.text}>{line}</Text>)}
      {items ? <Card>{items.map(({ label, text: why }) => <View key={label}><Text style={styles.cardTitle}>{label}</Text><Text style={styles.body}>{why}</Text></View>)}</Card> : null}
      {at === 0 && signIn && snapshot?.source === 'cloud' ? <Muted>A sua conta já está pronta: é o e-mail com que você entrou. As outras pessoas do teste não veem os seus dados.</Muted> : null}
      {at === 1 ? <Muted>Eu ajudo, mas não substituo médico, nutricionista ou treinador. Esta é uma versão de teste, para maiores de 18 anos.</Muted> : null}
    </Page>
  );
}

const useLocal = themed((colors) => ({
  hero: { alignItems: 'center' },
  stages: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'center', gap: spacing.xs },
  text: { color: colors.text, fontSize: 19, lineHeight: 28 },
}));

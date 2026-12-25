import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { mine, ThisVersion, Tips } from '@/components/how-to';
import { LookChoice } from '@/components/look-choice';
import { Norbi, type Mood, type Stage } from '@/components/norbi';
import { Page } from '@/components/nutri-brain';
import { Button, Card, Muted } from '@/components/ui';
import { Progress } from '@/components/workout-plan-view';
import { useOrbe } from '@/data/orbe-provider';
import { signIn } from '@/data/session';
import { keepGuide, keepWelcome } from '@/data/snapshot-storage';
import { BEST, DAILY, type Tip } from '@/domain/how-to';
import { isBlank } from '@/domain/orbe-state';
import { spacing, themed } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
type Step = { title: string; mood: Mood; stage: Stage; text: string[]; items?: Tip[]; page?: 'stages' | 'version' | 'look' };
const STEPS: Step[] = [
  { title: 'Oi, eu sou o Norbi!', mood: 'oi', stage: 4, text: ['Sou o seu assistente de saúde. Cuido da sua dieta e do seu treino no mesmo lugar.', 'Você ajusta tudo do seu jeito: troca alimentos, muda exercícios e conversa comigo quando quiser.'] },
  { title: 'Por que eu existo', mood: 'forte', stage: 4, text: ['Muito do que ajuda a cuidar do corpo fica em estudos difíceis de achar e de entender. Meu fundador me criou para trazer isso até você.', 'Sou um megacérebro: junto estudos científicos, prática de treinadores e o que você me ensina, para montar a sua dieta e o seu treino.'] },
  { title: 'Por que um panda diferente?', mood: 'oi', stage: 3, text: ['Tenho um pouco de três bichos:'], items: [
    { label: 'Panda: gente boa que quer mudar', text: 'Tranquilo e de bem com a vida, mas decidido a evoluir.' },
    { label: 'Tatu: força', text: 'O casco me protege e mostra que dá para ficar forte.' },
    { label: 'Mico-leão-dourado: agilidade', text: 'A juba lembra um corpo leve e pronto para se mexer.' },
  ] },
  { title: 'A gente evolui junto', mood: 'fogo', stage: 4, page: 'stages', text: ['Começo magrinho e viro guerreiro conforme as suas semanas com treino. O que conta é a constância, nunca o seu peso.', 'Dias seguidos viram uma ofensiva e eu pego fogo. Se você sumir, fico bravo de saudade e até congelo!'] },
  { title: 'Como usar no dia a dia', mood: 'oi', stage: 4, text: [], items: DAILY },
  { title: 'Para aproveitar melhor', mood: 'forte', stage: 4, text: [], items: BEST },
  { title: mine.title, mood: 'festa', stage: 4, text: [], page: 'version' },
];
const LOOK: Step = { title: 'Claro ou escuro?', mood: 'festa', stage: 4, page: 'look', text: ['Escolha como você prefere me ver. Dá para mudar depois em Mais, em Conta e dados.'] };

/** Primeiro acesso, e depois em Mais: quem é o Norbi, por que ele existe e como usar. Conta vazia segue daqui para a primeira avaliação. */
export default function WelcomeScreen() {
  const local = useLocal();
  const { snapshot } = useOrbe();
  const [at, setAt] = useState(0);
  useEffect(() => { keepWelcome().catch(() => {}); }, []);
  const isNew = snapshot?.source === 'cloud' && isBlank(snapshot);
  // Quem está começando escolhe a aparência antes da avaliação. Depois ela fica em Conta e dados.
  const steps = isNew ? [...STEPS, LOOK] : STEPS;
  const { title, mood, stage, text, items, page } = steps[at];
  const last = at === steps.length - 1;
  const finish = () => {
    if (!isNew) return close();
    keepGuide().catch(() => {});
    router.replace('/primeira');
  };
  return (
    <Page key={at} title={title} onBack={at ? () => setAt(at - 1) : isNew ? undefined : close}
      footer={
        <>
          <Button label={last ? 'Começar' : 'Continuar'} onPress={() => (last ? finish() : setAt(at + 1))} />
          {isNew && at === 0 ? <Button variant="quiet" label="Pular a apresentação" onPress={() => setAt(steps.length - 1)} /> : null}
          {isNew && (items === DAILY || items === BEST) ? <Button variant="quiet" label="Ver o guia depois" onPress={() => setAt(steps.length - 1)} /> : null}
          {last || snapshot ? null : <Button variant="quiet" label="Pular" onPress={close} />}
        </>
      }>
      <Progress at={at} count={steps.length} />
      {page === 'stages' ? (
        <View style={local.stages}>{([1, 2, 3, 4] as const).map((value) => <Norbi key={value} mood={value === 4 ? 'fogo' : 'oi'} stage={value} size={value === 4 ? 128 : 96} />)}</View>
      ) : <View style={local.hero}><Norbi mood={mood} stage={stage} size={items || page === 'version' ? 130 : 230} /></View>}
      {text.map((line) => <Text key={line} style={local.text}>{line}</Text>)}
      {items ? <Card><Tips items={items} /></Card> : null}
      {page === 'version' ? <><ThisVersion /><Muted>Este guia fica sempre em Mais, em “Como usar o Norbi”.</Muted></> : null}
      {page === 'look' ? <Card><LookChoice /></Card> : null}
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

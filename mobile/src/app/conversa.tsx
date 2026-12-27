import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FoodDraft, MealDraft, SwapDraft } from '@/components/chat-drafts';
import { Norbi } from '@/components/norbi';
import { SourceList, useAiLeft, useBrain } from '@/components/nutri-brain';
import { BackBar, Button, Card, More, Muted, Row, StateCard, SyncStatus, useStyles, WithSnapshot } from '@/components/ui';
import { askNutri, exerciseReply, exercisesFor, readWithModel, type NutriReply } from '@/data/chat-brain';
import { useLive, useOpenWorkout } from '@/data/live-provider';
import { openDraft } from '@/data/routine-draft';
import { useSaved } from '@/data/use-saved';
import { useOrbe } from '@/data/orbe-provider';
import { answerWeek, findExercises, understand, type Intent, type Mode } from '@/domain/chat';
import { formatDate, localDateKey, type OrbeSnapshot } from '@/domain/orbe-state';
import type { ExerciseSummary } from '@/domain/training';
import { describeRequest, type WorkoutRequest } from '@/domain/workout-request';
import { themed, radius, spacing, useColors } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');

type Body =
  | { type: 'me'; text: string }
  /** `opens`: começa um assunto, e a tela rola até ela. */
  | { type: 'norbi'; text: string; opens?: boolean }
  | { type: 'draft'; intent: Extract<Intent, { kind: 'food' | 'meal' | 'swap' }> }
  | { type: 'go'; to: 'diet' | 'water' }
  | { type: 'workout'; request: WorkoutRequest }
  | { type: 'swapExercise'; text: string }
  | { type: 'exercises'; list: ExerciseSummary[] }
  | { type: 'nutri'; reply: NutriReply };
type Message = Body & { id: number };
/** Onde está o exercício a trocar: no treino aberto, em uma rotina ou em um treino montado pelo Norbi. */
type ExercisePlace = { title: string; where: string; go: () => void };

const START: Record<Exclude<Mode, null>, string> = {
  comida: 'O que você comeu? Conte com a quantidade, como “2 ovos e 100 g de arroz”. Para falar, toque no microfone do teclado.',
  troca: 'O que você quer trocar? Escreva o nome do alimento ou escolha abaixo.',
  duvida: 'Qual é a sua dúvida? Respondo com estudos e com o que você me ensinou.',
};
const HINT: Record<Exclude<Mode, null>, string> = { comida: 'O que você comeu?', troca: 'Que alimento quer trocar?', duvida: 'Escreva a sua dúvida' };
const GO = {
  diet: { text: 'Vamos montar a sua dieta, passo a passo.', label: 'Montar dieta', href: { pathname: '/nutri', params: { aba: 'diet' } } },
  water: { text: 'A água é anotada na tela Hoje, em “Água”.', label: 'Abrir Hoje', href: '/' },
} as const;
const modeOf = (value: string | undefined): Mode => (value === 'comida' || value === 'troca' || value === 'duvida' ? value : null);

export default function ChatScreen() {
  return <WithReady>{(snapshot) => <Chat snapshot={snapshot} />}</WithReady>;
}

function WithReady({ children }: { children: (snapshot: OrbeSnapshot) => React.ReactNode }) {
  const styles = useStyles();
  const { snapshot, loading } = useOrbe();
  if (snapshot?.source === 'cloud') return children(snapshot);
  return (
    <View style={styles.screen}>
      <BackBar onBack={close} />
      <View style={styles.content}>
        {loading || !snapshot ? <WithSnapshot>{() => null}</WithSnapshot> : <StateCard text="Para conversar e anotar, busque os dados da nuvem em Mais." action="Voltar" onPress={close} />}
      </View>
    </View>
  );
}

function Chat({ snapshot }: { snapshot: OrbeSnapshot }) {
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ texto?: string; modo?: string; falar?: string }>();
  const brain = useBrain();
  const { training, readTraining, refreshTraining } = useOrbe();
  const { live } = useOpenWorkout();
  const left = useAiLeft();
  const [mode, setMode] = useState<Mode>(() => modeOf(params.modo));
  const [messages, setMessages] = useState<Message[]>(() => (params.texto ? [] : first(modeOf(params.modo), snapshot).map((body, id) => ({ ...body, id }))));
  const [text, setText] = useState(params.falar === 'ontem' ? 'Ontem comi ' : '');
  const [busy, setBusy] = useState<string | null>(null);
  const list = useRef<ScrollViewInstance>(null);
  const count = useRef(100);
  const view = useRef({ seen: -1, top: 0 });

  /** Só mensagem nova move a tela, e até a fala que a provocou: mexer num rascunho não faz a tela pular. */
  const place = (message: Message, y: number) => {
    if (message.id <= view.current.seen) return;
    const top = message.type === 'me' || (message.type === 'norbi' && message.opens) ? y - spacing.md : view.current.top;
    view.current = { seen: message.id, top };
    // Com 0, a abertura da tela fica no alto, com o Norbi à vista.
    if (message.id > 100) setTimeout(() => list.current?.scrollTo({ y: top, animated: true }), 50);
  };

  const push = (...bodies: Body[]) => setMessages((before) => [...before, ...bodies.map((body) => ({ ...body, id: ++count.current }))]);

  const answer = async (intent: Intent, mayAsk = true): Promise<void> => {
    if (intent.kind === 'say') return push({ type: 'norbi', text: intent.text });
    if (intent.kind === 'week') return push({ type: 'norbi', text: answerWeek(training) });
    if (intent.kind === 'workout') return push({ type: 'workout', request: intent.request });
    if (intent.kind === 'swapExercise') return push({ type: 'swapExercise', text: intent.text });
    if (intent.kind === 'go') return push({ type: 'go', to: intent.to });
    if (intent.kind === 'food' || intent.kind === 'meal' || intent.kind === 'swap') return push({ type: 'draft', intent });
    if (intent.kind === 'exercise') {
      setBusy('Procurando nos seus treinos…');
      return exercisesFor(readTraining, training, intent.text).then((found) => {
        if (!found.length) return push({ type: 'norbi', text: 'Não achei esse exercício nos seus treinos. Diga o nome, como “carga no supino”.' });
        if (found.length > 1) return push({ type: 'exercises', list: found.slice(0, 6) });
        return exerciseReply(readTraining, training, found[0]).then((reply) => push({ type: 'norbi', text: reply }));
      }).catch((cause) => push({ type: 'norbi', text: messageOf(cause) }));
    }
    if (intent.kind === 'question') {
      setBusy('Procurando nos estudos e escrevendo a resposta…');
      return askNutri(brain, snapshot, intent.text).then((reply) => push({ type: 'nutri', reply }));
    }
    if (!mayAsk) return;
    setBusy('Lendo com calma o que você escreveu…');
    return readWithModel(brain, snapshot, intent.text).then((read) => answer(read, false));
  };
  const send = (typed: string) => {
    if (busy || !typed.trim()) return;
    push({ type: 'me', text: typed.trim() });
    setText('');
    setMode(null);
    answer(understand(snapshot, typed, mode)).finally(() => setBusy(null));
  };
  const pickExercise = (exercise: ExerciseSummary) => {
    if (busy) return;
    setBusy('Procurando nos seus treinos…');
    exerciseReply(readTraining, training, exercise).then((reply) => push({ type: 'norbi', text: reply }), (cause) => push({ type: 'norbi', text: messageOf(cause) })).finally(() => setBusy(null));
  };
  const start = (next: Exclude<Mode, null>) => {
    if (busy) return;
    setMode(next);
    push(...first(next, snapshot));
  };

  // O que foi escrito no botão flutuante entra uma vez só, ao abrir.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    refreshTraining();
    const { texto } = params;
    if (texto) setTimeout(() => send(texto), 0);
  });

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <BackBar onBack={close} />
      <ScrollView ref={list} keyboardShouldPersistTaps="handled" style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.row}>
          <Norbi mood="oi" size={72} />
          <View style={styles.rowLabel}>
            <Text accessibilityRole="header" style={styles.title}>Fale com o Norbi</Text>
            <Text style={styles.muted}>Nada é gravado sem você confirmar</Text>
          </View>
        </View>
        {messages.map((message) => (
          <View key={message.id} onLayout={({ nativeEvent }) => place(message, nativeEvent.layout.y)}>
            {message.type === 'me' ? <View style={[local.bubble, local.mine]}><Text style={[styles.body, local.onMine]}>{message.text}</Text></View> : null}
            {message.type === 'norbi' ? <View accessibilityLiveRegion="polite" style={[local.bubble, local.his]}><Text style={styles.body}>{message.text}</Text></View> : null}
            {message.type === 'draft' ? <Draft intent={message.intent} /> : null}
            {message.type === 'go' ? (
              <Card><Text style={styles.body}>{GO[message.to].text}</Text><Button label={GO[message.to].label} onPress={() => router.push(GO[message.to].href)} /></Card>
            ) : null}
            {message.type === 'workout' ? <WorkoutStart request={message.request} busy={Boolean(live)} /> : null}
            {message.type === 'swapExercise' ? <ExerciseSwap text={message.text} /> : null}
            {message.type === 'exercises' ? (
              <Card title="Qual destes?">
                {message.list.map((entry) => <Row key={entry.id} label={entry.title} detail={`Último em ${formatDate(localDateKey(new Date(entry.lastTime)))}`} value="" hint="Mostra a carga e a maior marca" onPress={() => pickExercise(entry)} />)}
              </Card>
            ) : null}
            {message.type === 'nutri' ? <Nutri reply={message.reply} /> : null}
          </View>
        ))}
        {busy ? <View style={[local.bubble, local.his, styles.row]}><ActivityIndicator color={colors.gold} /><Text style={[styles.body, local.shrink]}>{busy}</Text></View> : null}
        {left === 0 ? <Muted>O limite da IA de hoje acabou. Anotar comida, trocar e ver seus dados continuam funcionando.</Muted> : null}
        <SyncStatus />
        {mode === null && !busy ? (
          <View style={local.chips}>
            <Chip label="Comi algo" onPress={() => start('comida')} />
            <Chip label="Trocar alimento" onPress={() => start('troca')} />
            <Chip label="Tirar dúvida" onPress={() => start('duvida')} />
          </View>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, local.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
        <TextInput
          accessibilityLabel="Escreva para o Norbi"
          autoFocus={Boolean(params.falar)}
          maxLength={300}
          multiline
          onChangeText={setText}
          onSubmitEditing={() => send(text)}
          placeholder={mode ? HINT[mode] : 'Escreva aqui'}
          placeholderTextColor={colors.muted}
          returnKeyType="send"
          style={[styles.input, local.input]}
          submitBehavior="submit"
          value={text}
        />
        <Button label="Enviar" busy={Boolean(busy)} disabled={!text.trim()} onPress={() => send(text)} />
      </View>
    </KeyboardAvoidingView>
  );
}

/** Primeira fala de cada atalho; na troca, já mostra o que dá para trocar hoje. */
function first(mode: Mode, snapshot: OrbeSnapshot): Body[] {
  if (!mode) return [{ type: 'norbi', opens: true, text: 'Oi! Conte o que comeu, peça uma troca ou pergunte, como “quanto falta de proteína hoje?”.' }];
  const said: Body = { type: 'norbi', opens: true, text: START[mode] };
  const swap = mode === 'troca' ? understand(snapshot, 'trocar alimento', null) : null;
  return swap?.kind === 'swap' ? [said, { type: 'draft', intent: swap }] : [said];
}

function Draft({ intent }: { intent: Extract<Intent, { kind: 'food' | 'meal' | 'swap' }> }) {
  if (intent.kind === 'food') return <FoodDraft date={intent.date} initial={intent.items} />;
  if (intent.kind === 'meal') return <MealDraft date={intent.date} title={intent.title} foods={intent.foods} />;
  return <SwapDraft places={intent.places} wanted={intent.wanted} />;
}

/** Leva o que já foi dito. A tela pergunta o que falta e sempre passa pelo cuidado com o corpo. */
function WorkoutStart({ request, busy }: { request: WorkoutRequest; busy: boolean }) {
  const styles = useStyles();
  const known = describeRequest(request);
  if (busy) return <Card><Text style={styles.body}>Você já tem um treino aberto. Vamos continuar?</Text><Button label="Continuar treino" onPress={() => router.push('/treino')} /></Card>;
  return (
    <Card title="Vamos montar o seu treino">
      {known ? <Text style={styles.body}>Entendi: {known}.</Text> : null}
      <Muted>{known ? 'Pergunto só o que falta, e você confere antes de começar.' : 'Você escolhe o objetivo, o tempo e o lugar.'}</Muted>
      <Button label="Montar treino" onPress={() => router.push({ pathname: '/novo-treino', params: { pedido: JSON.stringify(request) } })} />
    </Card>
  );
}

/** Procura ao desenhar, e não ao responder: as rotinas podem ainda estar carregando, ou mudar depois. */
function ExerciseSwap({ text }: { text: string }) {
  const styles = useStyles();
  const { live } = useLive();
  const { plans, routines } = useSaved();
  const [opened, setOpened] = useState(false);
  if (!plans || !routines) return <StateCard busy text="Procurando nos seus treinos…" />;
  const all: ExercisePlace[] = [
    ...(live && !live.finishedAt ? live.exercises.map(({ title, templateId }, index) => ({ title, where: 'No treino aberto agora', go: () => router.push({ pathname: '/exercicios', params: { live: String(index), from: templateId, fromTitle: title } }) })) : []),
    ...routines.flatMap((routine) => routine.exercises.map(({ title }, index) => ({ title, where: `Rotina ${routine.title}`, go: () => { openDraft(routine); router.push({ pathname: '/editar-rotina', params: { abrir: String(index) } }); } }))),
    ...plans.flatMap((plan) => plan.exercises.map(({ title }) => ({ title, where: `Treino ${plan.title}`, go: () => router.push({ pathname: '/novo-treino', params: { ver: plan.id } }) }))),
  ];
  const titles = new Set(findExercises(all.map(({ title }) => ({ id: title, title, sessions: 0, lastTime: '' })), text).map(({ title }) => title));
  const found = all.filter(({ title }) => titles.has(title));
  if (!found.length && opened) return <Card><Text style={styles.body}>Esse exercício não está mais nos seus treinos do Norbi.</Text></Card>;
  if (!found.length) {
    return <Card><Text style={styles.body}>{all.length ? 'Não achei esse exercício nos seus treinos do Norbi. Escreva “trocar” e o nome dele. Exemplo: “trocar o supino”.' : 'Você ainda não tem treino guardado no Norbi. Crie um primeiro e depois troque o que quiser.'}</Text></Card>;
  }
  return (
    <Card title="Onde você quer trocar?">
      {found.slice(0, 6).map(({ title, where, go }, key) => <Row key={key} label={title} detail={where} value="" hint="Abre para escolher outro exercício" onPress={() => { setOpened(true); go(); }} />)}
      {found.length > 6 ? <Muted>Há outros treinos com ele na aba Treino.</Muted> : null}
    </Card>
  );
}

function Nutri({ reply }: { reply: NutriReply }) {
  const styles = useStyles();
  return (
    <Card>
      <Text style={styles.body}>{reply.text}</Text>
      {reply.note ? <Muted>{reply.note}</Muted> : null}
      {reply.written ? <Muted>Texto escrito por IA, que pode errar. Não substitui um profissional.</Muted> : null}
      {reply.sources.length ? <More label="Ver as fontes"><SourceList sources={reply.sources} /></More> : null}
    </Card>
  );
}

function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  const local = useLocal();
  return <View style={local.chip}><Button variant="quiet" label={label} onPress={onPress} /></View>;
}

const useLocal = themed((colors) => ({
  bubble: { maxWidth: '88%', borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.purple },
  onMine: { color: colors.onPurple },
  his: { alignSelf: 'flex-start', backgroundColor: colors.cardElevated },
  shrink: { flexShrink: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexGrow: 1, flexBasis: '45%' },
  footer: { flexDirection: 'row', alignItems: 'flex-end' },
  input: { flex: 1, minWidth: 0, fontSize: 18, fontWeight: '400', paddingVertical: spacing.sm + 4, maxHeight: 140 },
}));

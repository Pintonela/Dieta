import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, AppState, KeyboardAvoidingView, Modal, PanResponder, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Norbi, type Mood } from '@/components/norbi';
import { BAR_HEIGHT } from '@/components/tab-bar';
import { Button, LinkButton, Muted, Row, useStyles } from '@/components/ui';
import { useLive } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { trainedWeeks } from '@/domain/consistency';
import { humorOf, type Humor } from '@/domain/humor';
import { stageOf } from '@/domain/norbi-art';
import { themed, radius, spacing, useColors } from '@/theme';

const SIZE = 72;
const MOODS: Record<Humor, Mood> = { fogo: 'fogo', feliz: 'festa', bem: 'oi', bravo: 'bravo', gelado: 'gelado' };
const SEEN: Record<Humor, string> = { fogo: 'está em chamas com a sua ofensiva', feliz: 'está feliz', bem: 'está bem', bravo: 'está bravo de saudade', gelado: 'está congelado' };
const TIPS: Record<string, string> = {
  '/': 'Terminou de comer? Toque em “Comi tudo” que eu faço as contas.',
  '/planejar': 'Quer mudar uma comida? Toque nela. Se preferir, monto a dieta com você.',
  '/treinos': 'Escolha uma rotina e marque cada série. Eu conto o descanso.',
  '/evolucao': 'O que vale é o caminho, não um dia só. Registre suas medidas de vez em quando.',
  '/mais': 'Aqui está a minha história e a fase em que estou.',
};

/** Deixa o Norbi ser arrastado sem sair da tela. Um toque curto abre a ajuda. */
function createDrag() {
  const move = new Animated.ValueXY({ x: 0, y: 0 });
  const drag = { x: 0, y: 0, dx: 0, dy: 0, maxX: 0, maxY: 0, open: () => {} };
  const inside = (value: number, max: number) => Math.min(0, Math.max(-max, value));
  const settle = () => {
    drag.x = inside(drag.x + drag.dx, drag.maxX);
    drag.y = inside(drag.y + drag.dy, drag.maxY);
    drag.dx = 0;
    drag.dy = 0;
    move.setValue({ x: drag.x, y: drag.y });
  };
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.hypot(dx, dy) > 8,
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => Math.hypot(dx, dy) > 8,
    onPanResponderMove: (_, { dx, dy }) => {
      drag.dx = dx;
      drag.dy = dy;
      move.setValue({ x: inside(drag.x + dx, drag.maxX), y: inside(drag.y + dy, drag.maxY) });
    },
    onPanResponderRelease: settle,
    onPanResponderTerminate: settle,
  });
  return { move, handlers: pan.panHandlers, limit: (maxX: number, maxY: number) => { drag.maxX = Math.max(0, maxX); drag.maxY = Math.max(0, maxY); settle(); } };
}

/** O Norbi flutuante das abas: ajudante do app e porta de entrada da conversa. */
export function Helper() {
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { snapshot, training } = useOrbe();
  const { live } = useLive();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [drag] = useState(createDrag);
  const [now, setNow] = useState(() => new Date());
  // O app pode voltar do segundo plano em outro dia.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') setNow(new Date()); });
    return () => listener.remove();
  }, []);
  if (!snapshot) return null;

  const { trained, total } = trainedWeeks(training, snapshot.measurements[0]);
  const stage = stageOf(trained);
  const { humor, title, text, score, diet, training: sessions, streak } = humorOf(snapshot, training, now, Boolean(live));
  // Bravo ou gelado aparece em todas as abas; bem-humorado, ele entra no clima de cada uma.
  const face = humor === 'bem' && path === '/treinos' ? 'forte' : MOODS[humor];
  const sulking = humor === 'bravo' || humor === 'gelado';
  const go = (href: Parameters<typeof router.push>[0]) => {
    setOpen(false);
    router.push(href);
  };
  const talk = () => {
    if (!typed.trim()) return;
    setTyped('');
    go({ pathname: '/conversa', params: { texto: typed.trim() } });
  };
  const start = (modo: string) => go({ pathname: '/conversa', params: { modo } });
  return (
    <>
      {/* Metade dele fica fora da tela, para não cobrir números. O corte evita que a página alargue no navegador. */}
      <View pointerEvents="box-none" style={local.clip}>
      <Animated.View
        {...drag.handlers}
        onLayout={() => drag.limit(width - SIZE / 2, height - insets.top - insets.bottom - BAR_HEIGHT - SIZE - spacing.xl * 2)}
        style={[local.float, { bottom: BAR_HEIGHT + insets.bottom + spacing.lg, transform: drag.move.getTranslateTransform() }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Norbi, ajudante. Ele ${SEEN[humor]}`} accessibilityHint="Abre a ajuda e as perguntas" onPress={() => { setNow(new Date()); setOpen(true); }} style={({ pressed }) => [local.face, pressed && local.pressed]}>
          <Norbi mood={face} size={64} stage={stage} />
        </Pressable>
      </Animated.View>
      </View>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior="padding" style={local.fill}>
        <Pressable accessibilityLabel="Fechar a ajuda" onPress={() => setOpen(false)} style={local.shade} />
        {/* Com letra grande, o conteúdo rola em vez de sair da tela. */}
        <ScrollView accessibilityViewIsModal keyboardShouldPersistTaps="handled" style={[local.sheet, { maxHeight: height - insets.top - spacing.xl }]} contentContainerStyle={[local.sheetContent, { paddingBottom: insets.bottom + spacing.md }]}>
          <View style={styles.row}>
            <Norbi mood={MOODS[humor]} size={120} stage={stage} />
            <View style={[styles.rowLabel, local.bubble]}>
              <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
              <Text style={styles.body}>{live ? 'Seu treino está aberto. Vamos continuar?' : sulking || humor === 'feliz' || humor === 'fogo' ? text : TIPS[path] ?? TIPS['/']}</Text>
            </View>
          </View>
          <TextInput accessibilityLabel="Escreva para o Norbi" maxLength={300} onChangeText={setTyped} onSubmitEditing={talk} placeholder="Escreva: comi 2 ovos…" placeholderTextColor={colors.muted} returnKeyType="send" style={[styles.input, local.input]} value={typed} />
          {typed.trim() ? <Button label="Enviar" onPress={talk} /> : (
            <View style={local.grid}>
              {[
                { label: 'Comi algo', icon: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' } as const, onPress: () => start('comida') },
                { label: 'Trocar alimento', icon: { ios: 'arrow.left.arrow.right', android: 'swap_horiz', web: 'swap_horiz' } as const, onPress: () => start('troca') },
                { label: live ? 'Continuar treino' : 'Montar treino', icon: { ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' } as const, onPress: () => go(live ? '/treino' : '/novo-treino') },
                { label: 'Tirar dúvida', icon: { ios: 'questionmark.bubble', android: 'forum', web: 'forum' } as const, onPress: () => start('duvida') },
              ].map((entry) => <View key={entry.label} style={local.cell}><Button variant="quiet" {...entry} /></View>)}
            </View>
          )}
          {streak >= 2 ? <Row strong label="Ofensiva" detail="Dias seguidos com dieta ou treino" value={`${streak} dias`} /> : null}
          {score !== null ? (
            <Row label="Sua constância em 7 dias" value={`${score} de 100`}
              detail={[diet ? `Dieta registrada: ${diet.done} de ${diet.days} ${diet.days === 1 ? 'dia' : 'dias'}` : null, sessions ? `Treino: ${sessions.done} de ${sessions.goal} dias` : null].filter(Boolean).join('\n')} />
          ) : null}
          <LinkButton label="Montar minha dieta" onPress={() => go({ pathname: '/nutri', params: { aba: 'diet' } })} />
          {total ? <Muted>{stage === 4 ? 'Virei guerreiro com você' : 'Eu evoluo com você'}: {trained} das últimas {total} semanas com treino.</Muted> : null}
          <LinkButton label="Fechar" onPress={() => setOpen(false)} />
        </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const useLocal = themed((colors) => ({
  clip: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' },
  float: { userSelect: 'none', position: 'absolute', right: -SIZE / 2, width: SIZE, height: SIZE },
  face: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.goldSoft, backgroundColor: colors.cardElevated, boxShadow: '0 6px 16px rgba(0, 0, 0, 0.45)' },
  pressed: { transform: [{ scale: 0.94 }] },
  fill: { flex: 1 },
  input: { fontSize: 18, fontWeight: '400' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  cell: { flexGrow: 1, flexBasis: '45%' },
  shade: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  sheet: { flexGrow: 0, width: '100%', maxWidth: 720, alignSelf: 'center', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, backgroundColor: colors.surface },
  sheetContent: { gap: spacing.md, padding: spacing.md },
  bubble: { gap: spacing.xs },
}));

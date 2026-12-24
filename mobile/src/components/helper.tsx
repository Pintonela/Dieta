import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, AppState, Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Norbi, type Growth, type Mood } from '@/components/norbi';
import { BAR_HEIGHT } from '@/components/tab-bar';
import { Button, MenuTile, Muted, Row, useStyles } from '@/components/ui';
import { useLive } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { consistencyOf } from '@/domain/consistency';
import { humorOf, type Humor } from '@/domain/humor';
import { themed, radius, spacing } from '@/theme';

const SIZE = 72;
const MOODS: Record<Humor, Mood> = { feliz: 'festa', bem: 'oi', bravo: 'bravo', gelado: 'gelado' };
const SEEN: Record<Humor, string> = { feliz: 'está feliz', bem: 'está bem', bravo: 'está bravo de saudade', gelado: 'está congelado' };
const TIPS: Record<string, string> = {
  '/': 'Terminou de comer? Toque em “Comi tudo” que eu faço as contas.',
  '/planejar': 'Quer mudar uma comida? Toque nela. Se preferir, monto a dieta com você.',
  '/treinos': 'Escolha uma rotina e marque cada série. Eu conto o descanso.',
  '/evolucao': 'O que vale é o caminho, não um dia só. Registre suas medidas de vez em quando.',
  '/mais': 'Aqui ficam a sua conta e os seus dados.',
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

/** O Norbi flutuante das abas: ajudante do app e porta de entrada da IA. */
export function Helper() {
  const styles = useStyles();
  const local = useLocal();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { snapshot, training } = useOrbe();
  const { live } = useLive();
  const [open, setOpen] = useState(false);
  const [drag] = useState(createDrag);
  const [now, setNow] = useState(() => new Date());
  // O app pode voltar do segundo plano em outro dia.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') setNow(new Date()); });
    return () => listener.remove();
  }, []);
  if (!snapshot) return null;

  const weeks = training ? consistencyOf(training, snapshot.measurements[0])?.weeks ?? [] : [];
  const trained = weeks.filter(({ days }) => days).length;
  const growth: Growth = trained >= 6 ? 3 : trained >= 3 ? 2 : 1;
  const { humor, title, text, score, diet, training: sessions } = humorOf(snapshot, training, now, Boolean(live));
  // Bravo ou gelado aparece em todas as abas; bem-humorado, ele entra no clima de cada uma.
  const face = humor === 'bem' && path === '/treinos' ? 'forte' : MOODS[humor];
  const sulking = humor === 'bravo' || humor === 'gelado';
  const go = (href: Parameters<typeof router.push>[0]) => {
    setOpen(false);
    router.push(href);
  };
  return (
    <>
      <Animated.View
        {...drag.handlers}
        onLayout={() => drag.limit(width - SIZE - spacing.md * 2, height - insets.top - insets.bottom - BAR_HEIGHT - SIZE - spacing.xl * 2)}
        style={[local.float, { bottom: BAR_HEIGHT + insets.bottom + spacing.lg, transform: drag.move.getTranslateTransform() }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Norbi, ajudante. Ele ${SEEN[humor]}`} accessibilityHint="Abre a ajuda e as perguntas" onPress={() => { setNow(new Date()); setOpen(true); }} style={({ pressed }) => [local.face, pressed && local.pressed]}>
          <Norbi mood={face} size={60} growth={growth} />
        </Pressable>
      </Animated.View>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Fechar a ajuda" onPress={() => setOpen(false)} style={local.shade} />
        {/* Com letra grande, o conteúdo rola em vez de sair da tela. */}
        <ScrollView accessibilityViewIsModal style={[local.sheet, { maxHeight: height - insets.top - spacing.xl }]} contentContainerStyle={[local.sheetContent, { paddingBottom: insets.bottom + spacing.md }]}>
          <View style={styles.row}>
            <Norbi mood={MOODS[humor]} size={104} growth={growth} />
            <View style={[styles.rowLabel, local.bubble]}>
              <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
              <Text style={styles.body}>{live ? 'Seu treino está aberto. Vamos continuar?' : sulking || humor === 'feliz' ? text : TIPS[path] ?? TIPS['/']}</Text>
            </View>
          </View>
          {score !== null ? (
            <Row label="Sua constância em 7 dias" value={`${score} de 100`}
              detail={[diet ? `Dieta registrada: ${diet.done} de ${diet.days} ${diet.days === 1 ? 'dia' : 'dias'}` : null, sessions ? `Treino: ${sessions.done} de ${sessions.goal} dias` : null].filter(Boolean).join('\n')} />
          ) : null}
          <MenuTile highlight icon={{ ios: 'questionmark.bubble', android: 'forum', web: 'forum' }} label="Perguntar" detail="Dieta e treino, com as fontes" onPress={() => go({ pathname: '/nutri', params: { aba: 'ask' } })} />
          <MenuTile icon={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }} label="Montar minha dieta" onPress={() => go({ pathname: '/nutri', params: { aba: 'diet' } })} />
          <MenuTile icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} label={live ? 'Continuar treino' : 'Criar um treino'} onPress={() => go(live ? '/treino' : '/novo-treino')} />
          {weeks.length ? <Muted>Meu broto cresce com você: {trained} das últimas {weeks.length} semanas com treino.</Muted> : null}
          <Button variant="quiet" label="Fechar" onPress={() => setOpen(false)} />
        </ScrollView>
      </Modal>
    </>
  );
}

const useLocal = themed((colors) => ({
  float: { userSelect: 'none', position: 'absolute', right: spacing.md, width: SIZE, height: SIZE },
  face: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.goldSoft, backgroundColor: colors.cardElevated, boxShadow: '0 6px 16px rgba(0, 0, 0, 0.45)' },
  pressed: { transform: [{ scale: 0.94 }] },
  shade: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  sheet: { flexGrow: 0, width: '100%', maxWidth: 720, alignSelf: 'center', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, backgroundColor: colors.surface },
  sheetContent: { gap: spacing.md, padding: spacing.md },
  bubble: { gap: spacing.xs },
}));

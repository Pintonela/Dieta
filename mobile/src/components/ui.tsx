import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from '@/components/symbol';
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconBadge } from '@/components/icon-badge';
import { BAR_HEIGHT } from '@/components/tab-bar';
import { Norbi, type Mood, type Scene } from '@/components/norbi';
import { NorbiScene } from '@/components/norbi-scene';
import { Touch } from '@/components/touch';
import { useOrbe } from '@/data/orbe-provider';
import { signIn, signOut } from '@/data/session';
import { SESSION_HELP } from '@/domain/session-help';
import { sumFiber, sumMacros, type FoodItem, type Macros, type OrbeSnapshot } from '@/domain/orbe-state';
import { tap } from '@/data/touch-feedback';
import { BRAND, useColors, themed, radius, spacing } from '@/theme';

export type Icon = SymbolViewProps['name'];

export const formatNumber = (value: number, digits = 0) => {
  const [integer, decimal] = value.toFixed(digits).split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimal ? `${grouped},${decimal}` : grouped;
};

/** Barra das telas internas. Fica fora da rolagem para o caminho de volta estar sempre à mão. */
export function BackBar({ onBack }: { onBack: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.backBar, { paddingTop: insets.top }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={onBack} style={({ pressed }) => [styles.edit, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={colors.text} size={24} />
      </Pressable>
      <Text style={styles.brand}>{BRAND}</Text>
    </View>
  );
}

/** Título da tela, com o Norbi ao lado quando há `mood` ou `scene`. */
export function Heading({ title, subtitle, brand, mood, scene }: { title: string; subtitle?: string; brand?: boolean; mood?: Mood; scene?: Scene }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <View style={styles.rowLabel}>
        {brand ? <Text style={styles.brand}>{BRAND}</Text> : null}
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.muted}>{subtitle}</Text> : null}
      </View>
      {scene ? <NorbiScene scene={scene} /> : mood ? <Norbi mood={mood} size={84} /> : null}
    </View>
  );
}

/** Espaço no fim das abas para o último cartão subir acima da barra e do Norbi flutuantes. */
export const UNDER_BAR = BAR_HEIGHT + 104;

/** Um aviso no rodapé não mostra qual pergunta ficou sem resposta: a tela rola até a primeira delas. */
type Box = ComponentRef<typeof View>;
const Missing = createContext<{ tries: number; show: (field: Box) => void }>({ tries: 0, show: () => {} });
/** Para as perguntas obrigatórias: devolve a referência do campo e se ele deve aparecer destacado. */
export function useMissing(empty: boolean) {
  const { tries, show } = useContext(Missing);
  const field = useRef<Box>(null);
  const seen = useRef(0);
  useEffect(() => {
    if (tries === seen.current) return;
    seen.current = tries;
    if (tries && empty && field.current) show(field.current);
  }, [tries, empty, show]);
  return { field, missing: empty && tries > 0 };
}

/** Com `onBack`, a tela ganha a barra fixa de volta. `footer` fica fixo embaixo, para a ação principal estar sempre à mão. */
export function Screen({ title, subtitle, mood, scene, onBack, footer, tries = 0, toEnd = 0, children }: { /** Vezes em que a pessoa tentou seguir com pergunta sem resposta. */ tries?: number; /** A cada mudança, a tela rola até o fim. */ toEnd?: number; title: string; subtitle?: string; mood?: Mood; scene?: Scene; onBack?: () => void; footer?: ReactNode; children: ReactNode }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const inner = useRef<Box>(null);
  const highest = useRef<{ tries: number; y: number }>({ tries: 0, y: 0 });
  const [seek] = useState(() => (field: Box) => {
    if (!inner.current) return;
    field.measureLayout(inner.current, (_x, y) => {
      const now = Date.now();
      // Várias perguntas em falta avisam juntas: vale a de cima.
      if (now - highest.current.tries < 400 && highest.current.y <= y) return;
      highest.current = { tries: now, y };
      scroll.current?.scrollTo({ y: Math.max(0, y - spacing.lg), animated: true });
    });
  });
  useEffect(() => {
    if (toEnd) scroll.current?.scrollToEnd({ animated: true });
  }, [toEnd]);
  const content = (
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={styles.screen} contentContainerStyle={[styles.content, onBack ? { paddingTop: spacing.sm } : { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + UNDER_BAR }]}>
      <Heading title={title} subtitle={subtitle} brand={!onBack} mood={mood} scene={scene} />
      <View ref={inner} collapsable={false} style={styles.stack}><Missing.Provider value={{ tries, show: seek }}>{children}</Missing.Provider></View>
    </ScrollView>
  );
  if (!onBack && !footer) return content;
  return (
    <View style={styles.screen}>
      {onBack ? <BackBar onBack={onBack} /> : null}
      {content}
      {footer ? <Footer>{footer}</Footer> : null}
    </View>
  );
}

function Footer({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>{children}</View>;
}

/** Com `help`, a explicação longa fica atrás do "?" e só aparece quando a pessoa pede. */
export function Card({ title, help, children }: { title?: string; help?: string; children: ReactNode }) {
  const styles = useStyles();
  const [explaining, setExplaining] = useState(false);
  return (
    <View style={styles.card}>
      {title || help ? (
        <View style={styles.row}>
          <Text accessibilityRole="header" style={[styles.cardTitle, styles.rowLabel]}>{title}</Text>
          {help ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Explicar${title ? ` ${title}` : ''}`} accessibilityState={{ expanded: explaining }} aria-expanded={explaining} onPress={() => setExplaining(!explaining)} style={({ pressed }) => [styles.help, pressed && styles.pressed]}>
              <Text style={styles.linkLabel}>{explaining ? '×' : '?'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {help && explaining ? <Muted>{help}</Muted> : null}
      {children}
    </View>
  );
}

/** Conteúdo secundário recolhido: a pessoa abre se quiser. */
export function More({ label, children }: { label: string; children: ReactNode }) {
  const colors = useColors();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.more}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(!open)} style={({ pressed }) => [styles.checkRow, styles.pressRow, pressed && styles.pressed]}>
        <Text style={[styles.linkLabel, styles.rowLabel]}>{label}</Text>
        <SymbolView name={open ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' } : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} tintColor={colors.purpleBright} size={28} />
      </Pressable>
      {open ? children : null}
    </View>
  );
}

/** Bloco grande de menu, com ícone: leva a outra tela. `highlight` marca o mais importante. */
export function MenuTile({ icon, label, detail, onPress, highlight }: { icon: Icon; label: string; detail?: string; onPress: () => void; highlight?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Touch accessibilityRole="button" onPress={onPress} style={[styles.tile, highlight && styles.tileOn]}>
      <IconBadge icon={icon} />
      <View style={styles.rowLabel}>
        <Text style={styles.tileLabel}>{label}</Text>
        {detail ? <Text style={styles.small}>{detail}</Text> : null}
      </View>
      <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={colors.muted} size={24} />
    </Touch>
  );
}

/** Dois por linha, para a tela caber sem rolar muito. Com letra grande, cada um ocupa a linha toda. */
export function TileGrid({ tiles }: { tiles: { icon: Icon; label: string; onPress: () => void }[] }) {
  const styles = useStyles();
  const big = useWindowDimensions().fontScale > 1.3;
  return (
    <View style={styles.grid}>
      {tiles.map(({ icon, label, onPress }) => (
        <Touch key={label} accessibilityRole="button" onPress={onPress} style={[styles.gridTile, big && styles.gridWide]}>
          <IconBadge icon={icon} />
          <Text style={styles.gridLabel}>{label}</Text>
        </Touch>
      ))}
    </View>
  );
}

/** Carregando, vazio ou erro: o Norbi, uma frase e no máximo um botão. */
export function StateCard({ text, busy, action, onPress }: { text: string; busy?: boolean; action?: string; onPress?: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={[styles.card, styles.state]}>
      <Norbi mood={busy ? 'oi' : action ? 'duvida' : 'dorme'} size={96} />
      {busy ? <ActivityIndicator color={colors.gold} size="large" /> : null}
      <Text style={[styles.body, styles.centered]}>{text}</Text>
      {action && onPress ? <View style={styles.wide}><Button label={action} onPress={onPress} /></View> : null}
    </View>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.muted}>{children}</Text>;
}

/** Com `onPress`, a linha inteira abre o que ela mostra. */
export function Row({ label, detail, value, strong, onPress, hint }: {
  label: string; detail?: string; value: string; strong?: boolean; onPress?: () => void; hint?: string;
}) {
  const { fontScale } = useWindowDimensions();
  const colors = useColors();
  const styles = useStyles();
  if (onPress) {
    return (
      <Pressable accessibilityRole="button" accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [styles.checkRow, styles.pressRow, pressed && styles.pressed]}>
        <View style={styles.rowLabel}><Row label={label} detail={detail} value={value} strong={strong} /></View>
        <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={colors.purpleBright} size={26} />
      </Pressable>
    );
  }
  // Com letra grande ou valor comprido, ele desce: ao lado, ele esmagaria o nome.
  const tall = fontScale > 1.3 || value.length * fontScale > 20;
  return (
    <View accessible={process.env.EXPO_OS !== 'web'}>
      {/* O valor fica na linha do nome; a explicação usa a largura toda, embaixo. */}
      <View style={[styles.row, { alignItems: 'baseline' }, tall && { flexDirection: 'column', alignItems: 'stretch', gap: spacing.xs }]}>
        <Text style={[strong ? styles.cardTitle : styles.body, !tall && styles.rowLabel]}>{label}</Text>
        <Text style={[styles.value, { flexShrink: 1 }]}>{value}</Text>
      </View>
      {detail ? <Text style={styles.small}>{detail}</Text> : null}
    </View>
  );
}

/** Linha de alimento que marca ou desmarca o consumo e, com `onEdit`, abre a edição da quantidade. */
export function CheckRow({ label, detail, value, checked, onPress, onEdit }: {
  label: string; detail?: string; value: string; checked: boolean; onPress: () => void; onEdit?: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.row}>
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${label}${detail ? `, ${detail}` : ''}, ${value}`}
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [styles.row, styles.rowLabel, styles.checkRow, pressed && styles.pressed]}>
      <View style={[styles.check, checked && styles.checkOn]}>{checked ? <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} tintColor={colors.onAction} size={26} /> : null}</View>
      <View style={styles.rowLabel}>
        <Text style={styles.body}>{label}</Text>
        <Text style={styles.small}>{detail ? `${detail} · ` : ''}{value}</Text>
      </View>
    </Pressable>
    {onEdit ? (
      <Pressable accessibilityRole="button" accessibilityLabel={`Editar ${label}`} onPress={onEdit} style={({ pressed }) => [styles.edit, styles.pencil, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={colors.purpleBright} size={26} />
      </Pressable>
    ) : null}
    </View>
  );
}

/** Situação do envio das alterações. */
export function SyncStatus() {
  const { pendingCount, syncStatus, syncMessage, retrySync } = useOrbe();
  if (!pendingCount && syncStatus !== 'login') return syncMessage ? <View accessibilityLiveRegion="polite"><Muted>{syncMessage}</Muted></View> : null;
  return (
    <>
      <View accessibilityLiveRegion="polite"><Muted>{syncMessage ?? `Enviando ${pendingCount} ${pendingCount === 1 ? 'alteração' : 'alterações'}…`}</Muted></View>
      {syncStatus === 'login' ? <Button label="Entrar de novo" onPress={() => router.push('/conectar')} /> : null}
      {syncStatus === 'failed' ? <Button variant="quiet" label="Tentar enviar de novo" onPress={retrySync} /> : null}
    </>
  );
}

export function MacroRow({ macros }: { macros: Macros }) {
  const colors = useColors();
  const styles = useStyles();
  const entries = [
    { label: 'Proteína', value: macros.protein, color: colors.protein },
    { label: 'Carbo', spoken: 'Carboidratos', value: macros.carbs, color: colors.carbs },
    { label: 'Gorduras', value: macros.fat, color: colors.fat },
  ];
  return (
    <View style={styles.macros}>
      {entries.map((entry) => (
        <View key={entry.label} accessible accessibilityLabel={`${entry.spoken ?? entry.label}: ${formatNumber(entry.value)} gramas`} style={styles.macro}>
          <View style={[styles.macroMark, { backgroundColor: entry.color }]} />
          <Text maxFontSizeMultiplier={1.2} style={styles.small}>{entry.label}</Text>
          <Text maxFontSizeMultiplier={1.2} style={styles.value}>{formatNumber(entry.value)} g</Text>
        </View>
      ))}
    </View>
  );
}

/** Proteína, carboidratos, gorduras e fibras lado a lado. Com `eaten`, mostra também quanto já foi. */
export function MacroStrip({ items, eaten }: { items: FoodItem[]; eaten?: FoodItem[] }) {
  const { fontScale } = useWindowDimensions();
  const colors = useColors();
  const styles = useStyles();
  const [planned, consumed] = [sumMacros(items), sumMacros(eaten ?? [])];
  const [fiber, fiberEaten] = [sumFiber(items), sumFiber(eaten ?? [])];
  const entries = [
    { label: 'Proteína', eaten: consumed.protein, total: planned.protein, color: colors.protein },
    { label: 'Carbo', spoken: 'Carboidratos', eaten: consumed.carbs, total: planned.carbs, color: colors.carbs },
    { label: 'Gordura', eaten: consumed.fat, total: planned.fat, color: colors.fat },
    { label: 'Fibras', eaten: fiberEaten.grams, total: fiber.known ? fiber.grams : null, color: colors.fiber },
  ];
  return (
    <>
      <View style={[styles.strip, fontScale > 1.1 && { flexWrap: 'wrap' }]}>
        {entries.map(({ label, spoken = label, eaten: done, total, color }) => (
          <View key={label} accessible style={[styles.stripItem, fontScale > 1.1 && { flexBasis: '45%', flexGrow: 1 }]}
            accessibilityLabel={total === null ? `${spoken}: não informado` : eaten ? `${spoken}: ${formatNumber(done)} de ${formatNumber(total)} gramas` : `${spoken}: ${formatNumber(total)} gramas`}>
            <Text style={styles.small} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</Text>
            <Text style={styles.value} numberOfLines={1} maxFontSizeMultiplier={1.2}>{total === null ? '—' : `${formatNumber(eaten ? done : total)} g`}</Text>
            {eaten && total !== null ? <Text style={styles.small} numberOfLines={1} maxFontSizeMultiplier={1.2}>de {formatNumber(total)}</Text> : null}
            <View style={styles.stripTrack}><View style={[styles.stripFill, { backgroundColor: color, width: `${!eaten ? 100 : total ? Math.min(100, (done / total) * 100) : 0}%` }]} /></View>
          </View>
        ))}
      </View>
      {fiber.known && !fiber.complete ? <Muted>Nem todo alimento informa as fibras: o total pode ser maior.</Muted> : null}
    </>
  );
}

/** `primary` é a ação da tela, uma por vez; `quiet`, as outras; `danger` apaga ou perde dados. `busy` bloqueia o toque repetido. */
export function Button({ label, spoken, onPress, variant = 'primary', icon, disabled, busy }: {
  label: string; /** O que o leitor de tela diz, quando o texto do botão é curto demais. */ spoken?: string; onPress: () => void; variant?: 'primary' | 'quiet' | 'danger'; icon?: Icon; disabled?: boolean; busy?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  const off = Boolean(disabled || busy);
  const ink = variant === 'primary' ? colors.onAction : variant === 'danger' ? colors.danger : colors.text;
  return (
    <Touch
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled: off, busy: Boolean(busy) }}
      aria-busy={Boolean(busy)}
      disabled={off}
      onPress={onPress}
      style={[styles.button, variant !== 'primary' && styles.buttonQuiet, variant === 'danger' && styles.buttonDanger, disabled && styles.off]}>
      {busy ? <ActivityIndicator color={ink} /> : icon ? <SymbolView name={icon} tintColor={ink} size={24} /> : null}
      {/* Uma palavra só nunca se parte: com a letra grande do celular, ela encolhe até caber. */}
      <Text {...(fontScale > 1.3 && !label.includes(' ') ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.5 } : {})} style={[styles.buttonLabel, { color: ink }]}>{label}</Text>
    </Touch>
  );
}

/** Ação secundária, sem fundo, para não competir com a principal. */
export function LinkButton({ label, spoken, onPress }: { label: string; /** Para o leitor de tela, quando há vários iguais. */ spoken?: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken ?? label} onPress={onPress} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text style={[styles.linkLabel, styles.linkLine, styles.centered]}>{label}</Text>
    </Pressable>
  );
}

/** Ação que substitui ou apaga dados: o primeiro toque explica, o segundo confirma. */
export function ConfirmButton({ label, explanation, confirm, calm, onConfirm }: { /** Nada se perde ao confirmar: sem o vermelho de perigo. */ calm?: boolean; label: string; explanation: string; confirm: string; onConfirm: () => void }) {
  const styles = useStyles();
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button variant="quiet" label={label} onPress={() => setAsking(true)} />;
  return (
    <View style={styles.section}>
      <Muted>{explanation}</Muted>
      <Button variant={calm ? 'primary' : 'danger'} label={confirm} onPress={() => { setAsking(false); onConfirm(); }} />
      <Button variant="quiet" label="Cancelar" onPress={() => setAsking(false)} />
    </View>
  );
}

export const Alert = ({ children }: { children: string | null }) => {
  const styles = useStyles();
  return (children ? <Text accessibilityRole="alert" style={styles.error}>{children}</Text> : null);
};

export function ErrorMessage() {
  const styles = useStyles();
  const { error } = useOrbe();
  return error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null;
}

/** Mostra o conteúdo quando há dados; caso contrário, orienta a importação. */
export function WithSnapshot({ children }: { children: (snapshot: OrbeSnapshot) => ReactNode }) {
  const colors = useColors();
  const { loading, snapshot, sessionIssue, importBackup } = useOrbe();
  if (loading) return <ActivityIndicator color={colors.gold} />;
  if (snapshot) return children(snapshot);
  if (sessionIssue) {
    const { title, text, action } = SESSION_HELP[sessionIssue];
    return (
      <Card title={title}>
        <Muted>{text}</Muted>
        {signIn ? <Button label={action} onPress={signIn} /> : null}
        {sessionIssue === 'denied' && signOut ? <Button variant="quiet" label="Sair e usar outro e-mail" onPress={signOut} /> : null}
        <ErrorMessage />
      </Card>
    );
  }
  return (
    <Card title="Traga seus dados">
      <Muted>
        Entre com o seu e-mail convidado para começar ou buscar seus dados, ou escolha um arquivo de backup.
      </Muted>
      <Button label="Entrar e buscar da nuvem" onPress={() => router.push('/conectar')} />
      <Button variant="quiet" label="Importar backup" onPress={importBackup} />
      <ErrorMessage />
    </Card>
  );
}

export const useStyles = themed((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  stack: { gap: spacing.md },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  /** Espaço para o Norbi flutuante não cobrir o último botão das abas. */
  backBar: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: spacing.xs, backgroundColor: colors.background },
  brand: { color: colors.gold, fontSize: 15, fontWeight: '700', letterSpacing: 2 },
  title: { color: colors.text, fontSize: 32, lineHeight: 40, fontWeight: '800', letterSpacing: -0.5, marginTop: spacing.xs },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    boxShadow: colors.lift,
    padding: spacing.md,
    gap: spacing.md,
  },
  cardTitle: { color: colors.text, fontSize: 19, fontWeight: '700' },
  mealTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  mealKcal: { color: colors.goldSoft, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  body: { color: colors.text, fontSize: 17, lineHeight: 24 },
  muted: { color: colors.muted, fontSize: 16, lineHeight: 23 },
  small: { color: colors.muted, fontSize: 16, marginTop: 2 },
  value: { color: colors.text, fontSize: 17, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowLabel: { flex: 1 },
  checkRow: { minHeight: 56 },
  pressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  edit: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  /** Fundo do lápis: mostra que é um botão. */
  pencil: { borderRadius: 24, backgroundColor: colors.cardElevated },
  input: { minHeight: 56, borderRadius: radius.md, borderWidth: 1, borderColor: colors.purpleBright, backgroundColor: colors.surface, color: colors.text, fontSize: 24, fontWeight: '700', paddingHorizontal: spacing.md },
  check: { width: 38, height: 38, borderRadius: 19, borderWidth: 2.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.action, borderColor: colors.goldSoft },
  checkMark: { color: colors.onAction, fontSize: 21, fontWeight: '800', lineHeight: 24 },
  macroMark: { width: 24, height: 4, borderRadius: 2 },
  big: { color: colors.text, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  unit: { color: colors.muted, fontSize: 16, fontWeight: '400' },
  section: { gap: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  macros: { flexDirection: 'row', gap: spacing.sm },
  macro: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.sm, alignItems: 'center', gap: 2 },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: colors.track, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  strip: { flexDirection: 'row', gap: spacing.xs },
  stripItem: { flex: 1, minWidth: 0, gap: 2 },
  stripTrack: { height: 6, marginTop: 4, borderRadius: 3, backgroundColor: colors.track, overflow: 'hidden' },
  stripFill: { height: 6, borderRadius: 3 },
  button: { minHeight: 60, borderRadius: radius.md, backgroundColor: colors.action, flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  buttonQuiet: { minHeight: 56, backgroundColor: colors.cardElevated, borderWidth: 1, borderColor: colors.outline },
  buttonDanger: { borderColor: colors.danger, backgroundColor: 'transparent' },
  off: { opacity: 0.4 },
  footer: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  help: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: colors.purpleBright, alignItems: 'center', justifyContent: 'center' },
  more: { gap: spacing.md },
  tile: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, boxShadow: colors.lift },
  tileOn: { borderWidth: 2, borderColor: colors.goldSoft, backgroundColor: colors.cardElevated },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  gridTile: { flexGrow: 1, flexBasis: '45%', minHeight: 96, justifyContent: 'space-between', gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, boxShadow: colors.lift },
  gridWide: { flexBasis: '100%' },
  gridLabel: { color: colors.text, fontSize: 17, fontWeight: '700' },
  tileLabel: { color: colors.text, fontSize: 19, fontWeight: '700' },
  state: { alignItems: 'center', paddingVertical: spacing.lg },
  centered: { textAlign: 'center' },
  wide: { alignSelf: 'stretch' },
  link: { minHeight: 48, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  linkLabel: { color: colors.purpleBright, fontSize: 17, fontWeight: '700' },
  /** O sublinhado mostra que o texto pode ser tocado. */
  linkLine: { textDecorationLine: 'underline' },
  buttonLabel: { flexShrink: 1, textAlign: 'center', color: colors.onAction, fontSize: 18, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  error: { color: colors.danger, fontSize: 16, lineHeight: 23 },
}));

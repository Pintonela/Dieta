import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { Choice, TextField } from '@/components/form';
import { Alert, Button, Card, LinkButton, Muted, Screen, StateCard, useStyles } from '@/components/ui';
import { useSaved } from '@/data/use-saved';
import { groupRoutines, MAX_GROUP_NAME, moveGroup, moveRoutine, putInGroup, renameGroup, type RoutineGroup } from '@/domain/routine-groups';
import type { Routine } from '@/domain/training';
import { radius, spacing, themed, useColors } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/rotinas'));
type Change = (routines: Routine[]) => Routine[];

/** Juntar rotinas em grupos e mudar a ordem. Cada mudança já fica guardada. */
export default function OrganizeScreen() {
  const { routines, changeRoutines, state, synced, sync } = useSaved();
  // Outro aparelho pode ter arrumado a lista: busca antes de deixar mexer. Sem internet, segue com o que há aqui.
  const [checked, setChecked] = useState(false);
  useEffect(() => { sync().finally(() => setChecked(true)); }, [sync]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!routines || (!checked && !synced && state === 'syncing')) return <Screen title="Organizar rotinas" onBack={close}><StateCard busy text="Abrindo…" /></Screen>;
  if (!routines.length) return <Screen title="Organizar rotinas" onBack={close}><StateCard text="Você ainda não tem rotinas para organizar." action="Ver rotinas" onPress={close} /></Screen>;

  const groups = groupRoutines(routines);
  const titles = groups.flatMap(({ title }) => (title ? [title] : []));
  const picked = routines.filter(({ id }) => chosen.includes(id));
  const change = (action: Change) => {
    setError(null);
    changeRoutines(action).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Não foi possível guardar.'));
  };
  const join = (title: string) => {
    if (!title.trim()) return setError('Dê um nome para o grupo, como “Treino de verão”.');
    change((list) => putInGroup(list, chosen, title));
    setChosen([]);
    setNaming(false);
    setName('');
  };
  const count = picked.length;
  const footer = !count ? undefined : naming ? (
    <>
      <Alert>{error}</Alert>
      <Button label="Juntar" onPress={() => join(name)} />
      <LinkButton label="Cancelar" onPress={() => { setNaming(false); setError(null); }} />
    </>
  ) : (
    <>
      <Alert>{error}</Alert>
      <Button label={count === 1 ? 'Pôr em um grupo' : `Juntar ${count} rotinas`} onPress={() => setNaming(true)} />
      {picked.some(({ place }) => place?.group) ? <Button variant="quiet" label="Tirar do grupo" onPress={() => { change((list) => putInGroup(list, chosen, '')); setChosen([]); }} /> : null}
    </>
  );
  if (naming && count) {
    return (
      <Screen key="nome" title="Nome do grupo" subtitle={picked.map(({ title }) => title).join(', ')} onBack={() => setNaming(false)} footer={footer}>
        <Card><TextField label="Como quer chamar?" value={name} maxLength={MAX_GROUP_NAME} onChange={(value) => { setName(value); setError(null); }} /></Card>
        {titles.length ? <Card title="Ou use um que já existe"><Choice label="Toque para juntar nele" options={titles.map((title) => ({ value: title, label: title }))} value="" onChange={join} /></Card> : null}
      </Screen>
    );
  }
  return (
    <Screen key="lista" title="Organizar rotinas" subtitle="Toque nas que quer juntar. Arraste pelas linhas da direita para mudar a ordem" onBack={close} footer={footer}>
      {count ? null : <Alert>{error}</Alert>}
      {groups.map((group) => (group.routines.length ? (
        <Group
          key={group.title}
          group={group}
          place={titles.indexOf(group.title)}
          total={titles.length}
          chosen={chosen}
          onChoose={(id) => setChosen(chosen.includes(id) ? chosen.filter((entry) => entry !== id) : [...chosen, id])}
          change={change}
        />
      ) : null))}
      <Muted>As mudanças ficam guardadas na hora.</Muted>
    </Screen>
  );
}

function Group({ group, place, total, chosen, onChoose, change }: { group: RoutineGroup; place: number; total: number; chosen: string[]; onChoose: (id: string) => void; change: (action: Change) => void }) {
  const styles = useStyles();
  const local = useLocal();
  const { fontScale } = useWindowDimensions();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ index: number; start: number; dy: number } | null>(null);
  /** Linhas da mesma altura: a distância do dedo diz quantas posições andar. */
  const height = Math.round(64 * Math.max(1, fontScale));
  const { title, routines } = group;
  const to = drag ? Math.min(routines.length - 1, Math.max(0, drag.index + Math.round(drag.dy / height))) : 0;
  const shiftOf = (index: number) => {
    if (!drag) return 0;
    if (index === drag.index) return drag.dy;
    if (index > drag.index && index <= to) return -height;
    return index < drag.index && index >= to ? height : 0;
  };
  const drop = () => {
    if (drag && to !== drag.index) {
      const { id } = routines[drag.index];
      const by = to - drag.index;
      change((list) => moveRoutine(list, id, by));
    }
    setDrag(null);
  };
  const rename = () => {
    if (!renaming?.trim()) return;
    change((list) => renameGroup(list, title, renaming));
    setRenaming(null);
  };
  return (
    <Card>
      {title ? (
        <View style={styles.row}>
          <Text accessibilityRole="header" style={[styles.cardTitle, styles.rowLabel]}>{title}</Text>
          {total > 1 ? <Arrow up off={place === 0} label={`Subir o grupo ${title}`} onPress={() => change((list) => moveGroup(list, title, -1))} /> : null}
          {total > 1 ? <Arrow off={place === total - 1} label={`Descer o grupo ${title}`} onPress={() => change((list) => moveGroup(list, title, 1))} /> : null}
        </View>
      ) : total ? <Text accessibilityRole="header" style={styles.cardTitle}>Sem grupo</Text> : null}
      <View>
        {routines.map((routine, index) => (
          <View key={routine.id} style={[local.line, { height, transform: [{ translateY: shiftOf(index) }] }, drag?.index === index && local.lifted]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={routine.title}
              accessibilityState={{ checked: chosen.includes(routine.id) }}
              aria-checked={chosen.includes(routine.id)}
              onPress={() => onChoose(routine.id)}
              style={({ pressed }) => [styles.row, styles.rowLabel, { height }, pressed && styles.pressed]}>
              <Box on={chosen.includes(routine.id)} />
              <Text numberOfLines={2} style={[styles.body, styles.rowLabel]}>{routine.title}</Text>
            </Pressable>
            {routines.length > 1 ? (
              <Handle
                title={routine.title}
                position={`${index + 1} de ${routines.length}`}
                onStart={(start) => setDrag({ index, start, dy: 0 })}
                onMove={(y) => setDrag((now) => now && { ...now, dy: y - now.start })}
                onEnd={drop}
                onStep={(by) => change((list) => moveRoutine(list, routine.id, by))}
              />
            ) : null}
          </View>
        ))}
      </View>
      {!title ? null : renaming === null ? <LinkButton label="Mudar o nome do grupo" onPress={() => setRenaming(title)} /> : (
        <>
          <TextField label="Nome do grupo" value={renaming} maxLength={MAX_GROUP_NAME} onChange={setRenaming} />
          <Button variant="quiet" label="Guardar nome" onPress={rename} />
        </>
      )}
    </Card>
  );
}

function Box({ on }: { on: boolean }) {
  const colors = useColors();
  return <SymbolView name={on ? { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' } : { ios: 'circle', android: 'radio_button_unchecked', web: 'radio_button_unchecked' }} tintColor={on ? colors.goldSoft : colors.muted} size={28} />;
}

function Arrow({ up, off, label, onPress }: { up?: boolean; off: boolean; label: string; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress} style={({ pressed }) => [local.handle, off && local.off, pressed && styles.pressed]}>
      <SymbolView name={up ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' } : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} tintColor={colors.purpleBright} size={30} />
    </Pressable>
  );
}

/** Alça de arrastar. Com leitor de tela ou teclado, sobe e desce uma posição por vez. */
function Handle({ title, position, onStart, onMove, onEnd, onStep }: { title: string; position: string; onStart: (y: number) => void; onMove: (y: number) => void; onEnd: () => void; onStep: (by: 1 | -1) => void }) {
  const colors = useColors();
  const local = useLocal();
  return (
    <View
      accessible
      focusable
      accessibilityRole="adjustable"
      accessibilityLabel={`Ordem de ${title}`}
      accessibilityValue={{ text: position }}
      accessibilityActions={[{ name: 'increment', label: 'Subir' }, { name: 'decrement', label: 'Descer' }]}
      onAccessibilityAction={({ nativeEvent }) => onStep(nativeEvent.actionName === 'increment' ? -1 : 1)}
      {...(process.env.EXPO_OS === 'web' ? { onKeyDown: (event: any) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        onStep(event.key === 'ArrowUp' ? -1 : 1);
      } } : null)}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={({ nativeEvent }) => onStart(nativeEvent.pageY)}
      onResponderMove={({ nativeEvent }) => onMove(nativeEvent.pageY)}
      onResponderRelease={onEnd}
      onResponderTerminate={onEnd}
      style={[local.handle, local.grip]}>
      <SymbolView name={{ ios: 'line.3.horizontal', android: 'drag_handle', web: 'drag_handle' }} tintColor={colors.purpleBright} size={30} />
    </View>
  );
}

const useLocal = themed((colors) => ({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.md },
  lifted: { zIndex: 2, backgroundColor: colors.surface },
  handle: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  // No navegador, arrastar a alça não pode rolar a página.
  grip: process.env.EXPO_OS === 'web' ? { touchAction: 'none', userSelect: 'none', cursor: 'grab' } as object : {},
  off: { opacity: 0.35 },
}));

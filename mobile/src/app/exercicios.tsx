import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Choice, TextField } from '@/components/form';
import { Alert, BackBar, Button, Card, Muted, Screen, useStyles, WithSnapshot } from '@/components/ui';
import { buildReadScript } from '@/data/cloud-workouts';
import { useOpenWorkout } from '@/data/live-provider';
import { editDraft } from '@/data/routine-draft';
import { getLibrary } from '@/data/use-library';
import { useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { useCatalog } from '@/data/use-catalog';
import { LIBRARY_PREFIX, withLibrary } from '@/domain/exercise-library';
import { addExercise, swapExercise } from '@/domain/live-workout';
import { formatDate } from '@/domain/orbe-state';
import { addToRoutine, swapIn } from '@/domain/routines';
import { describeReadFailure, exercisesOf, parseExercises, sessionDay, type ExerciseSummary } from '@/domain/training';
import { EQUIPMENT, filterExercises, labelOf, mergeExercises, MUSCLES, optionsOf, type Catalog, type ExerciseItem } from '@/domain/training-catalog';
import type { Training } from '@/domain/workouts';
import { themed, radius, spacing } from '@/theme';

const HISTORY_SCRIPT = buildReadScript('exercises');
const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

const ADD = { ios: 'plus', android: 'add', web: 'add' } as const;
const EMPTY = { query: '', onlyDone: false, muscle: '', equipment: '' };
const isOpen = ({ id }: ExerciseItem) => id.startsWith(LIBRARY_PREFIX);

/** Separado do filtro e com useMemo explícito, porque o React Compiler só memoriza hooks que chamam outros: a lista inteira só é remontada quando o catálogo ou o histórico mudam, e não a cada tecla. */
function useItems(offline: boolean, from: string | undefined, catalog: Catalog | null, training: Training | null, history: ExerciseSummary[] | null) {
  return useMemo(() => {
    if (offline) return withLibrary(mergeExercises(catalog?.exercises ?? [], []), getLibrary()).filter(({ id }) => id !== from);
    const done = history ?? (training && !training.sync ? exercisesOf(training.workouts) : []);
    return withLibrary(mergeExercises(catalog?.exercises ?? [], done), getLibrary()).filter(({ id }) => id !== from);
  }, [offline, from, catalog, training, history]);
}

/** Com `live`, a mesma lista serve para o treino em andamento; com `rotina`, para a rotina aberta no editor. */
export default function ExercisesScreen() {
  const styles = useStyles();
  const local = useLocal();
  const { from, fromTitle, live, rotina } = useLocalSearchParams<{ live?: string; rotina?: string; from?: string; fromTitle?: string }>();
  const picking = Boolean(live || rotina);
  const [error, setError] = useState<string | null>(null);
  const { update } = useOpenWorkout();
  const { loading, snapshot, training } = useOrbe();
  const { catalog, catalogStatus, loadCatalog } = useCatalog();
  const [filter, setFilter] = useState(EMPTY);
  const [filtering, setFiltering] = useState(false);
  const history = useTrainingRead(training?.sync ? HISTORY_SCRIPT : null, parseExercises);
  const items = useItems(Boolean(live || rotina) && snapshot?.source !== 'cloud', from, catalog, training, history.data);

  const adding = live === 'novo' || rotina === 'novo';
  const title = adding ? 'Adicionar exercício' : picking ? 'Escolher substituto' : 'Exercícios';
  const subtitle = adding ? `Toque no exercício para colocar ${rotina ? 'na rotina' : 'no treino'}` : picking ? `No lugar de ${fromTitle ?? 'um exercício da rotina'}` : 'Os que você já faz e a lista aberta';
  if (loading || !snapshot) return <Screen title={title} subtitle={subtitle} onBack={close}><WithSnapshot>{() => null}</WithSnapshot></Screen>;

  const matching = filterExercises(items, { ...filter, onlyDone: filter.onlyDone && !picking });
  // Os que a pessoa já conhece vêm antes do resto da lista aberta.
  const known = (item: ExerciseItem) => !isOpen(item) || item.done !== null;
  const found = [...matching.filter(known), ...matching.filter((item) => !known(item))];
  const failure = catalogStatus !== 'idle' && catalogStatus !== 'loading' ? describeReadFailure(catalogStatus) : null;
  const chosen = [labelOf(MUSCLES, filter.muscle || null), labelOf(EQUIPMENT, filter.equipment || null)].filter(Boolean).join(' · ');
  const query = filter.query.trim();
  const choose = (item: ExerciseItem) => {
    update((current) => (live === 'novo' ? addExercise(current, item, training) : swapExercise(current, Number(live), item, training)));
    close();
  };
  const addToDraft = (item: ExerciseItem) => {
    try {
      editDraft((routine) => (rotina === 'novo' ? addToRoutine(routine, item) : swapIn(routine, Number(rotina), item)));
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível adicionar.');
    }
  };
  const open = (item: ExerciseItem) => (rotina ? addToDraft(item) : live ? choose(item) : router.push({ pathname: '/exercicio', params: { id: item.id, title: item.title } }));

  return (
    <View style={styles.screen}>
      <BackBar onBack={close} />
      <FlatList
        keyboardShouldPersistTaps="handled"
        style={styles.screen}
        contentContainerStyle={[styles.content, { gap: spacing.sm, paddingTop: spacing.sm }]}
        data={found}
        keyExtractor={(item) => item.id}
        initialNumToRender={12}
        renderItem={({ item }) => <ExerciseRow item={item} onPress={() => open(item)} />}
        ListHeaderComponent={
          <View style={local.stack}>
            <View>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              <Text style={styles.muted}>{subtitle}</Text>
            </View>
            <Card>
              <TextField label="Procurar pelo nome, em inglês" value={filter.query} onChange={(query) => setFilter({ ...filter, query })} maxLength={60} />
              {picking ? null : (
                <Choice required label="Mostrar" options={[{ value: 'all', label: 'Todos' }, { value: 'done', label: 'Já fiz' }]}
                  value={filter.onlyDone ? 'done' : 'all'} onChange={(value) => setFilter({ ...filter, onlyDone: value === 'done' })} />
              )}
              {filtering ? (
                <>
                  <Choice label="Músculo" options={optionsOf(MUSCLES)} value={filter.muscle} onChange={(muscle) => setFilter({ ...filter, muscle })} />
                  <Choice label="Equipamento" options={optionsOf(EQUIPMENT)} value={filter.equipment} onChange={(equipment) => setFilter({ ...filter, equipment })} />
                </>
              ) : null}
              <Button variant="quiet" label={filtering ? 'Fechar filtros' : chosen ? `Filtro: ${chosen}` : 'Filtrar por músculo ou equipamento'} onPress={() => setFiltering(!filtering)} />
            </Card>
            <Alert>{error}</Alert>
            {found.length ? <Button variant="quiet" icon={ADD} label="Criar exercício" onPress={() => router.push('/novo-exercicio')} /> : null}
            {catalogStatus === 'loading' ? <Muted>Buscando os seus exercícios…</Muted> : null}
            {failure ? <Muted>{failure.message}</Muted> : null}
            {failure?.action ? <Button label={failure.action} onPress={catalogStatus === 'login' ? () => router.push('/conectar') : () => loadCatalog(true)} /> : null}
            {history.failure && !picking ? <Muted>Não foi possível buscar o que você já fez.</Muted> : null}
            {found.length ? <Muted>{found.length} {found.length === 1 ? 'exercício' : 'exercícios'}</Muted> : items.length ? (
              <Card title="Nenhum exercício encontrado">
                <Button variant="quiet" label="Limpar busca e filtros" onPress={() => setFilter(EMPTY)} />
                <Button icon={ADD} label={query ? `Criar “${query}”` : 'Criar exercício'} onPress={() => router.push({ pathname: '/novo-exercicio', params: query ? { title: query } : {} })} />
              </Card>
            ) : null}
          </View>
        }
      />
    </View>
  );
}

function ExerciseRow({ item, onPress }: { item: ExerciseItem; onPress: () => void }) {
  const styles = useStyles();
  const local = useLocal();
  const about = [labelOf(MUSCLES, item.muscle), labelOf(EQUIPMENT, item.equipment), item.custom ? 'criado por você' : isOpen(item) ? 'lista aberta' : null].filter(Boolean).join(' · ');
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, local.item, pressed && styles.pressed]}>
      <View style={local.image}>
        {item.image ? <Image accessible={false} source={item.image} contentFit="cover" recyclingKey={item.id} style={StyleSheet.absoluteFill} /> : <Text style={styles.muted}>{item.title.slice(0, 1).toUpperCase()}</Text>}
      </View>
      <View style={styles.rowLabel}>
        <Text style={styles.body}>{item.title}</Text>
        {about ? <Text style={styles.small}>{about}</Text> : null}
        {item.done ? <Text style={[styles.small, local.done]}>{item.done.sessions} {item.done.sessions === 1 ? 'treino' : 'treinos'} · último em {formatDate(sessionDay({ startTime: item.done.lastTime }))}</Text> : null}
      </View>
    </Pressable>
  );
}

const useLocal = themed((colors) => ({
  stack: { gap: spacing.md, paddingBottom: spacing.sm },
  item: { minHeight: 64, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.card },
  image: { width: 48, height: 48, borderRadius: radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cardElevated },
  done: { color: colors.goldSoft },
}));

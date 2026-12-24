import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Choice, TextField } from '@/components/form';
import { BackBar, Button, Card, LinkButton, Muted, Screen, useStyles, WithSnapshot } from '@/components/ui';
import { buildReadScript } from '@/data/cloud-workouts';
import { useLive } from '@/data/live-provider';
import { getLibrary } from '@/data/use-library';
import { useCatalog, useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { LIBRARY_PREFIX, withLibrary } from '@/domain/exercise-library';
import { addExercise, swapExercise } from '@/domain/live-workout';
import { formatDate } from '@/domain/orbe-state';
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
function useItems(picking: boolean, offline: boolean, from: string | undefined, catalog: Catalog | null, training: Training | null, history: ExerciseSummary[] | null) {
  return useMemo(() => {
    // Sem a nuvem não há exercícios do Hevy: o treino usa a lista aberta, que fica fora do histórico de lá.
    if (offline) return withLibrary([], getLibrary()).filter(({ id }) => id !== from);
    // Para a rotina, só serve o que existe no Hevy hoje.
    if (picking) return mergeExercises(catalog?.exercises ?? [], []).filter(({ id }) => id !== from);
    const done = history ?? (training && !training.sync ? exercisesOf(training.workouts) : []);
    return withLibrary(mergeExercises(catalog?.exercises ?? [], done), getLibrary());
  }, [picking, offline, from, catalog, training, history]);
}

/** Com `routineId`, a mesma lista serve para escolher o substituto na rotina; com `live`, para o treino em andamento. */
export default function ExercisesScreen() {
  const styles = useStyles();
  const local = useLocal();
  const { routineId, index, from, fromTitle, live } = useLocalSearchParams<{ live?: string; routineId?: string; index?: string; from?: string; fromTitle?: string }>();
  const picking = Boolean(routineId || live);
  const { update } = useLive();
  const { loading, snapshot, training } = useOrbe();
  const { catalog, catalogStatus, loadCatalog } = useCatalog();
  const [filter, setFilter] = useState(EMPTY);
  const [filtering, setFiltering] = useState(false);
  const history = useTrainingRead(training?.sync ? HISTORY_SCRIPT : null, parseExercises);
  const items = useItems(picking, Boolean(live) && snapshot?.source !== 'cloud', from, catalog, training, history.data);

  const title = live === 'novo' ? 'Adicionar exercício' : picking ? 'Escolher substituto' : 'Exercícios';
  const subtitle = live === 'novo' ? 'Toque no exercício para colocar no treino' : picking ? `No lugar de ${fromTitle ?? 'um exercício da rotina'}` : 'Os do Hevy, os que você criou e a lista aberta';
  if (loading || !snapshot) return <Screen title={title} subtitle={subtitle} onBack={close}><WithSnapshot>{() => null}</WithSnapshot></Screen>;

  const matching = filterExercises(items, { ...filter, onlyDone: filter.onlyDone && !picking });
  // Os do Hevy primeiro: são os que já servem para treinos e rotinas.
  const found = [...matching.filter((item) => !isOpen(item)), ...matching.filter(isOpen)];
  const failure = catalogStatus !== 'idle' && catalogStatus !== 'loading' ? describeReadFailure(catalogStatus) : null;
  const chosen = [labelOf(MUSCLES, filter.muscle || null), labelOf(EQUIPMENT, filter.equipment || null)].filter(Boolean).join(' · ');
  const canCreate = !picking && snapshot.source === 'cloud';
  const query = filter.query.trim();
  const choose = (item: ExerciseItem) => {
    update((current) => (live === 'novo' ? addExercise(current, item, training) : swapExercise(current, Number(live), item, training)));
    close();
  };
  const open = (item: ExerciseItem) => (live ? choose(item) : routineId
    ? router.push({ pathname: '/substituir', params: { routineId, index: index ?? '', from: from ?? '', to: item.id } })
    : router.push({ pathname: '/exercicio', params: { id: item.id, title: item.title } }));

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
                  {catalog?.done && catalogStatus === 'idle' ? <LinkButton label="Atualizar a lista do Hevy" onPress={() => loadCatalog(true)} /> : null}
                </>
              ) : null}
              <Button variant="quiet" label={filtering ? 'Fechar filtros' : chosen ? `Filtro: ${chosen}` : 'Filtrar por músculo ou equipamento'} onPress={() => setFiltering(!filtering)} />
            </Card>
            {canCreate && found.length ? <Button variant="quiet" icon={ADD} label="Criar exercício" onPress={() => router.push('/novo-exercicio')} /> : null}
            {catalogStatus === 'loading' ? <Muted>{catalog ? 'Atualizando os exercícios…' : 'Buscando os exercícios do Hevy…'}</Muted> : null}
            {failure ? <Muted>{failure.message}</Muted> : null}
            {failure?.action ? <Button label={failure.action} onPress={catalogStatus === 'login' ? () => router.push('/conectar') : () => loadCatalog(true)} /> : null}
            {catalog && !catalog.done && catalogStatus === 'idle' ? (
              <>
                <Muted>A lista ainda não chegou inteira.</Muted>
                <Button variant="quiet" label="Continuar buscando" onPress={() => loadCatalog()} />
              </>
            ) : null}
            {history.failure && !picking ? <Muted>Não foi possível buscar o que você já fez.</Muted> : null}
            {found.length ? <Muted>{found.length} {found.length === 1 ? 'exercício' : 'exercícios'}</Muted> : items.length ? (
              <Card title="Nenhum exercício encontrado">
                <Button variant="quiet" label="Limpar busca e filtros" onPress={() => setFilter(EMPTY)} />
                {canCreate ? <Button icon={ADD} label={query ? `Criar “${query}”` : 'Criar exercício'} onPress={() => router.push({ pathname: '/novo-exercicio', params: query ? { title: query } : {} })} /> : null}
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

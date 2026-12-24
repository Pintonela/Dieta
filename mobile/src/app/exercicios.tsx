import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Choice, TextField } from '@/components/form';
import { BackBar, Button, Card, Muted, Screen, styles, WithSnapshot } from '@/components/ui';
import { buildReadScript } from '@/data/cloud-workouts';
import { useLive } from '@/data/live-provider';
import { useCatalog, useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { addExercise, swapExercise } from '@/domain/live-workout';
import { formatDate } from '@/domain/orbe-state';
import { describeReadFailure, exercisesOf, parseExercises, sessionDay } from '@/domain/training';
import { EQUIPMENT, filterExercises, labelOf, mergeExercises, MUSCLES, optionsOf, type ExerciseItem } from '@/domain/training-catalog';
import { colors, radius, spacing } from '@/theme';

const HISTORY_SCRIPT = buildReadScript('exercises');
const close = () => (router.canGoBack() ? router.back() : router.replace('/treinos'));

/** Com `routineId`, a mesma lista serve para escolher o substituto na rotina; com `live`, para o treino em andamento. */
export default function ExercisesScreen() {
  const { routineId, index, from, fromTitle, live } = useLocalSearchParams<{ live?: string; routineId?: string; index?: string; from?: string; fromTitle?: string }>();
  const picking = Boolean(routineId || live);
  const { update } = useLive();
  const { loading, snapshot, training } = useOrbe();
  const { catalog, catalogStatus, loadCatalog } = useCatalog();
  const [filter, setFilter] = useState({ query: '', onlyDone: false, muscle: '', equipment: '' });
  const [filtering, setFiltering] = useState(false);
  const history = useTrainingRead(training?.sync ? HISTORY_SCRIPT : null, parseExercises);

  const title = live === 'novo' ? 'Adicionar exercício' : picking ? 'Escolher substituto' : 'Exercícios';
  const subtitle = live === 'novo' ? 'Toque no exercício para colocar no treino' : picking ? `No lugar de ${fromTitle ?? 'um exercício da rotina'}` : 'Todos os do Hevy e os que você criou';
  if (loading || !snapshot) return <Screen title={title} subtitle={subtitle} onBack={close}><WithSnapshot>{() => null}</WithSnapshot></Screen>;

  const done = history.data ?? (training && !training.sync ? exercisesOf(training.workouts) : []);
  // Para a rotina, só serve o que existe no Hevy hoje.
  const items = picking ? mergeExercises(catalog?.exercises ?? [], []).filter(({ id }) => id !== from) : mergeExercises(catalog?.exercises ?? [], done);
  const found = filterExercises(items, { ...filter, onlyDone: filter.onlyDone && !picking });
  const failure = catalogStatus !== 'idle' && catalogStatus !== 'loading' ? describeReadFailure(catalogStatus) : null;
  const chosen = [labelOf(MUSCLES, filter.muscle || null), labelOf(EQUIPMENT, filter.equipment || null)].filter(Boolean).join(' · ');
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
              <TextField label="Procurar pelo nome, como aparece no Hevy" value={filter.query} onChange={(query) => setFilter({ ...filter, query })} maxLength={60} />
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
            {items.length ? <Muted>{found.length} {found.length === 1 ? 'exercício' : 'exercícios'}</Muted> : null}
          </View>
        }
        ListFooterComponent={
          <View style={local.stack}>
            {!picking && catalog ? <Button label="Criar exercício" onPress={() => router.push('/novo-exercicio')} /> : null}
            {catalog?.done && catalogStatus === 'idle' ? <Button variant="quiet" label="Atualizar a lista" onPress={() => loadCatalog(true)} /> : null}
          </View>
        }
      />
    </View>
  );
}

function ExerciseRow({ item, onPress }: { item: ExerciseItem; onPress: () => void }) {
  const about = [labelOf(MUSCLES, item.muscle), labelOf(EQUIPMENT, item.equipment), item.custom ? 'criado por você' : null].filter(Boolean).join(' · ');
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

const local = StyleSheet.create({
  stack: { gap: spacing.md, paddingBottom: spacing.sm },
  item: { minHeight: 64, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.card },
  image: { width: 48, height: 48, borderRadius: radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cardElevated },
  done: { color: colors.goldSoft },
});

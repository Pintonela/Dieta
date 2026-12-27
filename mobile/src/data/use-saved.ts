import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { buildSavedScript } from '@/data/cloud-workouts';
import { useOrbe, type TrainingReadResult } from '@/data/orbe-provider';
import { readPlans, writePlans } from '@/data/snapshot-storage';
import { changeExercises, changePlans, exercisesIn, changeRoutines, mergeSaved, parseSaved, plansOf, routinesOf, syncRequest, waiting, writeSaved, type SavedItem } from '@/domain/saved-items';
import type { Routine } from '@/domain/training';
import type { CatalogExercise } from '@/domain/training-catalog';
import type { WorkoutPlan } from '@/domain/workout-plan';

type SyncState = 'idle' | 'syncing' | 'login' | 'failed' | 'missing';
const SYNC_INTERVAL_MS = 60_000;

const watchers = new Set<() => void>();
/** Avisa quando as rotinas e os treinos guardados mudam, venham da tela ou da nuvem. */
export const onSavedChange = (watch: () => void) => { watchers.add(watch); return () => { watchers.delete(watch); }; };

/** Uma mudança por vez no arquivo, venha de qual tela vier. */
let queue: Promise<unknown> = Promise.resolve();
function changeFile(change: (items: SavedItem[]) => SavedItem[]): Promise<SavedItem[]> {
  const task = queue.then(async () => {
    const next = change(parseSaved(await readPlans()));
    await writePlans(writeSaved(next));
    watchers.forEach((watch) => watch());
    return next;
  });
  queue = task.catch(() => {});
  return task;
}

let syncing: Promise<SyncState> | null = null;
let syncedAt = 0;
/** Envia o que mudou e busca o que falta, em lotes. Só um envio por vez. */
function syncFile(read: (script: string) => Promise<TrainingReadResult>, show: (items: SavedItem[]) => void): Promise<SyncState> {
  syncing ??= (async (): Promise<SyncState> => {
    for (let turn = 0; turn < 10; turn += 1) {
      await queue;
      const content = await readPlans();
      const request = syncRequest(parseSaved(content));
      const answer = await read(buildSavedScript(request));
      if (answer.type === 'login') return 'login';
      if (answer.type === 'failed') return answer.status === 404 || answer.status === 503 ? 'missing' : 'failed';
      await queue;
      // Os dados do app foram apagados durante o envio: não trazer de volta.
      if (content !== null && (await readPlans()) === null) return 'idle';
      const next = await changeFile((items) => mergeSaved(items, request, answer.body));
      show(next);
      syncedAt = Date.now();
      if (!waiting(next) || !request.items.length) break;
    }
    return 'idle';
  })().catch((): SyncState => 'failed').finally(() => { syncing = null; });
  return syncing;
}

/** Rotinas e treinos montados, do aparelho e da nuvem. As listas são `null` enquanto o aparelho não respondeu. */
export function useSaved() {
  const { snapshot, readTraining } = useOrbe();
  const cloud = snapshot?.source === 'cloud';
  const [items, setItems] = useState<SavedItem[] | null>(null);
  const [state, setState] = useState<SyncState>('idle');
  /** A nuvem já respondeu: só então uma lista vazia quer dizer que não há nada guardado. */
  const [synced, setSynced] = useState(false);
  const read = useRef(readTraining);
  useEffect(() => { read.current = readTraining; });
  const sync = useCallback(async () => {
    if (!cloud) return;
    setState('syncing');
    const answer = await syncFile((script) => read.current(script), setItems);
    setState(answer);
    if (answer === 'idle') setSynced(true);
  }, [cloud]);

  // A cada volta para a tela: outra pode ter guardado ou apagado algo.
  useFocusEffect(useCallback(() => {
    let active = true;
    queue.then(readPlans).catch(() => null).then((content) => {
      if (!active) return;
      const next = parseSaved(content);
      setItems(next);
      setSynced(content !== null && syncedAt > 0);
      // Sem arquivo é aparelho novo ou recém-apagado: buscar já, mesmo que tenha lido há pouco.
      if (content === null || waiting(next) || Date.now() - syncedAt > SYNC_INTERVAL_MS) sync();
    });
    return () => {
      active = false;
    };
  }, [sync]));

  const change = async (action: (items: SavedItem[]) => SavedItem[]) => {
    setItems(await changeFile(action));
    sync();
  };
  const exercises = useMemo(() => items && exercisesIn(items), [items]);
  return {
    exercises,
    plans: items && plansOf(items),
    routines: items && routinesOf(items),
    waiting: items ? waiting(items) : 0,
    state,
    synced,
    sync,
    changePlans: (action: (plans: WorkoutPlan[]) => WorkoutPlan[]) => change((list) => changePlans(list, action)),
    changeExercises: (action: (exercises: CatalogExercise[]) => CatalogExercise[]) => change((list) => changeExercises(list, action)),
    changeRoutines: (action: (routines: Routine[]) => Routine[]) => change((list) => changeRoutines(list, action)),
  };
}

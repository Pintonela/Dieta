import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';

import { CloudBridge } from '@/components/cloud-bridge';
import type { BridgeFailure } from '@/data/cloud';
import { READ_WORKOUTS_SCRIPT } from '@/data/cloud-workouts';
import { buildWriteScript, describeFailure, type WriteResult } from '@/data/cloud-write';
import { deleteSnapshot, pickBackupText, readSnapshot, writeSnapshot } from '@/data/snapshot-storage';
import { assertCanClear, createMarks, queueChanges, removeSent, withChanges, type Change } from '@/domain/marks';
import { parseBackup, parseCloudState, type OrbeSnapshot } from '@/domain/orbe-state';
import { createAssessment } from '@/domain/assessment';
import { createQuantityEdit, type FoodTarget } from '@/domain/quantity';
import type { SwapOption } from '@/domain/swap-table';
import { createSwap } from '@/domain/swaps';
import { parseTraining, type Training } from '@/domain/workouts';

type SyncStatus = 'idle' | 'sending' | 'login' | 'failed';
type TrainingStatus = 'idle' | 'loading' | 'login' | 'failed';
type Saved = { snapshot: OrbeSnapshot; pending: Change[]; training?: Training };

/** Mesmo intervalo do site. */
const TRAINING_INTERVAL_MS = 15 * 60 * 1000;

type OrbeData = {
  loading: boolean;
  /** Já inclui as alterações que ainda não subiram. */
  snapshot: OrbeSnapshot | null;
  error: string | null;
  pendingCount: number;
  syncStatus: SyncStatus;
  syncMessage: string | null;
  importBackup: () => Promise<void>;
  /** Recebe o texto de GET /api/state. Em caso de erro, mantém os dados que já estavam no aparelho. */
  loadFromCloud: (body: string) => Promise<void>;
  setConsumed: (mealId: string, indexes: number[], done: boolean) => void;
  /** Lança um erro com a explicação quando a quantidade digitada não serve. */
  setQuantity: (target: FoodTarget, input: string) => void;
  /** `null` devolve o alimento original; `all` vale para a semana inteira. */
  swapFood: (target: FoodTarget, option: SwapOption | null, all: boolean) => void;
  addAssessment: (form: Record<string, string>) => void;
  retrySync: () => void;
  training: Training | null;
  trainingStatus: TrainingStatus;
  /** Sem `force`, só busca quando a última tentativa já passou do intervalo. */
  refreshTraining: (force?: boolean) => void;
  clear: (discardPending?: boolean) => Promise<void>;
};

const OrbeContext = createContext<OrbeData | null>(null);

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Erro inesperado.');

export function OrbeProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [batch, setBatch] = useState({ id: 0, changes: [] as Change[] });
  const [trainingStatus, setTrainingStatus] = useState<TrainingStatus>('idle');
  const trainingAttempt = useRef(0);
  // Cópia imediata: dois toques seguidos não podem partir do mesmo estado antigo.
  const latest = useRef<Saved | null>(null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    readSnapshot()
      .then((content) => {
        if (!active || !content) return;
        const { pending, training, ...stored } = JSON.parse(content) as OrbeSnapshot & { pending?: Change[]; training?: Training };
        if (stored.schema !== 1) return;
        latest.current = { snapshot: stored, pending: pending ?? [], training };
        setSaved(latest.current);
        if (pending?.length) {
          setBatch({ id: 1, changes: pending });
          setSyncStatus('sending');
        }
      })
      .catch(() => active && setError('Não foi possível ler os dados salvos. Busque da nuvem novamente.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  /** Mostra na hora e grava no aparelho em ordem. */
  function store(next: Saved | null) {
    latest.current = next;
    setSaved(next);
    const write = writes.current.then(() =>
      next ? writeSnapshot(JSON.stringify({ ...next.snapshot, pending: next.pending, training: next.training })) : deleteSnapshot(),
    );
    writes.current = write.catch(() => {});
    return write;
  }

  function send() {
    setSyncMessage(null);
    setSyncStatus('sending');
    // O lote é fixado aqui: mudanças feitas durante o envio ficam para o próximo.
    const changes = latest.current?.pending ?? [];
    setBatch(({ id }) => ({ id: id + 1, changes }));
  }

  async function importBackup() {
    setError(null);
    try {
      if (latest.current?.pending.length) throw new Error('Há alterações aguardando envio. Atualize da nuvem antes de importar.');
      const content = await pickBackupText();
      if (content !== null) await store({ snapshot: parseBackup(content), pending: [], training: latest.current?.training });
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function loadFromCloud(body: string) {
    setError(null);
    try {
      const pending = latest.current?.pending ?? [];
      await store({ snapshot: parseCloudState(body), pending, training: latest.current?.training });
      // Acabou de entrar: a tela Treinos pode buscar de novo.
      trainingAttempt.current = 0;
      setTrainingStatus((status) => (status === 'loading' ? status : 'idle'));
      if (pending.length) send();
      else setSyncStatus('idle');
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  function setConsumed(mealId: string, indexes: number[], done: boolean) {
    const current = latest.current;
    if (!current || current.snapshot.source !== 'cloud') return;
    const marks = createMarks(current.snapshot, mealId, indexes, done);
    if (marks.length) enqueue(current, marks);
  }

  function setQuantity(target: FoodTarget, input: string) {
    const current = editable();
    const edit = createQuantityEdit(withChanges(current.snapshot, current.pending), target, input);
    if (edit) enqueue(current, [edit]);
  }

  function swapFood(target: FoodTarget, option: SwapOption | null, all: boolean) {
    const current = editable();
    enqueue(current, [createSwap(withChanges(current.snapshot, current.pending), target, option, all)]);
  }

  function addAssessment(form: Record<string, string>) {
    enqueue(editable(), [createAssessment(form)]);
  }

  function editable() {
    const current = latest.current;
    if (!current || current.snapshot.source !== 'cloud') throw new Error('Busque os dados da nuvem em Mais antes de editar.');
    return current;
  }

  function enqueue(current: Saved, changes: Change[]) {
    store({ ...current, pending: queueChanges(current.pending, changes) }).catch(() =>
      setError('Não foi possível guardar a alteração neste aparelho.'),
    );
    if (syncStatus !== 'sending') send();
  }

  function handleResult(sent: Change[], result: WriteResult) {
    const current = latest.current;
    if (!current) return;
    if (result.type === 'login') {
      setSyncStatus('login');
      setSyncMessage('Sua sessão terminou. Entre de novo para enviar as alterações.');
      return;
    }
    if (result.type === 'failed') {
      setSyncStatus('failed');
      setSyncMessage(describeFailure(result));
      return;
    }
    try {
      const pending = removeSent(current.pending, sent);
      store({ ...current, snapshot: parseCloudState(result.body), pending }).catch(() => setError('Não foi possível salvar neste aparelho.'));
      if (pending.length) send();
      else setSyncStatus('idle');
      setSyncMessage(result.skipped ? 'A dieta mudou no site e uma alteração não foi aplicada: confira os alimentos.' : null);
    } catch (cause) {
      setSyncStatus('failed');
      setSyncMessage(messageOf(cause));
    }
  }

  function refreshTraining(force = false) {
    if (latest.current?.snapshot.source !== 'cloud' || trainingStatus === 'loading') return;
    if (!force && Date.now() - trainingAttempt.current < TRAINING_INTERVAL_MS) return;
    trainingAttempt.current = Date.now();
    setTrainingStatus('loading');
  }

  function handleTraining(result: { type: 'loaded'; body: string } | BridgeFailure) {
    const current = latest.current;
    if (result.type !== 'loaded') return setTrainingStatus(result.type);
    if (!current) return setTrainingStatus('idle');
    try {
      store({ ...current, training: parseTraining(result.body) }).catch(() => setError('Não foi possível salvar neste aparelho.'));
      setTrainingStatus('idle');
    } catch {
      setTrainingStatus('failed');
    }
  }

  async function clear(discardPending = false) {
    setError(null);
    try {
      assertCanClear(latest.current?.pending ?? [], discardPending);
      setSyncStatus('idle');
      setSyncMessage(null);
      setTrainingStatus('idle');
      trainingAttempt.current = 0;
      await store(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  const pending = saved?.pending ?? [];
  const value: OrbeData = {
    loading,
    snapshot: saved ? withChanges(saved.snapshot, pending) : null,
    error,
    pendingCount: pending.length,
    syncStatus,
    syncMessage,
    importBackup,
    loadFromCloud,
    setConsumed,
    setQuantity,
    swapFood,
    addAssessment,
    retrySync: send,
    training: saved?.training ?? null,
    trainingStatus,
    refreshTraining,
    clear,
  };
  return (
    <OrbeContext value={value}>
      {children}
      {syncStatus === 'sending' && pending.length ? (
        <CloudBridge<WriteResult> key={batch.id} script={buildWriteScript(batch.changes)} onResult={(result) => handleResult(batch.changes, result)} />
      ) : null}
      {trainingStatus === 'loading' ? <CloudBridge<{ type: 'loaded'; body: string }> script={READ_WORKOUTS_SCRIPT} onResult={handleTraining} /> : null}
    </OrbeContext>
  );
}

export function useOrbe() {
  const value = use(OrbeContext);
  if (!value) throw new Error('useOrbe precisa estar dentro de OrbeProvider.');
  return value;
}

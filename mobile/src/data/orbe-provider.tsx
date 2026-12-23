import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';

import { CloudWriter } from '@/components/cloud-writer';
import { describeFailure, type WriteResult } from '@/data/cloud-write';
import { deleteSnapshot, pickBackupText, readSnapshot, writeSnapshot } from '@/data/snapshot-storage';
import { assertCanClear, createMarks, queueMarks, removeSent, withMarks, type Mark } from '@/domain/marks';
import { parseBackup, parseCloudState, type OrbeSnapshot } from '@/domain/orbe-state';

type SyncStatus = 'idle' | 'sending' | 'login' | 'failed';
type Saved = { snapshot: OrbeSnapshot; pending: Mark[] };

type OrbeData = {
  loading: boolean;
  /** Já inclui as marcações que ainda não subiram. */
  snapshot: OrbeSnapshot | null;
  error: string | null;
  pendingCount: number;
  syncStatus: SyncStatus;
  syncMessage: string | null;
  importBackup: () => Promise<void>;
  /** Recebe o texto de GET /api/state. Em caso de erro, mantém os dados que já estavam no aparelho. */
  loadFromCloud: (body: string) => Promise<void>;
  setConsumed: (mealId: string, indexes: number[], done: boolean) => void;
  retrySync: () => void;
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
  const [batch, setBatch] = useState(0);
  // Cópia imediata: dois toques seguidos não podem partir do mesmo estado antigo.
  const latest = useRef<Saved | null>(null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    readSnapshot()
      .then((content) => {
        if (!active || !content) return;
        const { pending, ...stored } = JSON.parse(content) as OrbeSnapshot & { pending?: Mark[] };
        if (stored.schema !== 1) return;
        latest.current = { snapshot: stored, pending: pending ?? [] };
        setSaved(latest.current);
        if (pending?.length) setSyncStatus('sending');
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
      next ? writeSnapshot(JSON.stringify({ ...next.snapshot, pending: next.pending })) : deleteSnapshot(),
    );
    writes.current = write.catch(() => {});
    return write;
  }

  function send() {
    setSyncMessage(null);
    setSyncStatus('sending');
    setBatch((value) => value + 1);
  }

  async function importBackup() {
    setError(null);
    try {
      if (latest.current?.pending.length) throw new Error('Há marcações aguardando envio. Atualize da nuvem antes de importar.');
      const content = await pickBackupText();
      if (content !== null) await store({ snapshot: parseBackup(content), pending: [] });
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function loadFromCloud(body: string) {
    setError(null);
    try {
      const pending = latest.current?.pending ?? [];
      await store({ snapshot: parseCloudState(body), pending });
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
    if (!marks.length) return;
    store({ ...current, pending: queueMarks(current.pending, marks) }).catch(() =>
      setError('Não foi possível guardar a marcação neste aparelho.'),
    );
    if (syncStatus !== 'sending') send();
  }

  function handleResult(sent: Mark[], result: WriteResult) {
    const current = latest.current;
    if (!current) return;
    if (result.type === 'login') {
      setSyncStatus('login');
      setSyncMessage('Sua sessão terminou. Entre de novo para enviar as marcações.');
      return;
    }
    if (result.type === 'failed') {
      setSyncStatus('failed');
      setSyncMessage(describeFailure(result));
      return;
    }
    try {
      const pending = removeSent(current.pending, sent);
      store({ snapshot: parseCloudState(result.body), pending }).catch(() => setError('Não foi possível salvar neste aparelho.'));
      if (pending.length) send();
      else setSyncStatus('idle');
      setSyncMessage(result.skipped ? 'A dieta mudou no site: confira as marcações de hoje.' : null);
    } catch (cause) {
      setSyncStatus('failed');
      setSyncMessage(messageOf(cause));
    }
  }

  async function clear(discardPending = false) {
    setError(null);
    try {
      assertCanClear(latest.current?.pending ?? [], discardPending);
      setSyncStatus('idle');
      setSyncMessage(null);
      await store(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  const pending = saved?.pending ?? [];
  const value: OrbeData = {
    loading,
    snapshot: saved ? withMarks(saved.snapshot, pending) : null,
    error,
    pendingCount: pending.length,
    syncStatus,
    syncMessage,
    importBackup,
    loadFromCloud,
    setConsumed,
    retrySync: send,
    clear,
  };
  return (
    <OrbeContext value={value}>
      {children}
      {syncStatus === 'sending' && pending.length ? <CloudWriter key={batch} marks={pending} onResult={handleResult} /> : null}
    </OrbeContext>
  );
}

export function useOrbe() {
  const value = use(OrbeContext);
  if (!value) throw new Error('useOrbe precisa estar dentro de OrbeProvider.');
  return value;
}

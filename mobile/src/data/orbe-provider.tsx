import { useFocusEffect } from 'expo-router';
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { CloudBridge } from '@/components/cloud-bridge';
import type { BridgeFailure } from '@/data/cloud';
import { READ_CATALOG_SCRIPT, READ_WORKOUTS_SCRIPT } from '@/data/cloud-workouts';
import { buildWriteScript, describeFailure, type WriteResult } from '@/data/cloud-write';
import { readSession, type SessionIssue } from '@/data/session';
import { deleteSnapshot, pickBackupText, readSnapshot, writeSnapshot } from '@/data/snapshot-storage';
import type { DiaryFood } from '@/domain/diary';
import { MAX_TEMPLATES, dietKey, type DietAdjust } from '@/domain/diet';
import { createFoodRemove } from '@/domain/food-remove';
import { createFreeMeal, createFreeMealUndo } from '@/domain/free-meal';
import { assertCanClear, createMarks, queueChanges, removeSent, withChanges, type Change } from '@/domain/marks';
import { dayIdOf, isOtherAccount, parseBackup, parseCloudState, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';
import { createAssessment } from '@/domain/assessment';
import type { DietDraft } from '@/domain/nutri-draft';
import type { ProjectionEdit } from '@/domain/projection';
import type { NoteField } from '@/domain/day-note';
import { addWater } from '@/domain/water';
import { createQuantityEdit, findFood, inputFor, type FoodTarget } from '@/domain/quantity';
import type { SwapOption } from '@/domain/swap-table';
import { createSwap } from '@/domain/swaps';
import { parseCatalog, type Catalog } from '@/domain/training-catalog';
import { parseTraining, type Training } from '@/domain/workouts';

type SyncStatus = 'idle' | 'sending' | 'login' | 'failed';
type TrainingStatus = 'idle' | 'loading' | 'login' | 'failed';
type Saved = { snapshot: OrbeSnapshot; pending: Change[]; training?: Training };

export type TrainingReadResult = { type: 'loaded'; body: string } | BridgeFailure;
export type ReadFailure = 'login' | 'missing' | 'failed';
const failureOf = (answer: BridgeFailure): ReadFailure =>
  answer.type === 'failed' && (answer.status === 404 || answer.status === 503) ? 'missing' : answer.type;
type TrainingRead = { id: number; script: string; timeout?: number; resolve: (result: TrainingReadResult) => void };

/** Mesmo intervalo do site. */
const TRAINING_INTERVAL_MS = 15 * 60 * 1000;

type OrbeData = {
  loading: boolean;
  /** Só no navegador: por que os dados da conta não vieram ao abrir. */
  sessionIssue: SessionIssue | null;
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
  /** Vários alimentos de uma vez, em um só envio. */
  setGrams: (changes: { target: FoodTarget; grams: number }[]) => void;
  /** `null` devolve o alimento original; `all` vale para a semana inteira. */
  swapFood: (target: FoodTarget, option: SwapOption | null, all: boolean) => void;
  addAssessment: (form: Record<string, string>) => void;
  deleteAssessment: (id: string) => void;
  setProjection: (values: ProjectionEdit['values']) => void;
  /** Soma água ao dia de hoje; negativo tira. */
  drink: (ml: number) => void;
  /** Soma ao dia algo que não estava no plano. */
  addExtra: (date: string, food: DiaryFood) => void;
  deleteExtra: (date: string, id: string) => void;
  /** Peso do dia, sem ser uma avaliação; `null` apaga. */
  weigh: (date: string, kg: number | null) => void;
  /** Resposta do diário rápido; `null` apaga. */
  answerNote: (date: string, field: NoteField, value: string | null) => void;
  /** Marca como não consumido o que ainda não foi registrado hoje. */
  finishDay: (day: DayId, open: { mealId: string; indexes: number[] }[]) => void;
  /** As mudanças de dieta partem do que está na nuvem: lançam um erro se ainda há algo para enviar. */
  applyDiet: (...changes: DietAdjust[]) => void;
  applyDraft: (changes: DietDraft[]) => void;
  copyDay: (from: DayId, days: DayId[]) => void;
  revertDay: (...days: DayId[]) => void;
  /** Troca os alimentos pela refeição livre, guardando-os para `undoFreeMeal`. */
  freeMeal: (day: DayId, mealId: string, kcal: number | null) => void;
  undoFreeMeal: (day: DayId, mealId: string) => void;
  /** Tira um alimento de uma refeição da dieta. */
  removeFood: (target: FoodTarget) => void;
  saveTemplate: (name: string, day: DayId) => void;
  applyTemplate: (id: string, days: DayId[]) => void;
  deleteTemplate: (id: string) => void;
  retrySync: () => void;
  training: Training | null;
  trainingStatus: TrainingStatus;
  /** Sem `force`, só busca quando a última tentativa já passou do intervalo. */
  refreshTraining: (force?: boolean) => void;
  /** Pedidos ao Worker, um por vez, com a sessão do Access: treinos e ORBE Nutri. */
  readTraining: (script: string, timeout?: number) => Promise<TrainingReadResult>;
  /** Exercícios do Hevy, em memória enquanto o app está aberto. A cópia duradoura fica no servidor. */
  catalog: Catalog | null;
  catalogStatus: 'idle' | 'loading' | ReadFailure;
  /** Sem `force`, não busca de novo o que já está completo. */
  loadCatalog: (force?: boolean) => void;
  clear: (discardPending?: boolean) => Promise<void>;
};

const OrbeContext = createContext<OrbeData | null>(null);

/** Respostas de leitura guardadas por pouco tempo: voltar a uma tela não refaz a busca. */
const READ_CACHE_MS = 60_000;
const readCache = new Map<string, { at: number; body: string }>();
const cachedRead = (script: string) => {
  const entry = readCache.get(script);
  return entry && Date.now() - entry.at < READ_CACHE_MS ? entry.body : null;
};

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Erro inesperado.');

// Sem `throw` nem condição direto num `try`: com eles o React Compiler deixa este componente sem otimizar.
/** A cópia do aparelho pode ter sido cortada no meio, por falta de espaço ou de bateria. */
function isReadable(content: string | null) {
  try {
    const raw: unknown = JSON.parse(content ?? 'null');
    return typeof raw === 'object' && raw !== null;
  } catch {
    return false;
  }
}

export function OrbeProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [sessionIssue, setSessionIssue] = useState<SessionIssue | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [batch, setBatch] = useState({ id: 0, changes: [] as Change[] });
  const [trainingStatus, setTrainingStatus] = useState<TrainingStatus>('idle');
  const trainingAttempt = useRef(0);
  // Cada passada importa um pedaço do histórico; a próxima começa sozinha até acabar.
  const [trainingRound, setTrainingRound] = useState(0);
  const [reads, setReads] = useState<TrainingRead[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogStatus, setCatalogStatus] = useState<OrbeData['catalogStatus']>('idle');
  // Cópia imediata: dois toques seguidos não podem partir do mesmo estado antigo.
  const latest = useRef<Saved | null>(null);
  const readId = useRef(0);
  const writes = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    const open = async () => {
      const [content, session] = await Promise.all([readSnapshot(), readSession()]);
      const kept = isReadable(content) ? content : null;
      // Cópia estragada: sai do caminho, e os dados voltam da nuvem.
      if (content !== null && kept === null) await deleteSnapshot();
      if (active) setSessionIssue(session.issue);
      const fresh = session.body === null ? null : parseCloudState(session.body);
      const mine = kept !== null && fresh !== null && isOtherAccount(JSON.parse(kept) as OrbeSnapshot, fresh) ? null : kept;
      // Outra pessoa entrou neste aparelho: nada da anterior fica.
      if (kept !== null && mine === null) await deleteSnapshot();
      return { content: mine, fresh };
    };
    open()
      .then(({ content, fresh }) => {
        if (!active) return;
        if (!content) {
          if (fresh) store({ snapshot: fresh, pending: [] }).catch(() => {});
          return;
        }
        const { pending, training, ...stored } = JSON.parse(content) as OrbeSnapshot & { pending?: Change[]; training?: Training };
        if (stored.schema !== 1) return;
        latest.current = { snapshot: fresh ?? stored, pending: pending ?? [], training };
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
    const load = async () => {
      if (latest.current?.pending.length) throw new Error('Há alterações aguardando envio. Atualize da nuvem antes de importar.');
      const content = await pickBackupText();
      if (content !== null) await store({ snapshot: parseBackup(content), pending: [], training: latest.current?.training });
    };
    try {
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function loadFromCloud(body: string) {
    setError(null);
    const load = async () => {
      const next = parseCloudState(body);
      // Outra conta neste aparelho: apaga tudo da anterior antes de mostrar a nova.
      if (latest.current && isOtherAccount(latest.current.snapshot, next)) {
        setReads([]);
        setCatalog(null);
        await store(null);
      }
      const pending = latest.current?.pending ?? [];
      await store({ snapshot: next, pending, training: latest.current?.training });
      // Acabou de entrar: a tela Treinos pode buscar de novo.
      trainingAttempt.current = 0;
      setTrainingStatus((status) => (status === 'loading' ? status : 'idle'));
      readCache.clear();
      if (pending.length) send();
      else setSyncStatus('idle');
    };
    try {
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  function setConsumed(mealId: string, indexes: number[], done: boolean) {
    const current = latest.current;
    if (!current || current.snapshot.source !== 'cloud') return;
    // Com uma troca ainda na fila, a marcação é do alimento que está na tela.
    const marks = createMarks(withChanges(current.snapshot, current.pending), mealId, indexes, done);
    if (marks.length) enqueue(current, marks);
  }

  function setQuantity(target: FoodTarget, input: string) {
    const current = editable();
    const edit = createQuantityEdit(withChanges(current.snapshot, current.pending), target, input);
    if (edit) enqueue(current, [edit]);
  }

  function setGrams(changes: { target: FoodTarget; grams: number }[]) {
    const current = editable();
    const snapshot = withChanges(current.snapshot, current.pending);
    const edits = changes.flatMap(({ target, grams }) => {
      const item = findFood(snapshot, target);
      if (!item) throw new Error('A refeição mudou. Volte e abra de novo.');
      return createQuantityEdit(snapshot, target, inputFor(item, grams)) ?? [];
    });
    if (edits.length) enqueue(current, edits);
  }

  function swapFood(target: FoodTarget, option: SwapOption | null, all: boolean) {
    const current = editable();
    enqueue(current, [createSwap(withChanges(current.snapshot, current.pending), target, option, all)]);
  }

  function addAssessment(form: Record<string, string>) {
    enqueue(editable(), [createAssessment(form)]);
  }

  function deleteAssessment(id: string) {
    enqueue(editable(), [{ kind: 'assessmentDelete', id }]);
  }

  function setProjection(values: ProjectionEdit['values']) {
    enqueue(editable(), [{ kind: 'projection', values }]);
  }

  function drink(ml: number) {
    const current = latest.current;
    if (!current || current.snapshot.source !== 'cloud') return;
    enqueue(current, [addWater(withChanges(current.snapshot, current.pending), ml)]);
  }

  function addExtra(date: string, food: DiaryFood) {
    enqueue(editable(), [{ kind: 'extra', date, food }]);
  }

  function deleteExtra(date: string, id: string) {
    enqueue(editable(), [{ kind: 'extraDelete', date, id }]);
  }

  function weigh(date: string, kg: number | null) {
    enqueue(editable(), [{ kind: 'weigh', date, kg }]);
  }

  function answerNote(date: string, field: NoteField, value: string | null) {
    enqueue(editable(), [{ kind: 'note', date, field, value }]);
  }

  function finishDay(day: DayId, open: { mealId: string; indexes: number[] }[]) {
    const current = editable();
    // A tela pode ter ficado aberta depois da meia-noite.
    if (dayIdOf() !== day) throw new Error('O dia mudou. Abra a tela Hoje de novo.');
    const shown = withChanges(current.snapshot, current.pending);
    enqueue(current, open.flatMap(({ mealId, indexes }) => createMarks(shown, mealId, indexes, false)));
  }

  /** Dieta inteira do dia: com algo na fila, o app ainda não sabe como ela está na nuvem. */
  function synced() {
    const current = editable();
    if (!current.snapshot.plan) throw new Error('Atualize os dados da nuvem em Mais para usar esta função.');
    if (current.pending.length) throw new Error('Espere as alterações anteriores chegarem à nuvem e tente de novo.');
    return { current, plan: current.snapshot.plan };
  }

  const applyDiet = (...changes: DietAdjust[]) => enqueue(synced().current, changes);

  const applyDraft = (changes: DietDraft[]) => enqueue(synced().current, changes);

  function copyDay(from: DayId, days: DayId[]) {
    const { current, plan } = synced();
    enqueue(current, days.filter((day) => day !== from).map((day) => ({ kind: 'copy', from, day, before: dietKey(plan.meals[day] ?? []) })));
  }

  function revertDay(...days: DayId[]) {
    const { current, plan } = synced();
    enqueue(current, days.map((day) => ({ kind: 'revert', day, before: dietKey(plan.meals[day] ?? []) })));
  }

  function freeMeal(day: DayId, mealId: string, kcal: number | null) {
    const { current } = synced();
    enqueue(current, [createFreeMeal(current.snapshot, day, mealId, kcal)]);
  }

  function removeFood({ day, mealId, index }: FoodTarget) {
    const current = editable();
    enqueue(current, [createFoodRemove(withChanges(current.snapshot, current.pending), day, mealId, index)]);
  }

  function undoFreeMeal(day: DayId, mealId: string) {
    const { current } = synced();
    enqueue(current, [createFreeMealUndo(current.snapshot, day, mealId)]);
  }

  function saveTemplate(typed: string, day: DayId) {
    const { current, plan } = synced();
    const name = typed.trim().slice(0, 60);
    if (!name) throw new Error('Dê um nome para o modelo.');
    if (plan.templates.length >= MAX_TEMPLATES) throw new Error(`Há ${MAX_TEMPLATES} modelos salvos. Exclua um para salvar outro.`);
    const now = new Date();
    enqueue(current, [{ kind: 'template', id: `diet-${now.getTime()}`, name, createdAt: now.toISOString(), day }]);
  }

  function applyTemplate(id: string, days: DayId[]) {
    const { current, plan } = synced();
    enqueue(current, days.map((day) => ({ kind: 'templateApply', id, day, before: dietKey(plan.meals[day] ?? []) })));
  }
  const deleteTemplate = (id: string) => enqueue(synced().current, [{ kind: 'templateDelete', id }]);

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
    const apply = (body: string, skipped: boolean) => {
      const pending = removeSent(current.pending, sent);
      store({ ...current, snapshot: parseCloudState(body), pending }).catch(() => setError('Não foi possível salvar neste aparelho.'));
      if (pending.length) send();
      else setSyncStatus('idle');
      setSyncMessage(skipped ? 'A dieta mudou no site e uma alteração não foi aplicada: confira os alimentos.' : null);
    };
    try {
      apply(result.body, Boolean(result.skipped));
    } catch (cause) {
      setSyncStatus('failed');
      setSyncMessage(messageOf(cause));
    }
  }

  /** Lê uma parte do histórico sem gravar no aparelho: ele pode ser grande e deixaria cada marcação lenta. */
  function readTraining(script: string, timeout?: number) {
    return new Promise<TrainingReadResult>((resolve) => setReads((list) => [...list, { id: ++readId.current, script, timeout, resolve }]));
  }

  function finishRead({ id, script, resolve }: TrainingRead, result: TrainingReadResult) {
    setReads((list) => list.filter((entry) => entry.id !== id));
    // Um envio pode ter mudado o que as telas já leram.
    if (script.includes('POST') && !script.includes('saved/sync')) readCache.clear();
    resolve(result);
  }

  function loadCatalog(force = false) {
    if (latest.current?.snapshot.source !== 'cloud' || catalogStatus === 'loading' || (catalog?.done && !force)) return;
    setCatalogStatus('loading');
    readTraining(READ_CATALOG_SCRIPT).then((answer) => {
      if (answer.type !== 'loaded') return setCatalogStatus(failureOf(answer));
      try {
        setCatalog(parseCatalog(answer.body));
        setCatalogStatus('idle');
      } catch {
        setCatalogStatus('failed');
      }
    });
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
    const apply = (body: string) => {
      const training = parseTraining(body);
      readCache.clear();
      store({ ...current, training }).catch(() => setError('Não foi possível salvar neste aparelho.'));
      if (training.sync && !training.sync.done && !training.sync.paused) setTrainingRound((round) => round + 1);
      else setTrainingStatus('idle');
    };
    try {
      apply(result.body);
    } catch {
      setTrainingStatus('failed');
    }
  }

  async function clear(discardPending = false) {
    setError(null);
    const pending = latest.current?.pending ?? [];
    try {
      assertCanClear(pending, discardPending);
      setSyncStatus('idle');
      setSyncMessage(null);
      setTrainingStatus('idle');
      trainingAttempt.current = 0;
      setReads([]);
      readCache.clear();
      setCatalog(null);
      setCatalogStatus('idle');
      await store(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  const pending = saved?.pending ?? [];
  const value: OrbeData = {
    loading,
    sessionIssue,
    snapshot: saved ? withChanges(saved.snapshot, pending) : null,
    error,
    pendingCount: pending.length,
    syncStatus,
    syncMessage,
    importBackup,
    loadFromCloud,
    setConsumed,
    setQuantity,
    setGrams,
    swapFood,
    addAssessment,
    deleteAssessment,
    setProjection,
    drink,
    addExtra,
    deleteExtra,
    weigh,
    answerNote,
    finishDay,
    applyDiet,
    applyDraft,
    copyDay,
    revertDay,
    freeMeal,
    undoFreeMeal,
    removeFood,
    saveTemplate,
    applyTemplate,
    deleteTemplate,
    retrySync: send,
    training: saved?.training ?? null,
    trainingStatus,
    refreshTraining,
    readTraining,
    catalog,
    catalogStatus,
    loadCatalog,
    clear,
  };
  return (
    <OrbeContext value={value}>
      {children}
      {syncStatus === 'sending' && pending.length ? (
        <CloudBridge<WriteResult> key={batch.id} script={buildWriteScript(batch.changes, saved?.snapshot.account)} onResult={(result) => handleResult(batch.changes, result)} />
      ) : null}
      {trainingStatus === 'loading' ? <CloudBridge<{ type: 'loaded'; body: string }> key={`treinos-${trainingRound}`} script={READ_WORKOUTS_SCRIPT} onResult={handleTraining} /> : null}
      {reads.length ? <CloudBridge<{ type: 'loaded'; body: string }> key={`leitura-${reads[0].id}`} script={reads[0].script} timeout={reads[0].timeout} onResult={(result) => finishRead(reads[0], result)} /> : null}
    </OrbeContext>
  );
}

/** Leitura feita ao abrir a tela. `script` null não busca nada; `parse` precisa ser uma função fixa. */
export function useTrainingRead<T>(script: string | null, parse: (body: string) => T) {
  const { readTraining } = useOrbe();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: T | null; failure: ReadFailure | null } | null>(null);
  const read = useRef(readTraining);
  useEffect(() => {
    read.current = readTraining;
  });
  const key = `${attempt}:${script}`;
  useEffect(() => {
    if (!script) return;
    let active = true;
    // Tentar de novo sempre busca; só a primeira leitura aproveita a resposta recente.
    const recent = attempt === 0 ? cachedRead(script) : null;
    const reading = recent === null ? read.current(script) : Promise.resolve<TrainingReadResult>({ type: 'loaded', body: recent });
    reading.then((answer) => {
      if (!active) return;
      if (answer.type !== 'loaded') return setResult({ key, data: null, failure: failureOf(answer) });
      if (recent === null) readCache.set(script, { at: Date.now(), body: answer.body });
      try {
        setResult({ key, data: parse(answer.body), failure: null });
      } catch {
        setResult({ key, data: null, failure: 'failed' });
      }
    });
    return () => {
      active = false;
    };
  }, [key, attempt, script, parse]);
  const current = result?.key === key ? result : null;
  const expired = useRef(false);
  useEffect(() => {
    expired.current = current?.failure === 'login';
  });
  // De volta da tela de entrar: lê de novo.
  useFocusEffect(useCallback(() => {
    if (expired.current) setAttempt((value) => value + 1);
  }, []));
  return { data: current?.data ?? null, failure: current?.failure ?? null, loading: Boolean(script) && !current, retry: () => setAttempt((value) => value + 1) };
}

export function useOrbe() {
  const value = use(OrbeContext);
  if (!value) throw new Error('useOrbe precisa estar dentro de OrbeProvider.');
  return value;
}

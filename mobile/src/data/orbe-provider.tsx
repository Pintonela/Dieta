import { useFocusEffect } from 'expo-router';
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { CloudBridge } from '@/components/cloud-bridge';
import { CloudLogout } from '@/components/cloud-logout';
import { forgetPerson } from '@/data/goal-store';
import type { BridgeFailure } from '@/data/cloud';
import { asAccount, together, travelsAlone, READ_CATALOG_SCRIPT, READ_STATE_SCRIPT, READ_WORKOUTS_SCRIPT } from '@/data/cloud-workouts';
import { buildWriteScript, describeFailure, type WriteResult } from '@/data/cloud-write';
import { readSession, signOut, type SessionIssue } from '@/data/session';
import { deleteSnapshot, pickBackupText, readLive, readPlans, readSnapshot, writeSnapshot } from '@/data/snapshot-storage';
import { syncReminders } from '@/data/reminders';
import type { DiaryFood } from '@/domain/diary';
import { MAX_TEMPLATES, dietKey, type DietAdjust } from '@/domain/diet';
import { createFoodRemove } from '@/domain/food-remove';
import { createFreeMeal, createFreeMealUndo } from '@/domain/free-meal';
import { assertCanClear, createMarks, queueChanges, removeSent, withChanges, type Change } from '@/domain/marks';
import { dayIdOf, isOtherAccount, onArrival, openCopy, ownerMark, parseBackup, parseCloudState, type DayId, type OrbeSnapshot } from '@/domain/orbe-state';
import { createAssessment } from '@/domain/assessment';
import type { DietDraft } from '@/domain/nutri-draft';
import type { ProjectionEdit } from '@/domain/projection';
import type { NoteEdit } from '@/domain/day-note';
import { addWater } from '@/domain/water';
import { createQuantityEdit, findFood, inputFor, type FoodTarget } from '@/domain/quantity';
import type { SwapOption } from '@/domain/swap-table';
import { createSwap } from '@/domain/swaps';
import { parseSaved, waiting } from '@/domain/saved-items';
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
  setConsumed: (mealId: string, indexes: number[], done: boolean | 'clear') => void;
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
  answerNote: (date: string, field: NoteEdit['field'], value: string | null) => void;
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
  /** Pedidos ao Worker, um por vez, com a sessão do Access: treinos e Norbi. */
  readTraining: (script: string, timeout?: number) => Promise<TrainingReadResult>;
  /** Exercícios do Hevy, em memória enquanto o app está aberto. A cópia duradoura fica no servidor. */
  catalog: Catalog | null;
  catalogStatus: 'idle' | 'loading' | ReadFailure;
  /** Sem `force`, não busca de novo o que já está completo. */
  loadCatalog: (force?: boolean) => void;
  /** `false`: algo ainda não foi enviado, e nada foi apagado. */
  clear: (discardPending?: boolean) => Promise<boolean>;
  /** Encerra a sessão e tira os dados deste aparelho. `false`: sem internet, nada muda. */
  leave: (discardPending?: boolean) => Promise<boolean>;
  /** Quantas vezes os dados deste aparelho foram apagados desde que o app abriu. */
  wipes: number;
  /** Outra conta entrou, e a anterior tem algo que só existe aqui: espera a pessoa decidir. */
  handover: Handover | null;
};
type Handover = { count: number; live: boolean; accept: () => Promise<void>; back: () => Promise<void> };

export const OrbeContext = createContext<OrbeData | null>(null);

/** Respostas de leitura guardadas por pouco tempo: voltar a uma tela não refaz a busca. */
const READ_CACHE_MS = 60_000;
const readCache = new Map<string, { at: number; body: string }>();
const cachedRead = (script: string) => {
  const entry = readCache.get(script);
  return entry && Date.now() - entry.at < READ_CACHE_MS ? entry.body : null;
};

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Erro inesperado.');

/** O que a conta anterior ainda não enviou: mudanças da dieta, rotinas e um treino aberto. */
async function unsentOf(pending: number): Promise<{ count: number; live: boolean } | null> {
  const [plans, live] = await Promise.all([readPlans().catch(() => null), readLive().catch(() => null)]);
  const count = pending + waiting(parseSaved(plans));
  return count || live ? { count, live: live !== null } : null;
}

/** Nova tentativa de envio depois de uma falha: 15 s, 30 s, 1 min… até 5 min. */
const retryDelay = (failures: number) => Math.min(300_000, 15_000 * 2 ** failures);
const REFRESH_MS = 60_000;

/** Espera antes de enviar, para juntar toques seguidos. */
const GATHER_MS = 1500;

// Sem `throw` nem condição direto num `try`: com eles o React Compiler deixa este componente sem otimizar.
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
  /** Uma leitura dos treinos está a caminho. */
  const trainingAsked = useRef(false);
  /** Uma tela pediu os treinos antes de os dados abrirem: o pedido espera, em vez de se perder. */
  const trainingWanted = useRef(false);
  const [reads, setReads] = useState<TrainingRead[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogStatus, setCatalogStatus] = useState<OrbeData['catalogStatus']>('idle');
  // Cópia imediata: dois toques seguidos não podem partir do mesmo estado antigo.
  const latest = useRef<Saved | null>(null);
  const readId = useRef(0);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  /** Dono da cópia que veio cortada, até a nuvem dizer quem está entrando. */
  const broken = useRef<string | null>(null);
  /** A cópia do aparelho estragou: o aviso fica até a leitura seguinte. */
  const cut = useRef(false);
  const failures = useRef(0);
  const soon = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshedAt = useRef(0);
  const [wipes, setWipes] = useState(0);
  const [stranger, setStranger] = useState<{ count: number; live: boolean; body: string } | null>(null);
  const answers = useRef(new Map<number, (result: TrainingReadResult) => void>());
  const [leaving, setLeaving] = useState<((ended: boolean) => void) | null>(null);

  /** Mostra na hora e grava no aparelho em ordem. */
  function store(next: Saved | null) {
    latest.current = next;
    setSaved(next);
    if (!next) {
      forgetPerson();
      setWipes((count) => count + 1);
    }
    const write = writes.current.then(() =>
      next ? writeSnapshot(JSON.stringify({ ...(next.snapshot.account ? { account: next.snapshot.account } : {}), ...next.snapshot, pending: next.pending, training: next.training })) : deleteSnapshot(),
    );
    writes.current = write.catch(() => {});
    return write;
  }

  // Depois de `store`: usar a função antes de ela existir tira este componente do React Compiler, e cada toque redesenha todas as abas.
  useEffect(() => {
    let active = true;
    const open = async () => {
      const [content, answer] = await Promise.all([readSnapshot(), readSession()]);
      const { kept, owner, cut: lostQueue } = openCopy(content);
      // Cópia estragada: sai do caminho, e os dados voltam da nuvem.
      if (content !== null && kept === null) {
        // Sem saber de quem era, nada fica: pode ser de outra pessoa.
        broken.current = owner;
        cut.current = lostQueue;
        if (active && cut.current) setSyncMessage('A cópia guardada neste aparelho estragou. Recuperei o que está na sua conta. Confira as suas últimas marcações.');
        await (owner ? writeSnapshot(ownerMark(owner)) : eraseDevice());
      }
      if (active) setSessionIssue(answer.issue);
      const fresh = answer.body === null ? null : parseCloudState(answer.body);
      if (fresh && broken.current) {
        const lost = await unsentOf(0);
        const what = onArrival(broken.current, fresh.account, Boolean(lost));
        if (what === 'ask' && lost && answer.body !== null) {
          if (active) setStranger({ ...lost, body: answer.body });
          return { content: null, fresh: null };
        }
        if (what === 'erase') await eraseDevice();
        broken.current = null;
      }
      const before = kept === null ? null : (JSON.parse(kept) as OrbeSnapshot & { pending?: Change[] });
      const unsent = before && (await unsentOf(before.pending?.length ?? 0));
      const what = onArrival(before?.account, fresh?.account, Boolean(unsent));
      // Outra pessoa entrou neste aparelho: nada da anterior fica, a não ser que ela tenha algo por enviar.
      if (what === 'ask' && unsent && answer.body !== null) {
        if (active) setStranger({ ...unsent, body: answer.body });
        return { content: null, fresh: null };
      }
      if (what === 'keep') return { content: kept, fresh };
      await eraseDevice();
      return { content: null, fresh };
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
        if (fresh) store(latest.current).catch(() => {});
        else setSaved(latest.current);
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

  function send() {
    setSyncMessage(null);
    setSyncStatus('sending');
    // O lote é fixado aqui: mudanças feitas durante o envio ficam para o próximo.
    const changes = latest.current?.pending ?? [];
    setBatch(({ id }) => ({ id: id + 1, changes }));
  }

  /** Quem esperava uma resposta recebe a falha: ninguém fica preso esperando. */
  function dropReads() {
    const open = [...answers.current.values()];
    answers.current.clear();
    setReads([]);
    for (const resolve of open) resolve({ type: 'failed', status: 0, error: 'network' });
  }

  async function importBackup() {
    setError(null);
    const load = async () => {
      if (latest.current?.pending.length) throw new Error('Há alterações aguardando envio. Atualize da nuvem antes de importar.');
      const content = await pickBackupText();
      if (content !== null) await store({ snapshot: { ...parseBackup(content), account: latest.current?.snapshot.account ?? broken.current ?? undefined }, pending: [], training: latest.current?.training });
    };
    try {
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function loadFromCloud(body: string, discard = false) {
    setError(null);
    const load = async () => {
      const next = parseCloudState(body);
      // Outra conta neste aparelho: apaga tudo da anterior antes de mostrar a nova.
      const unsent = await unsentOf(latest.current?.pending.length ?? 0);
      const what = onArrival(latest.current ? latest.current.snapshot.account : broken.current ?? undefined, next.account, Boolean(unsent));
      if (what === 'ask' && unsent && !discard) return setStranger({ ...unsent, body });
      broken.current = null;
      refreshedAt.current = Date.now();
      if (what !== 'keep' || discard) {
        dropReads();
        setCatalog(null);
        await store(null);
      }
      const pending = latest.current?.pending ?? [];
      await store({ snapshot: next, pending, training: latest.current?.training });
      // Acabou de entrar: a tela Treinos pode buscar de novo.
      if (!trainingAsked.current) {
        trainingAttempt.current = 0;
        setTrainingStatus('idle');
      }
      readCache.clear();
      if (pending.length) send();
      else {
        setSyncStatus('idle');
        if (!cut.current) setSyncMessage(null);
        cut.current = false;
      }
    };
    try {
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  const handover: Handover | null = stranger && {
    count: stranger.count,
    live: stranger.live,
    accept: async () => {
      await loadFromCloud(stranger.body, true);
      setStranger(null);
    },
    /** Encerra só a sessão da conta nova: o que é da anterior continua no aparelho. */
    back: async () => {
      setError(null);
      if (signOut) return signOut();
      const ended = await new Promise<boolean>((resolve) => setLeaving(() => resolve));
      setLeaving(null);
      if (!ended) return setError('Não consegui sair agora. Confira a internet e tente de novo.');
      setStranger(null);
      setSyncStatus('login');
      setSyncMessage('Entre com a conta anterior para enviar o que falta.');
    },
  };

  function setConsumed(mealId: string, indexes: number[], done: boolean | 'clear') {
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
    const change = addWater(withChanges(current.snapshot, current.pending), ml);
    if (change) enqueue(current, [change]);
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

  function answerNote(date: string, field: NoteEdit['field'], value: string | null) {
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
    // Vários toques seguidos viram um envio só. A fila já está salva no aparelho.
    if (!soon.current) soon.current = setTimeout(() => sendNow.current(), GATHER_MS);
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
      failures.current += 1;
      setSyncStatus('failed');
      setSyncMessage(describeFailure(result));
      return;
    }
    const apply = (body: string, skipped: boolean) => {
      const pending = removeSent(current.pending, sent);
      failures.current = 0;
      refreshedAt.current = Date.now();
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
    return new Promise<TrainingReadResult>((resolve) => {
      const id = ++readId.current;
      answers.current.set(id, resolve);
      setReads((list) => [...list, { id, script, timeout, resolve }]);
    });
  }

  function finishRead({ id, script, resolve }: TrainingRead, result: TrainingReadResult) {
    answers.current.delete(id);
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
    trainingWanted.current = latest.current?.snapshot.source !== 'cloud';
    if (trainingWanted.current || trainingAsked.current) return;
    if (!force && clockNow() - trainingAttempt.current < TRAINING_INTERVAL_MS) return;
    const mine = clockNow();
    trainingAttempt.current = mine;
    trainingAsked.current = true;
    setTrainingStatus('loading');
    readTraining(READ_WORKOUTS_SCRIPT).then((answer) => {
      // Os dados foram apagados do aparelho no meio: esta resposta não vale mais.
      if (trainingAttempt.current !== mine) return;
      trainingAsked.current = false;
      handleTraining(answer);
    });
  }

  function handleTraining(result: TrainingReadResult) {
    const current = latest.current;
    if (result.type !== 'loaded') return setTrainingStatus(result.type);
    if (!current) return setTrainingStatus('idle');
    const apply = (body: string) => {
      const training = parseTraining(body);
      readCache.clear();
      store({ ...current, training }).catch(() => setError('Não foi possível salvar neste aparelho.'));
      setTrainingStatus('idle');
    };
    try {
      apply(result.body);
    } catch {
      setTrainingStatus('failed');
    }
  }

  /** Ao abrir e ao voltar ao app: envia o que ficou para trás ou busca o que outro aparelho gravou. */
  function refresh() {
    const start = latest.current;
    if (!start || start.snapshot.source !== 'cloud' || syncStatus === 'sending' || syncStatus === 'login') return;
    if (start.pending.length) return send();
    if (Date.now() - refreshedAt.current < REFRESH_MS) return;
    refreshedAt.current = Date.now();
    readTraining(READ_STATE_SCRIPT).then((answer) => {
      const current = latest.current;
      if (answer.type === 'login' && current) {
        setSyncStatus('login');
        setSyncMessage('Sua sessão terminou. Entre de novo para ver os dados mais novos.');
        return;
      }
      // Algo mudou aqui durante a busca: o envio já traz a versão nova.
      if (answer.type !== 'loaded' || !current || current.snapshot !== start.snapshot || current.pending.length) return;
      try {
        const next = parseCloudState(answer.body);
        if (isOtherAccount(current.snapshot, next)) loadFromCloud(answer.body);
        else store({ ...current, snapshot: next }).catch(() => setError('Não foi possível salvar neste aparelho.'));
      } catch {
        // Resposta estranha: a cópia do aparelho continua valendo.
      }
    });
  }
  function sendWaiting() {
    if (soon.current) clearTimeout(soon.current);
    soon.current = null;
    // Durante um envio não precisa: ao terminar, ele já leva o que sobrou.
    if (latest.current?.pending.length && syncStatus !== 'sending') send();
  }
  const sendNow = useRef(sendWaiting);
  const refreshNow = useRef(refresh);
  useEffect(() => { refreshNow.current = refresh; sendNow.current = sendWaiting; });
  useEffect(() => {
    const back = () => refreshNow.current();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') back();
      else if (soon.current) sendNow.current();
    });
    if (Platform.OS === 'web') window.addEventListener('online', back);
    return () => {
      listener.remove();
      if (Platform.OS === 'web') window.removeEventListener('online', back);
    };
  }, []);
  // No celular os dados de abertura são a cópia do aparelho; no navegador, já vieram da nuvem.
  useEffect(() => {
    if (!loading && Platform.OS !== 'web') refreshNow.current();
  }, [loading]);
  const trainingNow = useRef(refreshTraining);
  useEffect(() => { trainingNow.current = refreshTraining; });
  useEffect(() => {
    if (trainingWanted.current) trainingNow.current();
  }, [loading, saved?.snapshot.account]);
  // Sem internet, tenta de novo sozinho.
  useEffect(() => {
    if (syncStatus !== 'failed') return;
    const timer = setTimeout(() => refreshNow.current(), retryDelay(failures.current));
    return () => clearTimeout(timer);
  }, [syncStatus, batch.id]);

  async function clear(discardPending = false) {
    setError(null);
    const pending = latest.current?.pending ?? [];
    try {
      assertCanClear(pending, discardPending);
      setSyncStatus('idle');
      setSyncMessage(null);
      setTrainingStatus('idle');
      trainingAttempt.current = 0;
      trainingAsked.current = false;
      dropReads();
      readCache.clear();
      setCatalog(null);
      setCatalogStatus('idle');
      await store(null);
      return true;
    } catch (cause) {
      setError(messageOf(cause));
      return false;
    }
  }

  async function leave(discardPending = false) {
    setError(null);
    if ((latest.current?.pending.length ?? 0) > 0 && !discardPending) return false;
    const before = await unsentOf(0);
    // No navegador, sair é abrir uma página: sem internet, a sessão continuaria aberta.
    if (signOut && !navigator.onLine) {
      setError('Você está sem internet. Conecte-se para sair da conta.');
      return false;
    }
    // Descartadas antes de sair: um reenvio no meio traria de volta uma conta apagada.
    if (latest.current?.pending.length) {
      setSyncStatus('idle');
      await store({ ...latest.current, pending: [] });
    }
    // No navegador a página fecha ao sair: os avisos são cancelados antes, enquanto ainda há sessão.
    if (signOut) await Promise.race([syncReminders([]).catch(() => {}), new Promise((resolve) => setTimeout(resolve, 4000))]);
    if (!signOut) {
      const ended = await new Promise<boolean>((resolve) => setLeaving(() => resolve));
      setLeaving(null);
      if (!ended) {
        setError('Não consegui sair agora. Confira a internet e tente de novo.');
        return false;
      }
    }
    // Uma mudança feita durante a saída impede a limpeza: a pessoa fica sabendo, em vez de sair com dados no aparelho.
    const now = discardPending ? null : await unsentOf(0);
    if (now && (now.count > (before?.count ?? 0) || (now.live && !before?.live))) {
      setError('Algo mudou nos seus treinos durante a saída. Nada foi apagado: confira e saia de novo.');
      return false;
    }
    if (!(await clear(discardPending))) return false;
    signOut?.();
    return true;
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
    leave,
    wipes,
    handover,
  };
  return (
    <OrbeContext value={value}>
      {children}
      {syncStatus === 'sending' && pending.length ? (
        <CloudBridge<WriteResult> key={batch.id} script={buildWriteScript(batch.changes, saved?.snapshot.account)} onResult={(result) => handleResult(batch.changes, result)} />
      ) : null}
      {leaving ? <CloudLogout onDone={leaving} /> : null}
      <Reads list={reads} account={saved?.snapshot.account} onDone={finishRead} />
    </OrbeContext>
  );
}

type Loaded = { type: 'loaded'; body: string };
/** Espera curta para juntar o que as telas pedem ao abrir: no Android, cada pedido separado abre uma página escondida. */
const JOIN_MS = 60;
/** A IA demora: ela tem fila própria, para não segurar o envio de um treino. */
function Reads({ list, account, onDone }: { list: TrainingRead[]; account: Parameters<typeof asAccount>[1]; onDone: (read: TrainingRead, result: TrainingReadResult) => void }) {
  const [group, setGroup] = useState<TrainingRead[]>([]);
  const open = group.some((read) => list.includes(read));
  useEffect(() => {
    if (open || !list.some(({ timeout }) => !timeout)) return;
    const timer = setTimeout(() => {
      const quick = list.filter(({ timeout }) => !timeout);
      const until = quick.findIndex(({ script }) => travelsAlone(script));
      setGroup(until === 0 ? quick.slice(0, 1) : quick.slice(0, until < 0 ? MOST_TOGETHER : Math.min(until, MOST_TOGETHER)));
    }, JOIN_MS);
    return () => clearTimeout(timer);
  }, [open, list]);
  const slow = list.find(({ timeout }) => timeout);
  const share = (result: Loaded | BridgeFailure) => {
    const answers = result.type === 'loaded' ? (JSON.parse(result.body) as string[]) : null;
    group.forEach((read, index) => onDone(read, answers ? (JSON.parse(answers[index]) as TrainingReadResult) : (result as BridgeFailure)));
  };
  return (
    <>
      {open ? <CloudBridge<Loaded> key={`leituras-${group[0].id}`} script={together(group.map(({ script }) => asAccount(script, account)))} onResult={share} /> : null}
      {slow ? <CloudBridge<Loaded> key={`leitura-${slow.id}`} script={asAccount(slow.script, account)} timeout={slow.timeout} onResult={(result) => onDone(slow, result)} /> : null}
    </>
  );
}
const MOST_TOGETHER = 6;
const clockNow = () => Date.now();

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

/** Nada da pessoa anterior fica no aparelho, nem a meta de passos e a última falha. */
function eraseDevice() {
  forgetPerson();
  return deleteSnapshot();
}

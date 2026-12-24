import { useSyncExternalStore } from 'react';

import type { Routine } from '@/domain/training';

/** Rotina aberta no editor. Fica na memória para a tela de escolher exercício poder acrescentar nela. */
type Draft = { routine: Routine; isNew: boolean; changed: boolean };
let draft: Draft | null = null;
const listeners = new Set<() => void>();
function store(next: Draft | null) {
  draft = next;
  listeners.forEach((listener) => listener());
}
export const openDraft = (routine: Routine, isNew = false) => store({ routine, isNew, changed: false });
/** Um erro da mudança sobe para quem chamou. */
export const editDraft = (change: (routine: Routine) => Routine) => { if (draft) store({ ...draft, routine: change(draft.routine), changed: true }); };
export const closeDraft = () => store(null);
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useDraft = () => useSyncExternalStore(subscribe, () => draft, () => draft);

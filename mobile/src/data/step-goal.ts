import { useSyncExternalStore } from 'react';

import { currentGoal, keepGoal, watchGoal } from '@/data/goal-store';
import { useOrbe } from '@/data/orbe-provider';
import { parseStepGoal, stepRange } from '@/domain/health';

/** `goal`: a escolhida, ou o começo da faixa dos estudos para a idade. `null`: sem escolha e sem idade. */
export function useStepGoal() {
  const { snapshot } = useOrbe();
  const account = snapshot?.account ?? '';
  const chosen = parseStepGoal(useSyncExternalStore(watchGoal, currentGoal, currentGoal), account);
  const choose = (next: number | null) => keepGoal(next === null ? '' : JSON.stringify({ account, goal: next }));
  return { goal: chosen ?? stepRange(snapshot?.measurements[0]?.body?.age ?? null)?.[0] ?? null, chosen, choose };
}

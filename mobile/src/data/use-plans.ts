import { useEffect, useState } from 'react';

import { readPlans, writePlans } from '@/data/snapshot-storage';
import { parsePlans, type WorkoutPlan } from '@/domain/workout-plan';

/** Treinos montados e guardados neste aparelho. `null` enquanto o aparelho não respondeu. */
export function usePlans() {
  const [plans, setPlans] = useState<WorkoutPlan[] | null>(null);
  useEffect(() => {
    let active = true;
    readPlans().catch(() => null).then((content) => {
      if (active) setPlans(parsePlans(content));
    });
    return () => {
      active = false;
    };
  }, []);
  /** Lê de novo antes de gravar: outra tela pode ter mudado a lista. */
  const change = async (action: (plans: WorkoutPlan[]) => WorkoutPlan[]) => {
    const next = action(parsePlans(await readPlans()));
    await writePlans(JSON.stringify(next));
    setPlans(next);
  };
  return { plans, change };
}

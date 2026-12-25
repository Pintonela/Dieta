import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useOrbe } from '@/data/orbe-provider';
import { readSeen } from '@/data/snapshot-storage';
import { parseSeen, standingsOf } from '@/domain/achievements';
import { localDateKey } from '@/domain/orbe-state';

const dayOf = (time: string) => localDateKey(new Date(time));

/** `seen` fica null enquanto lê: sem isso, a comemoração piscaria. */
export function useAchievements() {
  const { snapshot, training } = useOrbe();
  const [seen, setSeen] = useState<string[] | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    readSeen().then((content) => { if (active) setSeen(parseSeen(content)); }, () => {});
    return () => { active = false; };
  }, []));
  return { standings: snapshot?.source === 'cloud' ? standingsOf(snapshot, training, dayOf) : null, seen };
}

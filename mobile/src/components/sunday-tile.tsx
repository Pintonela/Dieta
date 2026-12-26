import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { MenuTile } from '@/components/ui';
import { readTalk } from '@/data/snapshot-storage';
import { isBlank, type OrbeSnapshot } from '@/domain/orbe-state';
import { talkIsDue } from '@/domain/sunday-talk';

/** Convite para a conversa de domingo. Some depois de vista. */
export function SundayTile({ snapshot, now }: { snapshot: OrbeSnapshot; now: Date }) {
  const [due, setDue] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    readTalk().then((seen) => { if (active) setDue(talkIsDue(seen, now)); }, () => {});
    return () => { active = false; };
  }, [now]));
  if (!due || snapshot.source !== 'cloud' || isBlank(snapshot)) return null;
  return <MenuTile highlight icon={{ ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' }} label="Vamos olhar a sua semana?" detail="Um resumo e uma ideia para a próxima" onPress={() => router.push('/domingo')} />;
}

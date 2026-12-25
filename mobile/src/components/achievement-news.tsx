import { router } from 'expo-router';

import { MenuTile } from '@/components/ui';
import { useAchievements } from '@/data/use-achievements';
import { earnedIds, newsOf, TOTAL } from '@/domain/achievements';

const ICON = { ios: 'trophy', android: 'emoji_events', web: 'emoji_events' } as const;
const open = () => router.push('/conquistas');

/** Em Hoje, só quando há uma nova. Some depois de vista. */
export function AchievementNews() {
  const { standings, seen } = useAchievements();
  const news = standings && seen ? newsOf(standings, seen) : null;
  return news ? <MenuTile highlight icon={ICON} label="Nova conquista!" detail={news} onPress={open} /> : null;
}

export function AchievementTile() {
  const { standings } = useAchievements();
  return standings ? <MenuTile icon={ICON} label="Conquistas" detail={`${earnedIds(standings).length} de ${TOTAL}, pela sua constância`} onPress={open} /> : null;
}

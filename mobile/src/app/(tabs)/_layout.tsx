import { Tabs } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme';

const icon = (name: SymbolViewProps['name']) =>
  function TabIcon({ color }: { color: SymbolViewProps['tintColor'] }) {
    return <SymbolView name={name} tintColor={color} size={24} />;
  };

export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.goldSoft,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 11, lineHeight: 15 },
        tabBarStyle: { height: 60 + bottom, paddingTop: 4, backgroundColor: colors.surface, borderTopColor: colors.border },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Hoje', tabBarIcon: icon({ ios: 'sun.max', android: 'today', web: 'today' }) }} />
      <Tabs.Screen name="planejar" options={{ title: 'Planejar', tabBarIcon: icon({ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }) }} />
      <Tabs.Screen name="treinos" options={{ title: 'Treinos', tabBarIcon: icon({ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }) }} />
      <Tabs.Screen name="evolucao" options={{ title: 'Evolução', tabBarIcon: icon({ ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' }) }} />
      <Tabs.Screen name="mais" options={{ title: 'Mais', tabBarIcon: icon({ ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }) }} />
    </Tabs>
  );
}

import { TopTabs } from 'expo-router/js-top-tabs';
import { StyleSheet, View } from 'react-native';

import { Helper } from '@/components/helper';
import { TabBar, TABS } from '@/components/tab-bar';
import { TabData } from '@/components/tab-data';
import { nativeSwipe, TabSwipe } from '@/components/tab-swipe';

/** As cinco telas ficam lado a lado: deslizar troca de tela, e tocar na barra troca na hora. */
export default function TabsLayout() {
  return (
    <View style={local.fill}>
      <TabSwipe>
      <TopTabs tabBarPosition="bottom" backBehavior="firstRoute" screenOptions={{ animationEnabled: false, swipeEnabled: nativeSwipe }} screenLayout={({ children }) => <TabData>{children}</TabData>} tabBar={(props) => <TabBar {...props} />}>
        {TABS.map(({ name, title }) => <TopTabs.Screen key={name} name={name} options={{ title }} />)}
      </TopTabs>
      </TabSwipe>
      <Helper />
    </View>
  );
}

const local = StyleSheet.create({ fill: { flex: 1 } });

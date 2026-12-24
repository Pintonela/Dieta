import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Helper } from '@/components/helper';
import { TabBar, TABS } from '@/components/tab-bar';

export default function TabsLayout() {
  return (
    <View style={local.fill}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
        {TABS.map(({ name, title }) => <Tabs.Screen key={name} name={name} options={{ title }} />)}
      </Tabs>
      <Helper />
    </View>
  );
}

const local = StyleSheet.create({ fill: { flex: 1 } });

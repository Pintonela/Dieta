import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { LiveProvider } from '@/data/live-provider';
import { OrbeProvider } from '@/data/orbe-provider';
import { colors } from '@/theme';

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.background, card: colors.surface, text: colors.text, primary: colors.purpleBright },
};

export default function RootLayout() {
  return (
    <ThemeProvider value={theme}>
      <OrbeProvider>
        <LiveProvider>
          <Stack screenOptions={{ headerShown: false }} />
          <StatusBar style="light" />
        </LiveProvider>
      </OrbeProvider>
    </ThemeProvider>
  );
}

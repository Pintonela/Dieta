import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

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
        <Stack screenOptions={{ headerShown: false }} />
        <StatusBar style="light" />
      </OrbeProvider>
    </ThemeProvider>
  );
}

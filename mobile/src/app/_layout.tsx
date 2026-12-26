import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';

import { ConsentGate } from '@/components/consent-gate';
import { Crash, ScreenGuard } from '@/components/crash';
import { ReminderSync } from '@/components/reminder-sync';
import { RestAlarm } from '@/components/rest-alarm';
import { RestTimer } from '@/components/rest-timer';
import { LiveProvider } from '@/data/live-provider';
import { paintBrowser } from '@/data/look-storage';
import { OrbeProvider } from '@/data/orbe-provider';
import { loadLibrary } from '@/data/use-library';
import { palettes, useScheme } from '@/theme';

const themeOf = (base: typeof DarkTheme, { background, surface, text, purpleBright }: (typeof palettes)['dark']) =>
  ({ ...base, colors: { ...base.colors, background, card: surface, text, primary: purpleBright } });
const themes = { dark: themeOf(DarkTheme, palettes.dark), light: themeOf(DefaultTheme, palettes.light) };

export const ErrorBoundary = Crash;

export default function RootLayout() {
  const scheme = useScheme();
  // O fundo atrás das telas aparece ao abrir o teclado e ao trocar de tela.
  useEffect(() => {
    paintBrowser(palettes[scheme].background);
    SystemUI.setBackgroundColorAsync(palettes[scheme].background).catch(() => {});
  }, [scheme]);
  // Deixa a lista de exercícios pronta depois que o app abriu.
  useEffect(() => {
    const timer = setTimeout(() => { loadLibrary().catch(() => {}); }, 5000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <ThemeProvider value={themes[scheme]}>
      <OrbeProvider>
        <LiveProvider>
          <Stack screenOptions={{ headerShown: false }} screenLayout={({ children }) => <ScreenGuard>{children}</ScreenGuard>} />
          <ConsentGate />
          <RestTimer />
          <RestAlarm />
          <ReminderSync />
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        </LiveProvider>
      </OrbeProvider>
    </ThemeProvider>
  );
}

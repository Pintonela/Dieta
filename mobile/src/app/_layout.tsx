import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { ConsentGate } from '@/components/consent-gate';
import { RootCrash, ScreenGuard } from '@/components/crash';
import { Handover } from '@/components/handover';
import { Opening } from '@/components/opening';
import { ReminderSync } from '@/components/reminder-sync';
import { RestAlarm } from '@/components/rest-alarm';
import { RestTimer } from '@/components/rest-timer';
import { LiveProvider } from '@/data/live-provider';
import { paintBrowser } from '@/data/look-storage';
import { OrbeProvider } from '@/data/orbe-provider';
import { preloadScreens } from '@/data/preload-screens';
import { loadLibrary } from '@/data/use-library';
import { palettes, useScheme } from '@/theme';

const themeOf = (base: typeof DarkTheme, { background, surface, text, purpleBright }: (typeof palettes)['dark']) =>
  ({ ...base, colors: { ...base.colors, background, card: surface, text, primary: purpleBright } });
const themes = { dark: themeOf(DarkTheme, palettes.dark), light: themeOf(DefaultTheme, palettes.light) };

export const ErrorBoundary = RootCrash;

export default function RootLayout() {
  const scheme = useScheme();
  const [opening, setOpening] = useState(true);
  const opened = useCallback(() => setOpening(false), []);
  // O fundo atrás das telas aparece ao abrir o teclado e ao trocar de tela.
  useEffect(() => {
    paintBrowser(palettes[scheme].background);
    SystemUI.setBackgroundColorAsync(palettes[scheme].background).catch(() => {});
  }, [scheme]);
  // Deixa prontas, depois que o app abriu, as telas do dia a dia e a lista de exercícios.
  useEffect(() => {
    const timer = setTimeout(() => { preloadScreens().then(loadLibrary).catch(() => {}); }, 5000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <ThemeProvider value={themes[scheme]}>
      <OrbeProvider>
        <LiveProvider>
          {/* Com a abertura na frente, o leitor de tela não lê o que está atrás. */}
          <View style={{ flex: 1 }} aria-hidden={opening} accessibilityElementsHidden={opening} importantForAccessibility={opening ? 'no-hide-descendants' : 'auto'}>
          <Stack screenOptions={{ headerShown: false }} screenLayout={({ children }) => <ScreenGuard>{children}</ScreenGuard>} />
          <ConsentGate />
          <RestTimer />
          </View>
          <Handover />
          <RestAlarm />
          <ReminderSync />
          <Opening onClose={opened} />
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        </LiveProvider>
      </OrbeProvider>
    </ThemeProvider>
  );
}

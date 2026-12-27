import { useSyncExternalStore } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';

import { keepLook, readLook } from '@/data/look-storage';

/** Nome mostrado no alto das telas. Trocar de marca começa aqui. */
export const BRAND = 'NORBI';

/** Paleta do app: laranja queimado, do Norbi, é ação e progresso; roxo é apoio. Os nomes `gold` ficaram da paleta antiga. */
const dark = {
  background: '#1c162b',
  surface: '#231c35',
  card: '#2b2340',
  cardElevated: '#3a3055',
  /** Fundo da aba aberta na barra de baixo. */
  highlight: '#54428a',
  border: 'rgba(169, 139, 214, 0.2)',
  /** Contorno dos botões de apoio. */
  outline: 'rgba(169, 139, 214, 0.72)',
  /** Luz de cima e sombra embaixo: dá relevo aos cartões sem peso para o celular. */
  lift: 'inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 8px 20px rgba(0, 0, 0, 0.28)',
  /** Botão principal e item escolhido; `onAction` é o que se escreve em cima. */
  action: '#efae72',
  onAction: '#1c162b',
  purple: '#7654a8',
  onPurple: '#f4eff8',
  purpleBright: '#a98bd6',
  gold: '#efae72',
  /** Texto, ícone e linha de destaque. */
  goldSoft: '#f3be8d',
  /** Barra, anel e linha preenchidos. */
  progress: '#efae72',
  mascot: '#efae72',
  /** Trilho dos anéis e barras. */
  track: '#40365a',
  /** Cores dos macros em gráficos, conferidas para daltonismo sobre `card`. */
  protein: '#2fa87c',
  carbs: '#a07de0',
  fat: '#c08a2a',
  fiber: '#d9657a',
  /** Fases do sono: conferidas entre si para daltonismo e com contraste de 3 ou mais sobre `card`. */
  awake: '#f2849a',
  rem: '#efb84f',
  light: '#b9a4f7',
  deep: '#3a8fd8',
  text: '#f4eff8',
  muted: '#b8acbf',
  danger: '#f0a3a3',
};
export type Colors = typeof dark;

/** No claro, o laranja de texto e de linha escurece mais que o dos botões, para dar leitura. */
const light: Colors = {
  background: '#fbf7f2',
  surface: '#f5eee6',
  card: '#ffffff',
  cardElevated: '#f6f1fb',
  highlight: '#e9def7',
  border: 'rgba(106, 69, 163, 0.16)',
  outline: 'rgba(106, 69, 163, 0.65)',
  lift: '0 6px 18px rgba(74, 48, 120, 0.1)',
  action: '#d27f3c',
  onAction: '#1d1529',
  purple: '#7654a8',
  onPurple: '#ffffff',
  purpleBright: '#6a45a3',
  gold: '#8a4a18',
  goldSoft: '#8a4a18',
  progress: '#b8652a',
  mascot: '#d27f3c',
  track: '#ebe2dc',
  protein: '#1f8a63',
  carbs: '#7c55c7',
  fat: '#a06d0e',
  fiber: '#c04a61',
  awake: '#b3234f',
  rem: '#a87005',
  light: '#8c69d8',
  deep: '#175f9e',
  text: '#1d1529',
  muted: '#5c5068',
  danger: '#b3261e',
};
export const palettes = { dark, light };

export type Look = 'light' | 'dark' | 'phone';
export const LOOKS: { value: Look; label: string }[] = [{ value: 'light', label: 'Claro' }, { value: 'dark', label: 'Escuro' }, { value: 'phone', label: 'Igual ao celular' }];

/** Aparência escolhida. É do aparelho, não da conta: continua depois de sair. */
const kept = readLook();
let look: Look = kept === 'light' || kept === 'dark' ? kept : 'phone';
const watchers = new Set<() => void>();
const watch = (run: () => void) => {
  watchers.add(run);
  return () => { watchers.delete(run); };
};
const current = () => look;
export function setLook(next: Look) {
  look = next;
  watchers.forEach((run) => run());
  try {
    keepLook(next);
  } catch {
    // Sem espaço para guardar, vale até fechar o app.
  }
}
export const useLook = () => useSyncExternalStore(watch, current, current);

/** O que a pessoa escolheu; sem escolha, o modo do celular; sem resposta dele, o escuro. */
export function useScheme(): 'light' | 'dark' {
  const phone = useColorScheme();
  const chosen = useLook();
  return chosen === 'phone' ? (phone === 'light' ? 'light' : 'dark') : chosen;
}
export const useColors = () => palettes[useScheme()];

type Sheet = Parameters<typeof StyleSheet.create>[0];
/** Folha de estilo que muda com o modo. Uso: `const useLocal = themed((colors) => ({ ... }))`. */
export function themed<S extends Sheet>(build: (colors: Colors) => S & Sheet) {
  const sheets = { dark: StyleSheet.create<S>(build(dark)), light: StyleSheet.create<S>(build(light)) };
  return function useSheet() {
    return sheets[useScheme()];
  };
}

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 10, md: 16, lg: 22 } as const;

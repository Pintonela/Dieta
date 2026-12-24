/** Nome mostrado no alto das telas. Trocar de marca começa aqui. */
export const BRAND = 'NORBI';

/** Paleta do app: dourado é ação e progresso; roxo é apoio. */
export const colors = {
  background: '#0f0b16',
  surface: '#15101e',
  card: '#1b1526',
  cardElevated: '#2a2038',
  /** Fundo da aba aberta na barra de baixo. */
  highlight: '#4a3770',
  border: 'rgba(197, 161, 91, 0.35)',
  purple: '#7654a8',
  purpleBright: '#a98bd6',
  gold: '#c5a15b',
  goldSoft: '#e0c78f',
  /** Trilho dos anéis e barras. */
  track: '#30263f',
  /** Cores dos macros em gráficos, conferidas para daltonismo sobre `card`. */
  protein: '#2fa87c',
  carbs: '#a07de0',
  fat: '#c08a2a',
  fiber: '#d9657a',
  text: '#f4eff8',
  muted: '#b8acbf',
  danger: '#f0a3a3',
} as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 10, md: 16, lg: 22 } as const;

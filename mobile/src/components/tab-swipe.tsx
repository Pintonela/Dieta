import { StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';

/** No aparelho, quem desliza é o paginador nativo. No navegador, vale tab-swipe.web.tsx. */
export const TabSwipe = ({ children }: { children: ReactNode }) => <View style={StyleSheet.absoluteFill}>{children}</View>;
export const nativeSwipe = true;

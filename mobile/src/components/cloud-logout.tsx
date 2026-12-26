import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { CLOUD_LOGOUT_URL } from '@/data/cloud';

const TIMEOUT_MS = 20_000;

/** Encerra a sessão do Access nos cookies do WebView. `false`: sem internet, a sessão continua aberta. */
export function CloudLogout({ onDone }: { onDone: (ended: boolean) => void }) {
  const finished = useRef(false);
  const latest = useRef(onDone);
  useEffect(() => { latest.current = onDone; });
  const finish = (ended: boolean) => {
    if (finished.current) return;
    finished.current = true;
    latest.current(ended);
  };
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!finished.current) latest.current(false);
      finished.current = true;
    }, TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object> source={{ uri: CLOUD_LOGOUT_URL }} originWhitelist={['https://*', 'about:*']} setSupportMultipleWindows={false} onError={() => finish(false)} onHttpError={({ nativeEvent }) => { if (nativeEvent.statusCode >= 500) finish(false); }} onLoadEnd={() => finish(true)} />
    </View>
  );
}

const styles = StyleSheet.create({ hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 } });

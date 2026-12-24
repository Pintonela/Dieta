import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { CLOUD_BRIDGE_URL, isCloudOrigin, type BridgeFailure } from '@/data/cloud';

const TIMEOUT_MS = 30_000;

/** WebView invisível que roda um script com a sessão do Access e avisa o resultado uma única vez. */
export function CloudBridge<T>({ script, timeout = TIMEOUT_MS, onResult }: { script: string; timeout?: number; onResult: (result: T | BridgeFailure) => void }) {
  const webView = useRef<WebView<object>>(null);
  const finished = useRef(false);
  // Fixado na montagem: o que mudar depois fica para a próxima ponte.
  const [task] = useState(script);
  const [limit] = useState(timeout);

  const finish = (result: T | BridgeFailure) => {
    if (finished.current) return;
    finished.current = true;
    onResult(result);
  };
  const latestFinish = useRef(finish);
  useEffect(() => {
    latestFinish.current = finish;
  });
  useEffect(() => {
    const timer = setTimeout(() => latestFinish.current({ type: 'failed', status: 0, error: 'timeout' }), limit);
    return () => clearTimeout(timer);
  }, [limit]);

  return (
    <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object>
        ref={webView}
        source={{ uri: CLOUD_BRIDGE_URL }}
        originWhitelist={['https://*', 'about:*']}
        setSupportMultipleWindows={false}
        onLoadEnd={({ nativeEvent }) => {
          if (nativeEvent.url.startsWith(CLOUD_BRIDGE_URL)) webView.current?.injectJavaScript(task);
          // Fora do Worker, a página é a de login: a sessão terminou.
          else if (nativeEvent.url.startsWith('https://') && !isCloudOrigin(nativeEvent.url)) finish({ type: 'login' });
        }}
        onMessage={({ nativeEvent }) => {
          if (!isCloudOrigin(nativeEvent.url)) return;
          try {
            finish(JSON.parse(nativeEvent.data) as T | BridgeFailure);
          } catch {
            finish({ type: 'failed', status: 0, error: 'invalid' });
          }
        }}
        onError={() => finish({ type: 'failed', status: 0, error: 'network' })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});

import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { CLOUD_BRIDGE_URL, isCloudOrigin } from '@/data/cloud';
import { buildWriteScript, type WriteResult } from '@/data/cloud-write';
import type { Change } from '@/domain/marks';

const TIMEOUT_MS = 30_000;

/** WebView invisível que envia um lote de alterações e avisa o resultado uma única vez. */
export function CloudWriter({ changes, onResult }: { changes: Change[]; onResult: (sent: Change[], result: WriteResult) => void }) {
  const webView = useRef<WebView<object>>(null);
  const finished = useRef(false);
  // O lote é fixado na montagem: mudanças feitas durante o envio ficam para o próximo.
  const [batch] = useState(changes);

  const finish = (result: WriteResult) => {
    if (finished.current) return;
    finished.current = true;
    onResult(batch, result);
  };
  const latestFinish = useRef(finish);
  useEffect(() => {
    latestFinish.current = finish;
  });
  useEffect(() => {
    const timer = setTimeout(() => latestFinish.current({ type: 'failed', status: 0, error: 'timeout' }), TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object>
        ref={webView}
        source={{ uri: CLOUD_BRIDGE_URL }}
        originWhitelist={['https://*', 'about:*']}
        setSupportMultipleWindows={false}
        onLoadEnd={({ nativeEvent }) => {
          if (nativeEvent.url.startsWith(CLOUD_BRIDGE_URL)) webView.current?.injectJavaScript(buildWriteScript(batch));
          // Fora do Worker, a página é a de login: a sessão terminou.
          else if (nativeEvent.url.startsWith('https://') && !isCloudOrigin(nativeEvent.url)) finish({ type: 'login' });
        }}
        onMessage={({ nativeEvent }) => {
          if (!isCloudOrigin(nativeEvent.url)) return;
          try {
            finish(JSON.parse(nativeEvent.data) as WriteResult);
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

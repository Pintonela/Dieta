import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Button, Muted } from '@/components/ui';
import { CLOUD_STATE_URL, isCloudOrigin, isCloudStateUrl } from '@/data/cloud';
import { useColors, themed, spacing } from '@/theme';

const READING_TIMEOUT_MS = 30_000;
const SEND_PAGE_TEXT = 'window.ReactNativeWebView.postMessage(document.body ? document.body.textContent : ""); true;';

/**
 * Abre o login do Cloudflare Access e entrega a resposta de /api/state.
 * A sessão fica nos cookies do WebView: o app não lê senha nem token.
 */
export function CloudLogin({ onResponse }: { onResponse: (body: string) => void }) {
  const colors = useColors();
  const styles = useStyles();
  const webView = useRef<WebView<object>>(null);
  const delivered = useRef(false);
  const [reading, setReading] = useState(true);
  const [failed, setFailed] = useState(false);

  // O tempo só conta na busca; na tela de login a pessoa pode demorar.
  useEffect(() => {
    if (!reading || failed) return;
    const timer = setTimeout(() => !delivered.current && setFailed(true), READING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [reading, failed]);

  if (failed) {
    return (
      <View style={styles.message}>
        <Muted>A busca não terminou. Confira a internet e tente de novo.</Muted>
        <Button label="Tentar de novo" onPress={() => { setReading(true); setFailed(false); }} />
      </View>
    );
  }
  return (
    <View style={styles.fill}>
      <WebView<object>
        ref={webView}
        source={{ uri: CLOUD_STATE_URL }}
        originWhitelist={['https://*', 'about:*']}
        setSupportMultipleWindows={false}
        onNavigationStateChange={({ url }) => setReading(isCloudStateUrl(url))}
        onLoadEnd={({ nativeEvent }) => {
          if (isCloudStateUrl(nativeEvent.url)) webView.current?.injectJavaScript(SEND_PAGE_TEXT);
        }}
        onMessage={({ nativeEvent }) => {
          if (delivered.current || !isCloudOrigin(nativeEvent.url)) return;
          delivered.current = true;
          onResponse(nativeEvent.data);
        }}
        onError={() => setFailed(true)}
      />
      {reading ? (
        <View style={[StyleSheet.absoluteFill, styles.cover]}>
          <ActivityIndicator color={colors.gold} />
          <Muted>Buscando seus dados…</Muted>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = themed((colors) => ({
  fill: { flex: 1 },
  message: { padding: spacing.md, gap: spacing.md },
  cover: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: colors.background },
}));

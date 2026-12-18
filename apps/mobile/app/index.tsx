import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import AsyncStorage from '@react-native-async-storage/async-storage';

declare const process: { env: { EXPO_PUBLIC_WEB_URL?: string } };

const DEFAULT_SERVER =
  process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/+$/, '') || 'https://luminova-love.onrender.com';
const SERVER_KEY = 'luminova.webUrl';
// Hostnames used by older APK builds that are no longer deployed.
const LEGACY_SERVERS = new Set([
  'https://luminova-love-web.onrender.com',
  'http://luminova-love-web.onrender.com',
]);
const ALLOWED_SCHEMES = ['http:', 'https:', 'about:', 'blob:', 'data:'];

function normalizeServer(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_SERVER;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return Platform.OS === 'android' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|localhost|127\.)/.test(trimmed)
    ? `http://${trimmed}`
    : `https://${trimmed}`;
}

function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

/**
 * Luminova Love for Android — a full-screen shell around the shared Luminova
 * web app so the phone gets the exact same rooms, chats, calls, watch parties,
 * device movie uploads, games, music and 2D/3D avatar studio as the web build.
 *
 * Camera / microphone / notifications are requested explicitly through the
 * system prompts (react-native-webview forwards getUserMedia requests to the
 * Android runtime permission dialog), and file inputs open the Android
 * document picker so movie files in Downloads/Files can be uploaded.
 */
export default function LuminovaApp() {
  const insets = useSafeAreaInsets();
  const webRef = useRef<WebView>(null);
  const [url, setUrl] = useState(DEFAULT_SERVER);
  const [draft, setDraft] = useState(DEFAULT_SERVER);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [canGoBack, setCanGoBack] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const saved = await AsyncStorage.getItem(SERVER_KEY);
        if (saved && !cancelled) {
          const normalized = normalizeServer(saved);
          if (LEGACY_SERVERS.has(normalized)) {
            // Upgrade devices that still point at the retired web hostname.
            setUrl(DEFAULT_SERVER);
            setDraft(DEFAULT_SERVER);
            void AsyncStorage.setItem(SERVER_KEY, DEFAULT_SERVER).catch(() => undefined);
          } else {
            setUrl(normalized);
            setDraft(normalized);
          }
        }
      } catch {
        // First launch — use the deployed server.
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Android hardware back: navigate WebView history first, then leave the app.
  useEffect(() => {
    const onBack = () => {
      if (editing) {
        setEditing(false);
        return true;
      }
      if (canGoBack && webRef.current) {
        webRef.current.goBack();
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
    return () => sub.remove();
  }, [canGoBack, editing]);

  const applyServer = useCallback(async (raw: string) => {
    const next = normalizeServer(raw);
    setDraft(next);
    setUrl(next);
    setEditing(false);
    setError('');
    setLoading(true);
    setProgress(0);
    try {
      await AsyncStorage.setItem(SERVER_KEY, next);
    } catch {
      // Non-fatal: the server still loads for this session.
    }
  }, []);

  const onShouldStartLoadWithRequest = useCallback(
    (request: WebViewNavigation) => {
      const target = request.url;
      if (!target || target === 'about:blank') return true;
      let scheme = '';
      try {
        scheme = new URL(target).protocol;
      } catch {
        return false;
      }
      if (!ALLOWED_SCHEMES.includes(scheme)) {
        void Linking.openURL(target).catch(() => undefined);
        return false;
      }
      if (scheme === 'about:' || scheme === 'blob:' || scheme === 'data:') return true;
      // Official sites opened by a watch party must leave the Luminova shell so
      // the room, call and chat stay alive inside the app while the partner
      // watches in the browser / their own app.
      if (!sameOrigin(target, url)) {
        void Linking.openURL(target).catch(() => undefined);
        return false;
      }
      return true;
    },
    [url],
  );

  const reload = useCallback(() => {
    setError('');
    setLoading(true);
    webRef.current?.reload();
  }, []);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <TouchableOpacity
          style={styles.barBtn}
          onPress={() => {
            if (canGoBack) webRef.current?.goBack();
          }}
          disabled={!canGoBack}
          accessibilityLabel="Back"
        >
          <Text style={[styles.barBtnText, !canGoBack && styles.dim]}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.barTitle} numberOfLines={1}>
          💗 Luminova Love
        </Text>
        <TouchableOpacity
          style={styles.barBtn}
          onPress={() => setEditing((value) => !value)}
          accessibilityLabel="Change server"
        >
          <Text style={styles.barBtnText}>⚙ Server</Text>
        </TouchableOpacity>
      </View>

      {editing && (
        <View style={styles.editor}>
          <Text style={styles.editorHint}>
            Luminova web address (Render URL or your own server). External sites open in the browser so this room and
            call stay connected.
          </Text>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://luminova-love.onrender.com"
            placeholderTextColor="rgba(255,255,255,0.3)"
            returnKeyType="go"
            onSubmitEditing={() => void applyServer(draft)}
          />
          <View style={styles.editorRow}>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void applyServer(draft)}>
              <Text style={styles.primaryBtnText}>Load server</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghostBtn} onPress={() => void applyServer(DEFAULT_SERVER)}>
              <Text style={styles.ghostBtnText}>Use Luminova cloud</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghostBtn} onPress={() => setEditing(false)}>
              <Text style={styles.ghostBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <View style={styles.body}>
        {ready && (
          <WebView
            ref={webRef}
            source={{ uri: url }}
            style={styles.web}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo
            allowsBackForwardNavigationGestures
            mixedContentMode="always"
            allowFileAccess
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
            onLoadStart={() => {
              setLoading(true);
              setError('');
            }}
            onLoadProgress={({ nativeEvent }) => setProgress(nativeEvent.progress)}
            onLoadEnd={() => setLoading(false)}
            onNavigationStateChange={(nav) => setCanGoBack(nav.canGoBack)}
            onError={({ nativeEvent }) => {
              setLoading(false);
              setError(
                nativeEvent.description ||
                  'Could not reach the Luminova server. Check your connection or change the server address.',
              );
            }}
            onHttpError={({ nativeEvent }) => {
              if (nativeEvent.statusCode >= 500) {
                setError(`The server answered ${nativeEvent.statusCode}. It may be waking up — try again in a moment.`);
              }
            }}
          />
        )}

        {loading && !error && (
          <View pointerEvents="none" style={styles.overlay}>
            <ActivityIndicator size="large" color="#FF5CF0" />
            <Text style={styles.overlayText}>
              {progress > 0 && progress < 1 ? `Loading Luminova… ${Math.round(progress * 100)}%` : 'Opening your room…'}
            </Text>
          </View>
        )}

        {error ? (
          <View style={styles.overlay}>
            <Text style={styles.errorEmoji}>💔</Text>
            <Text style={styles.errorTitle}>Couldn&apos;t open Luminova</Text>
            <Text style={styles.errorText}>{error}</Text>
            <View style={styles.editorRow}>
              <TouchableOpacity style={styles.primaryBtn} onPress={reload}>
                <Text style={styles.primaryBtnText}>Try again</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.ghostBtn} onPress={() => setEditing(true)}>
                <Text style={styles.ghostBtnText}>Change server</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#150B26' },
  bar: {
    height: 36,
    paddingHorizontal: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1B1030',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  barBtn: { paddingHorizontal: 10, paddingVertical: 6, minWidth: 42, alignItems: 'center' },
  barBtnText: { color: 'rgba(255,255,255,0.72)', fontSize: 13, fontWeight: '600' },
  barTitle: { flex: 1, textAlign: 'center', color: '#FFF6FA', fontSize: 13, fontWeight: '700' },
  dim: { opacity: 0.25 },
  body: { flex: 1, backgroundColor: '#120B22' },
  web: { flex: 1, backgroundColor: '#120B22' },
  editor: {
    backgroundColor: '#1B1030',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.12)',
    gap: 8,
  },
  editorHint: { color: 'rgba(255,255,255,0.55)', fontSize: 11, lineHeight: 16 },
  input: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: '#FFF6FA',
    backgroundColor: 'rgba(0,0,0,0.25)',
    fontSize: 13,
  },
  editorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  primaryBtn: { backgroundColor: '#FF4D67', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  ghostBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  ghostBtnText: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18,11,34,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 10,
  },
  overlayText: { color: 'rgba(255,255,255,0.6)', fontSize: 13 },
  errorEmoji: { fontSize: 40 },
  errorTitle: { color: '#FFF6FA', fontSize: 18, fontWeight: '700' },
  errorText: { color: 'rgba(255,255,255,0.6)', fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 6 },
});

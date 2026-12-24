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
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={styles.bar}>
        <TouchableOpacity
          style={[styles.barBtn, !canGoBack && styles.dim]}
          onPress={() => {
            if (canGoBack) webRef.current?.goBack();
          }}
          disabled={!canGoBack}
          accessibilityLabel="Back"
          activeOpacity={0.65}
        >
          <Text style={styles.barBtnText}>‹</Text>
        </TouchableOpacity>
        <View style={styles.brand}>
          <View style={styles.brandBadge}>
            <Text style={styles.brandHeart}>♥</Text>
          </View>
          <Text style={styles.barTitle} numberOfLines={1}>
            Luminova Love
          </Text>
        </View>
        <TouchableOpacity
          style={styles.barBtn}
          onPress={() => setEditing((value) => !value)}
          accessibilityLabel="Change server"
          activeOpacity={0.65}
        >
          <Text style={styles.barBtnText}>☰ Server</Text>
        </TouchableOpacity>
        <View pointerEvents="none" style={styles.barAccent}>
          <View style={[styles.barAccentSeg, { backgroundColor: '#1d7aff' }]} />
          <View style={[styles.barAccentSeg, { backgroundColor: '#ff2d55' }]} />
          <View style={[styles.barAccentSeg, { backgroundColor: '#60a5fa' }]} />
        </View>
      </View>

      {editing && (
        <View style={styles.editor}>
          <Text style={styles.editorTitle}>Server address</Text>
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
            selectionColor="#60a5fa"
            returnKeyType="go"
            onSubmitEditing={() => void applyServer(draft)}
          />
          <View style={styles.editorRow}>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void applyServer(draft)} activeOpacity={0.8}>
              <Text style={styles.primaryBtnText}>Load server</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghostBtn} onPress={() => void applyServer(DEFAULT_SERVER)} activeOpacity={0.75}>
              <Text style={styles.ghostBtnText}>Use Luminova cloud</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghostBtn} onPress={() => setEditing(false)} activeOpacity={0.75}>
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
            containerStyle={styles.web}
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
            overScrollMode="never"
            setBuiltInZoomControls={false}
            textZoom={100}
            androidLayerType="hardware"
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
            <View style={styles.loadingCard}>
              <View style={styles.loadingLogo}>
                <Text style={styles.loadingHeart}>♥</Text>
              </View>
              <ActivityIndicator size="large" color="#60a5fa" />
              <Text style={styles.overlayText}>
                {progress > 0 && progress < 1 ? `Loading Luminova… ${Math.round(progress * 100)}%` : 'Opening your room…'}
              </Text>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.max(6, Math.min(100, Math.round(progress * 100)))}%` as `${number}%` },
                  ]}
                />
              </View>
            </View>
          </View>
        )}

        {error ? (
          <View style={styles.overlay}>
            <View style={styles.errorCard}>
              <Text style={styles.errorEmoji}>💔</Text>
              <Text style={styles.errorTitle}>Couldn&apos;t open Luminova</Text>
              <Text style={styles.errorText}>{error}</Text>
              <View style={styles.editorRow}>
                <TouchableOpacity style={styles.primaryBtn} onPress={reload} activeOpacity={0.8}>
                  <Text style={styles.primaryBtnText}>Try again</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.ghostBtn} onPress={() => setEditing(true)} activeOpacity={0.75}>
                  <Text style={styles.ghostBtnText}>Change server</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#061a3d' },
  bar: {
    height: 48,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#0a2350',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  barAccent: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    flexDirection: 'row',
  },
  barAccentSeg: { flex: 1, opacity: 0.75 },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  brandBadge: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1d7aff',
    shadowColor: '#1d7aff',
    shadowOpacity: 0.55,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  brandHeart: { color: '#fff', fontSize: 14, fontWeight: '900', marginTop: -1 },
  barBtn: {
    minWidth: 42,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  barBtnText: { color: 'rgba(245,249,255,0.86)', fontSize: 12.5, fontWeight: '700', letterSpacing: 0.2 },
  barTitle: { color: '#f5f9ff', fontSize: 14.5, fontWeight: '800', letterSpacing: 0.2 },
  dim: { opacity: 0.3 },
  body: { flex: 1, backgroundColor: '#061a3d' },
  web: { flex: 1, backgroundColor: '#061a3d' },
  editor: {
    margin: 10,
    marginBottom: 6,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: '#0c2654',
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  editorTitle: { color: '#f5f9ff', fontSize: 14, fontWeight: '800', letterSpacing: 0.2 },
  editorHint: { color: 'rgba(245,249,255,0.55)', fontSize: 11.5, lineHeight: 17 },
  input: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    color: '#f5f9ff',
    backgroundColor: 'rgba(4,17,41,0.65)',
    fontSize: 14,
  },
  editorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  primaryBtn: {
    minHeight: 42,
    backgroundColor: '#1d7aff',
    borderRadius: 999,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1d7aff',
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  primaryBtnText: { color: '#fff', fontSize: 13.5, fontWeight: '800', letterSpacing: 0.2 },
  ghostBtn: {
    minHeight: 42,
    borderRadius: 999,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  ghostBtnText: { color: 'rgba(245,249,255,0.85)', fontSize: 13, fontWeight: '700' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(10,6,20,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 26,
  },
  loadingCard: {
    width: '100%',
    maxWidth: 300,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: '#0a2350',
    paddingVertical: 28,
    paddingHorizontal: 22,
    alignItems: 'center',
    gap: 12,
  },
  loadingLogo: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ff2d55',
    shadowColor: '#ff2d55',
    shadowOpacity: 0.65,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  loadingHeart: { color: '#fff', fontSize: 26, fontWeight: '900', marginTop: -2 },
  overlayText: { color: 'rgba(245,249,255,0.7)', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  progressTrack: {
    width: '100%',
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 999, backgroundColor: '#ff2d55' },
  errorCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(255,45,85,0.35)',
    backgroundColor: '#0a2350',
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 10,
  },
  errorEmoji: { fontSize: 40 },
  errorTitle: { color: '#f5f9ff', fontSize: 18, fontWeight: '800' },
  errorText: { color: 'rgba(245,249,255,0.6)', fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 4 },
});

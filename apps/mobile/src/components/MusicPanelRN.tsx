import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Audio, type AVPlaybackStatus } from 'expo-av';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { parseMusicUrl } from '@luminova/engines';
import type { InteractionAction, MusicState } from '@luminova/types';

interface ProviderMessage {
  type: 'ready' | 'state' | 'progress' | 'error';
  playing?: boolean;
  time?: number;
  message?: string;
}

function playerDocument(state: MusicState): string {
  if (state.kind === 'youtube') {
    const parsed = parseMusicUrl(state.url);
    if (!parsed?.youtubeVideoId) throw new Error('YouTube link must contain one playable video.');
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#120b22"><div id="player"></div><script src="https://www.youtube.com/iframe_api"></script><script>
let player;
const send = (payload) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(payload));
function onYouTubeIframeAPIReady() {
 player = new YT.Player('player', {width:'100%',height:'100%',videoId:${JSON.stringify(parsed.youtubeVideoId)},playerVars:{playsinline:1,controls:1,rel:0,origin:'https://luminova-love.app'},events:{
  onReady:()=>send({type:'ready'}),
  onStateChange:e=>send({type:'state',playing:e.data===YT.PlayerState.PLAYING,time:player.getCurrentTime()}),
  onError:e=>send({type:'error',message:'YouTube could not play this track ('+e.data+').'})
 }});
}
window.luminovaControl=(func,args)=>{if(player&&typeof player[func]==='function')player[func](...(args||[]));};
setInterval(()=>{if(player&&player.getPlayerState&&player.getPlayerState()===YT.PlayerState.PLAYING)send({type:'progress',playing:true,time:player.getCurrentTime()});},1500);
</script></body></html>`;
  }

  if (state.kind === 'soundcloud') {
    const src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(state.url)}&auto_play=false&visual=true`;
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#120b22"><iframe id="sc" width="100%" height="100%" frameborder="0" allow="autoplay" src="${src}"></iframe><script src="https://w.soundcloud.com/player/api.js"></script><script>
const send=p=>window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(p));
const widget=SC.Widget(document.getElementById('sc'));
widget.bind(SC.Widget.Events.READY,()=>send({type:'ready'}));
widget.bind(SC.Widget.Events.PLAY,()=>send({type:'state',playing:true}));
widget.bind(SC.Widget.Events.PAUSE,()=>send({type:'state',playing:false}));
widget.bind(SC.Widget.Events.FINISH,()=>send({type:'state',playing:false,time:0}));
widget.bind(SC.Widget.Events.PLAY_PROGRESS,e=>send({type:'progress',playing:true,time:e.currentPosition/1000}));
window.luminovaControl=(func,args)=>{const s=(args||[])[0];if(func==='play')widget.play();else if(func==='pause')widget.pause();else if(func==='seekTo')widget.seekTo(s*1000);};
</script></body></html>`;
  }
  return '';
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`;
}

export function MusicPanelRN({
  state,
  userId,
  onLoad,
  onSync,
  onAction,
}: {
  state: MusicState | null;
  userId: string;
  onLoad: (url: string) => Promise<void>;
  onSync: (playing: boolean, time: number) => void;
  onAction: (action: InteractionAction) => void;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [localTime, setLocalTime] = useState(0);
  const soundRef = useRef<Audio.Sound | null>(null);
  const stateRef = useRef(state);
  const onSyncRef = useRef(onSync);
  const webViewRef = useRef<WebView>(null);
  const lastProviderCommandRef = useRef(0);
  const lastProgressSyncRef = useRef(0);

  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => { onSyncRef.current = onSync; }, [onSync]);

  useEffect(() => {
    let disposed = false;
    let sound: Audio.Sound | null = null;
    if (state?.kind !== 'audio') {
      soundRef.current = null;
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    void (async () => {
      try {
        await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
        const result = await Audio.Sound.createAsync(
          { uri: state.url },
          { shouldPlay: false, progressUpdateIntervalMillis: 1000 },
          (status: AVPlaybackStatus) => {
            if (!status.isLoaded) {
              if (status.error) setError(`Audio playback failed: ${status.error}`);
              return;
            }
            const seconds = status.positionMillis / 1000;
            setLocalTime(seconds);
            setPlaying(status.isPlaying);
            if (status.didJustFinish) {
              setLocalTime(0);
              setPlaying(false);
              if (stateRef.current?.updatedBy === userId) onSyncRef.current(false, 0);
              return;
            }
            if (
              stateRef.current?.updatedBy === userId
              && Date.now() - lastProgressSyncRef.current >= 1000
            ) {
              lastProgressSyncRef.current = Date.now();
              onSyncRef.current(status.isPlaying, seconds);
            }
          },
        );
        sound = result.sound;
        if (disposed) {
          await sound.unloadAsync();
          return;
        }
        soundRef.current = sound;
        await sound.setPositionAsync(Math.max(0, state.time * 1000));
        if (stateRef.current?.playing) await sound.playAsync();
      } catch (cause) {
        if (!disposed) setError(cause instanceof Error ? cause.message : 'Could not load this audio file.');
      } finally {
        if (!disposed) setLoading(false);
      }
    })();

    return () => {
      disposed = true;
      soundRef.current = null;
      if (sound) void sound.unloadAsync();
    };
  }, [state?.kind, state?.url, userId]);

  useEffect(() => {
    if (!state || state.kind !== 'audio' || !soundRef.current) return;
    if (state.updatedBy === userId) return;
    const sound = soundRef.current;
    void (async () => {
      try {
        const status = await sound.getStatusAsync();
        if (!status.isLoaded) return;
        if (Math.abs(status.positionMillis / 1000 - state.time) > 2) {
          await sound.setPositionAsync(Math.max(0, state.time * 1000));
        }
        if (state.playing && !status.isPlaying) await sound.playAsync();
        else if (!state.playing && status.isPlaying) await sound.pauseAsync();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not synchronize audio playback.');
      }
    })();
  }, [state, userId]);

  const command = useCallback((func: string, args: unknown[] = []) => {
    lastProviderCommandRef.current = Date.now();
    webViewRef.current?.injectJavaScript(
      `window.luminovaControl&&window.luminovaControl(${JSON.stringify(func)},${JSON.stringify(args)});true;`,
    );
  }, []);

  useEffect(() => {
    if (!state || state.kind === 'audio') return;
    if (state.updatedBy === userId) return;
    const seekArgs = state.kind === 'soundcloud' ? [state.time] : [state.time, true];
    command('seekTo', seekArgs);
    if (state.kind === 'soundcloud') command(state.playing ? 'play' : 'pause');
    else command(state.playing ? 'playVideo' : 'pauseVideo');
  }, [command, state, userId]);

  const onProviderMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const message = JSON.parse(event.nativeEvent.data) as ProviderMessage;
      if (message.type === 'error') {
        setError(message.message ?? 'The provider could not play this track.');
        return;
      }
      if (typeof message.time === 'number' && Number.isFinite(message.time)) {
        setLocalTime(message.time);
        if (
          Date.now() - lastProgressSyncRef.current >= 1000
          && (
            (message.type === 'state' && Date.now() - lastProviderCommandRef.current > 1500)
            || (message.type === 'progress' && stateRef.current?.updatedBy === userId)
          )
        ) {
          lastProgressSyncRef.current = Date.now();
          onSync(Boolean(message.playing), message.time);
        }
      }
      if (message.type === 'state' && typeof message.playing === 'boolean') {
        setPlaying(message.playing);
      }
      if (message.type === 'ready') {
        const current = stateRef.current;
        if (current && current.kind !== 'audio') {
          command('seekTo', current.kind === 'soundcloud' ? [current.time] : [current.time, true]);
          command(current.kind === 'soundcloud'
            ? (current.playing ? 'play' : 'pause')
            : (current.playing ? 'playVideo' : 'pauseVideo'));
        }
      }
    } catch {
      setError('The music provider returned an invalid player response.');
    }
  }, [command, onSync, userId]);

  const load = useCallback(async () => {
    const parsed = parseMusicUrl(url.trim());
    if (!parsed) {
      setError('Use a YouTube Music/video, public SoundCloud track, or secure direct audio file.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await onLoad(parsed.url);
      setUrl('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load this track.');
    } finally {
      setLoading(false);
    }
  }, [onLoad, url]);

  const toggle = useCallback(async () => {
    if (!state) return;
    const next = !playing;
    setError('');
    if (state.kind === 'audio' && soundRef.current) {
      try {
        if (next) await soundRef.current.playAsync();
        else await soundRef.current.pauseAsync();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not change audio playback.');
        return;
      }
    } else {
      command(state.kind === 'soundcloud' ? (next ? 'play' : 'pause') : (next ? 'playVideo' : 'pauseVideo'));
    }
    setPlaying(next);
    onSync(next, localTime);
    onAction('MUSIC_PLAY');
  }, [command, localTime, onAction, onSync, playing, state]);

  const seek = useCallback(async (delta: number) => {
    if (!state) return;
    const next = Math.max(0, localTime + delta);
    setLocalTime(next);
    if (state.kind === 'audio' && soundRef.current) {
      try {
        await soundRef.current.setPositionAsync(next * 1000);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not seek this audio track.');
      }
    } else {
      command('seekTo', state.kind === 'soundcloud' ? [next] : [next, true]);
    }
    onSync(playing, next);
  }, [command, localTime, onSync, playing, state]);

  const track = state ? parseMusicUrl(state.url) : null;
  const openThemeSearch = useCallback(() => {
    void Linking.openURL(`https://music.youtube.com/search?q=${encodeURIComponent('"Melt Like Butter and Let You Go" John Michael Howell')}`);
  }, []);

  return (
    <View style={styles.panel}>
      <View style={styles.player}>
        {state?.kind === 'audio' ? (
          <View style={styles.audioVisual}>
            {loading ? <ActivityIndicator color="#FF8FAB" /> : <Text style={styles.musicIcon}>🎵</Text>}
            <Text style={styles.playerLabel}>Shared audio</Text>
          </View>
        ) : state ? (
          <WebView
            key={state.url}
            ref={webViewRef}
            style={styles.webView}
            source={{ html: playerDocument(state), baseUrl: 'https://luminova-love.app' }}
            javaScriptEnabled
            domStorageEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            onMessage={onProviderMessage}
            onError={() => setError('The music provider player failed to load.')}
          />
        ) : (
          <View style={styles.audioVisual}>
            <Text style={styles.musicIcon}>🎵</Text>
            <Text style={styles.playerLabel}>A song for the two of you</Text>
            <Text style={styles.hint}>Add a provider track or a direct audio file.</Text>
          </View>
        )}
      </View>

      <View style={styles.controls}>
        <TouchableOpacity style={styles.control} onPress={() => void toggle()} disabled={!state || loading} accessibilityRole="button">
          <Text style={styles.controlText}>{playing ? 'Pause' : 'Play together'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.seek} onPress={() => void seek(-10)} disabled={!state} accessibilityLabel="Back ten seconds">
          <Text style={styles.controlText}>−10</Text>
        </TouchableOpacity>
        <Text style={styles.time}>{formatTime(localTime)}</Text>
        <TouchableOpacity style={styles.seek} onPress={() => void seek(10)} disabled={!state} accessibilityLabel="Forward ten seconds">
          <Text style={styles.controlText}>+10</Text>
        </TouchableOpacity>
      </View>
      <TextInput
        style={styles.input}
        value={url}
        onChangeText={setUrl}
        placeholder="YouTube Music, SoundCloud, or audio URL"
        placeholderTextColor="rgba(255,255,255,0.4)"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        onSubmitEditing={() => void load()}
        accessibilityLabel="Music URL"
      />
      <TouchableOpacity style={styles.loadButton} onPress={() => void load()} disabled={loading} accessibilityRole="button">
        <Text style={styles.loadText}>{loading ? 'Loading track…' : 'Load track for both of us'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={openThemeSearch} accessibilityRole="link">
        <Text style={styles.link}>Find “Melt Like Butter and Let You Go” by John Michael Howell</Text>
      </TouchableOpacity>
      {state?.kind === 'youtube' && track ? (
        <TouchableOpacity onPress={() => void Linking.openURL(state.url)} accessibilityRole="link">
          <Text style={styles.link}>Open this track in YouTube Music</Text>
        </TouchableOpacity>
      ) : null}
      <Text style={styles.notice}>
        Official provider embeds only. Account libraries, ads, and playback restrictions stay with each provider.
      </Text>
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, padding: 16, gap: 12 },
  player: { minHeight: 230, flex: 1, overflow: 'hidden', borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', backgroundColor: 'rgba(255,255,255,0.055)' },
  webView: { flex: 1, backgroundColor: '#120B22' },
  audioVisual: { flex: 1, minHeight: 230, alignItems: 'center', justifyContent: 'center', gap: 12 },
  musicIcon: { fontSize: 54 },
  playerLabel: { color: '#FFF6FA', fontSize: 18, fontWeight: '700' },
  hint: { color: 'rgba(255,246,250,0.55)', fontSize: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  control: { backgroundColor: 'rgba(255,92,240,0.23)', paddingHorizontal: 18, paddingVertical: 11, borderRadius: 15 },
  seek: { backgroundColor: 'rgba(255,255,255,0.09)', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 13 },
  controlText: { color: '#FFF6FA', fontWeight: '700', fontSize: 12 },
  time: { color: '#FFF6FA', fontVariant: ['tabular-nums'], fontSize: 12 },
  input: { borderRadius: 15, padding: 13, backgroundColor: 'rgba(255,255,255,0.08)', color: '#FFF6FA', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  loadButton: { backgroundColor: '#FF4D67', borderRadius: 15, padding: 14, alignItems: 'center' },
  loadText: { color: '#fff', fontWeight: '700' },
  link: { color: '#FFC4D6', fontSize: 12, textAlign: 'center', textDecorationLine: 'underline' },
  notice: { color: 'rgba(255,255,255,0.4)', textAlign: 'center', fontSize: 10, lineHeight: 15 },
  error: { color: '#FF8FAB', textAlign: 'center', fontSize: 12 },
});

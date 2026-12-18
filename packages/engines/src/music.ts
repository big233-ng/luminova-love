import type { MusicState } from '@luminova/types';

export type MusicProvider = MusicState['kind'];

export interface ParsedMusicUrl {
  kind: MusicProvider;
  url: string;
  youtubeVideoId?: string;
  youtubePlaylistId?: string;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const AUDIO_EXTENSIONS = /\.(mp3|m4a|aac|wav|ogg|flac)$/i;

function isSecureUrl(url: URL): boolean {
  return url.protocol === 'https:'
    || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
}

export function parseMusicUrl(input: string): ParsedMusicUrl | null {
  try {
    const url = new URL(input);
    if (!isSecureUrl(url) || url.username || url.password) return null;

    const host = url.hostname.toLowerCase();
    if (YOUTUBE_HOSTS.has(host)) {
      const segments = url.pathname.split('/').filter(Boolean);
      const playlistId = url.searchParams.get('list');
      const validPlaylist = playlistId && /^[\w-]{10,}$/.test(playlistId) ? playlistId : undefined;
      // YouTube Music playlist links (/playlist?list=…) have no video id.
      if (url.pathname === '/playlist') {
        return validPlaylist ? { kind: 'youtube', url: url.href, youtubePlaylistId: validPlaylist } : null;
      }
      const videoId = host === 'youtu.be'
        ? segments[0]
        : url.pathname === '/watch'
          ? url.searchParams.get('v')
          : ['embed', 'shorts', 'live', 'v'].includes(segments[0] ?? '')
            ? segments[1]
            : null;

      if (!videoId || !/^[\w-]{11}$/.test(videoId)) return null;
      return {
        kind: 'youtube',
        url: url.href,
        youtubeVideoId: videoId,
        ...(validPlaylist ? { youtubePlaylistId: validPlaylist } : {}),
      };
    }

    if (host === 'open.spotify.com') {
      const segments = url.pathname.split('/').filter(Boolean);
      const valid = ['track', 'album', 'playlist', 'episode', 'show'];
      if (segments.length >= 2 && valid.includes(segments[0]) && /^[a-zA-Z0-9]+$/.test(segments[1])) {
        return { kind: 'spotify', url: url.href };
      }
      return null;
    }

    if (['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com'].includes(host)) {
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments.length < 2 || ['search', 'discover', 'you'].includes(segments[0])) return null;
      return { kind: 'soundcloud', url: url.href };
    }

    if (AUDIO_EXTENSIONS.test(url.pathname)) {
      return { kind: 'audio', url: url.href };
    }
  } catch {
    return null;
  }

  return null;
}

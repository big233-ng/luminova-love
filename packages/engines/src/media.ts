/**
 * Converts pasted movie/anime links into officially supported embeds.
 *
 * Important: this module never bypasses DRM, paywalls, or embedding restrictions.
 * If a site does not expose a public embed player, we return `mode: 'external'`
 * and the couple opens the site together with a shared sync clock instead.
 */

export type MediaKind =
  | 'youtube'
  | 'vimeo'
  | 'dailymotion'
  | 'bilibili'
  | 'spotify'
  | 'soundcloud'
  | 'mp4'
  | 'file'
  | 'hls'
  | 'external';

export interface MediaSource {
  kind: MediaKind;
  embedUrl: string | null;
  originalUrl: string;
  siteName: string;
  title: string;
  mode: 'embed' | 'external';
  supportsSync: boolean;
  note?: string;
  container?: string;
  mime?: string;
}

/** Only these hosts may ever be placed inside our iframe. */
export const ALLOWED_EMBED_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'player.vimeo.com',
  'dailymotion.com',
  'www.dailymotion.com',
  'player.bilibili.com',
  'open.spotify.com',
  'w.soundcloud.com',
] as const;

export function isAllowedEmbedHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return ALLOWED_EMBED_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed.replace(/^www\./, '')}`),
    );
  } catch {
    return false;
  }
}

function youtubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'youtu.be') return url.pathname.slice(1).split('/')[0] || null;
  if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    const v = url.searchParams.get('v');
    if (v) return v;
    const parts = url.pathname.split('/');
    const idx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
    if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
  }
  return null;
}

function vimeoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '');
  if (!host.endsWith('vimeo.com')) return null;
  return url.pathname.match(/\/(\d+)/)?.[1] ?? null;
}

function dailyMotionId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '');
  if (!host.endsWith('dailymotion.com') && !host.endsWith('dai.ly')) return null;
  const match =
    url.pathname.match(/\/video\/([a-z0-9]+)/i) ??
    url.pathname.match(/\/([a-z0-9]+)/i);
  const id = match?.[1];
  return id && id.toLowerCase() !== 'embed' ? id : null;
}

function bilibiliId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '');
  if (!host.endsWith('bilibili.com') && !host.endsWith('b23.tv')) return null;
  const match = url.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/);
  return match?.[1] ?? url.searchParams.get('bvid');
}

function siteNameOf(hostname: string): string {
  return hostname
    .replace(/^www\./, '')
    .split('.')
    .slice(0, -1)
    .join('.')
    .replace(/^./, (c) => c.toUpperCase());
}

/** Providers with a documented public embed player. */
export function parseMediaUrl(raw: string): MediaSource | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null;

  const originalUrl = url.toString();
  const siteName = siteNameOf(url.hostname);

  const yt = youtubeId(url);
  if (yt) {
    const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt)}?enablejsapi=1&playsinline=1&rel=0`;
    return {
      kind: 'youtube',
      embedUrl,
      originalUrl,
      siteName: 'YouTube',
      title: `YouTube · ${yt}`,
      mode: 'embed',
      supportsSync: true,
    };
  }

  const vm = vimeoId(url);
  if (vm) {
    return {
      kind: 'vimeo',
      embedUrl: `https://player.vimeo.com/video/${vm}?title=0&byline=0`,
      originalUrl,
      siteName: 'Vimeo',
      title: `Vimeo · ${vm}`,
      mode: 'embed',
      supportsSync: true,
    };
  }

  const dm = dailyMotionId(url);
  if (dm) {
    return {
      kind: 'dailymotion',
      embedUrl: `https://www.dailymotion.com/embed/video/${dm}`,
      originalUrl,
      siteName: 'Dailymotion',
      title: `Dailymotion · ${dm}`,
      mode: 'embed',
      supportsSync: true,
    };
  }

  const bili = bilibiliId(url);
  if (bili) {
    return {
      kind: 'bilibili',
      embedUrl: `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bili)}&page=1&high_quality=1`,
      originalUrl,
      siteName: 'Bilibili',
      title: `Bilibili · ${bili}`,
      mode: 'embed',
      supportsSync: true,
      note: 'Bilibili’s official player. Some region/account restrictions may apply.',
    };
  }

  const spotifyMatch = url.hostname === 'open.spotify.com'
    ? url.pathname.match(/^\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/)
    : null;
  if (spotifyMatch) {
    return {
      kind: 'spotify',
      embedUrl: `https://open.spotify.com/embed/${spotifyMatch[1]}/${spotifyMatch[2]}?utm_source=luminova-love&theme=0`,
      originalUrl,
      siteName: 'Spotify',
      title: `Spotify · ${spotifyMatch[1]}`,
      mode: 'embed',
      supportsSync: false,
      container: spotifyMatch[1],
      note: 'Spotify embed plays inside the app. Playback controls live in the Spotify player; press play on both screens together.',
    };
  }

  const scHost = url.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (scHost === 'soundcloud.com') {
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length >= 2 && !['search', 'discover', 'you', 'upload'].includes(segments[0])) {
      return {
        kind: 'soundcloud',
        embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(originalUrl)}&auto_play=false&visual=true`,
        originalUrl,
        siteName: 'SoundCloud',
        title: `SoundCloud · ${segments.join(' / ')}`,
        mode: 'embed',
        supportsSync: false,
        note: 'SoundCloud widget plays inside the app.',
      };
    }
  }

  if (/\.m3u8(\?|$)/i.test(url.pathname)) {
    return {
      kind: 'hls',
      embedUrl: originalUrl,
      originalUrl,
      siteName: 'HLS stream',
      title: 'HLS stream',
      mode: 'embed',
      supportsSync: true,
      container: 'm3u8',
      mime: 'application/vnd.apple.mpegurl',
      note: 'Direct HLS stream. DRM-protected streams are not bypassed.',
    };
  }

  const extMatch = url.pathname.match(/\.([a-z0-9]+)$/i);
  const ext = extMatch?.[1]?.toLowerCase();
  const directMime: Record<string, string> = {
    mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', ogg: 'video/ogg',
    mov: 'video/quicktime', mkv: 'video/x-matroska', avi: 'video/x-msvideo', mpg: 'video/mpeg',
    mpeg: 'video/mpeg', ts: 'video/mp2t', wmv: 'video/x-ms-wmv', flv: 'video/x-flv', '3gp': 'video/3gpp',
  };
  if (ext && directMime[ext]) {
    const browserMayNotDecode = ['mkv', 'avi', 'wmv', 'flv'].includes(ext);
    return {
      kind: ext === 'mp4' ? 'mp4' : 'file',
      embedUrl: originalUrl,
      originalUrl,
      siteName: 'Direct video',
      title: `Direct video · ${ext.toUpperCase()}`,
      mode: 'embed',
      supportsSync: true,
      container: ext,
      mime: directMime[ext],
      note: browserMayNotDecode
        ? 'This container may not decode in every browser. MP4/WebM/HLS plays most reliably; the source opens as a fallback.'
        : undefined,
    };
  }

  if (ext === 'mpd') {
    return {
      kind: 'external',
      embedUrl: null,
      originalUrl,
      siteName: 'DASH stream',
      title: 'DASH stream',
      mode: 'external',
      supportsSync: false,
      note: 'DASH (.mpd) needs a DASH player and any DRM licence from the provider. Open the source together with the shared clock.',
    };
  }

  if (/\.m3u8(\?|$)/i.test(url.pathname)) {
    return {
      kind: 'hls',
      embedUrl: originalUrl,
      originalUrl,
      siteName: 'HLS stream',
      title: 'HLS stream',
      mode: 'embed',
      supportsSync: true,
      note: 'Direct HLS stream. DRM-protected streams are not bypassed.',
    };
  }

  return {
    kind: 'external',
    embedUrl: null,
    originalUrl,
    siteName,
    title: siteName,
    mode: 'external',
    supportsSync: false,
    note: `${siteName} does not expose a public embed player. Use “Open together” — both of you open it and the app keeps a shared clock, chat and reactions.`,
  };
}

export interface WatchInvite {
  roomCode: string;
  token: string;
  url: string;
  deepLink: string;
  message: string;
  at: number;
}

/** Builds the invite your partner taps to join the same watch session. */
export function createWatchInvite(
  roomCode: string,
  token: string,
  source: MediaSource,
  webOrigin = 'http://localhost:3000',
): WatchInvite {
  const link = `${webOrigin}/room/${roomCode}?token=${encodeURIComponent(token)}&watch=${encodeURIComponent(source.originalUrl)}`;
  return {
    roomCode,
    token,
    url: source.originalUrl,
    deepLink: link,
    message: `Let’s watch this together 💗 ${link}`,
    at: Date.now(),
  };
}

export function readWatchParam(value: string | null): string | null {
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

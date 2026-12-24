import type { ShelfKind, ShelfSource } from '@luminova/types';

/**
 * Turns whatever the couple exports from another app into shelf items:
 *  - Google Takeout `watch-history.json` / `.html` (YouTube + YouTube Music)
 *  - Spotify "StreamingHistory*.json" / playlist link dumps
 *  - MovieBox / Netflix / SoundCloud share links or copied browser histories
 *  - plain lines of links, "Title | URL", CSV, or Spotify URIs
 */

export interface ParsedShelfItem {
  url: string;
  title: string;
  source: ShelfSource;
  kind: ShelfKind;
  note?: string;
}

export interface ImportResult {
  items: ParsedShelfItem[];
  skipped: number;
  truncated: boolean;
}

const MAX_IMPORT = 80;

const SOURCE_LABEL: Record<ShelfSource, string> = {
  youtube: 'YouTube',
  'youtube-music': 'YouTube Music',
  spotify: 'Spotify',
  moviebox: 'MovieBox',
  netflix: 'Netflix',
  archive: 'Internet Archive',
  soundcloud: 'SoundCloud',
  link: 'Link',
};

export function shelfSourceLabel(source: ShelfSource): string {
  return SOURCE_LABEL[source] ?? 'Link';
}

export function shelfSourceEmoji(source: ShelfSource): string {
  switch (source) {
    case 'youtube': return '▶️';
    case 'youtube-music': return '🎧';
    case 'spotify': return '🟢';
    case 'moviebox': return '🎞️';
    case 'netflix': return '🍿';
    case 'archive': return '🏛️';
    case 'soundcloud': return '☁️';
    default: return '🔗';
  }
}

function isMovieBoxHost(host: string): boolean {
  return (
    host.includes('moviebox') ||
    host === 'h5.aoneroom.com' ||
    host.endsWith('.aoneroom.com') ||
    host === 'movieboxpro.app'
  );
}

/** Classify and normalise one URL/URI into a shelf entry. */
export function classifyUrl(raw: string): ParsedShelfItem | null {
  let input = raw.trim().replace(/^[<("']+|[>)"',]+$/g, '');
  if (!input) return null;

  // Spotify URIs: spotify:track:ID / spotify:playlist:ID
  const spotifyUri = input.match(/^spotify:(track|album|playlist|episode|show):([A-Za-z0-9]+)$/i);
  if (spotifyUri) {
    const url = `https://open.spotify.com/${spotifyUri[1].toLowerCase()}/${spotifyUri[2]}`;
    return { url, title: `Spotify ${spotifyUri[1].toLowerCase()} ${spotifyUri[2].slice(0, 8)}`, source: 'spotify', kind: 'music' };
  }

  if (!/^https?:\/\//i.test(input)) {
    // Bare domains copied from a browser address bar.
    if (/^(www\.|m\.|music\.)?(youtube\.com|youtu\.be|open\.spotify\.com|soundcloud\.com|netflix\.com)\//i.test(input)) {
      input = `https://${input}`;
    } else {
      return null;
    }
  }

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();

  // ---- YouTube / YouTube Music ------------------------------------------
  if (host === 'youtu.be' || host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    const isMusic = host === 'music.youtube.com';
    const segments = url.pathname.split('/').filter(Boolean);
    let videoId = url.searchParams.get('v') ?? '';
    if (host === 'youtu.be') videoId = segments[0] ?? '';
    if (!videoId && ['shorts', 'embed', 'live', 'v'].includes(segments[0] ?? '')) videoId = segments[1] ?? '';
    const playlistId = url.searchParams.get('list') ?? '';
    const normalizedHost = isMusic ? 'music.youtube.com' : 'www.youtube.com';
    if (videoId && /^[\w-]{11}$/.test(videoId)) {
      const next = new URL(`https://${normalizedHost}/watch`);
      next.searchParams.set('v', videoId);
      if (/^[\w-]{10,}$/.test(playlistId)) next.searchParams.set('list', playlistId);
      return {
        url: next.toString(),
        title: isMusic ? `YouTube Music · ${videoId}` : `YouTube video · ${videoId}`,
        source: isMusic ? 'youtube-music' : 'youtube',
        kind: isMusic ? 'music' : 'video',
      };
    }
    if (url.pathname === '/playlist' && /^[\w-]{10,}$/.test(playlistId)) {
      const next = new URL(`https://${normalizedHost}/playlist`);
      next.searchParams.set('list', playlistId);
      return {
        url: next.toString(),
        title: `${isMusic ? 'YouTube Music' : 'YouTube'} playlist · ${playlistId.slice(0, 10)}`,
        source: isMusic ? 'youtube-music' : 'youtube',
        kind: isMusic ? 'music' : 'video',
      };
    }
    if (url.pathname.startsWith('/channel/') || url.pathname.startsWith('/@')) {
      return { url: url.toString(), title: `YouTube channel · ${url.pathname.slice(1)}`, source: 'youtube', kind: 'link' };
    }
    return null;
  }

  // ---- Spotify -----------------------------------------------------------
  if (host === 'open.spotify.com') {
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length >= 2 && ['track', 'album', 'playlist', 'episode', 'show', 'artist'].includes(segments[0] ?? '')) {
      const clean = new URL(`https://open.spotify.com/${segments[0]}/${segments[1]}`);
      return { url: clean.toString(), title: `Spotify ${segments[0]} · ${segments[1].slice(0, 8)}`, source: 'spotify', kind: 'music' };
    }
    return { url: url.toString(), title: 'Spotify', source: 'spotify', kind: 'music' };
  }
  if (host === 'spotify.com' || host.endsWith('.spotify.com')) {
    return { url: url.toString(), title: 'Spotify', source: 'spotify', kind: 'music' };
  }

  // ---- MovieBox ----------------------------------------------------------
  if (isMovieBoxHost(host)) {
    const clean = new URL(url.toString());
    clean.hash = '';
    return { url: clean.toString(), title: `MovieBox · ${clean.pathname.replace(/^\/+/, '').slice(0, 40) || 'link'}`, source: 'moviebox', kind: 'video' };
  }

  // ---- Netflix -----------------------------------------------------------
  if (host === 'netflix.com' || host.endsWith('.netflix.com')) {
    const titleId = url.pathname.match(/\/title\/(\d+)/)?.[1];
    return {
      url: url.toString(),
      title: titleId ? `Netflix title ${titleId}` : 'Netflix',
      source: 'netflix',
      kind: 'video',
    };
  }

  // ---- Internet Archive --------------------------------------------------
  if (host === 'archive.org' || host.endsWith('.archive.org')) {
    return { url: url.toString(), title: `Internet Archive · ${url.pathname.replace(/^\/details\//, '') || 'item'}`, source: 'archive', kind: 'link' };
  }

  // ---- SoundCloud --------------------------------------------------------
  if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com')) {
    const page = url.pathname.split('/').filter(Boolean).slice(-1)[0];
    return { url: url.toString(), title: `SoundCloud · ${page ?? 'track'}`, source: 'soundcloud', kind: 'music' };
  }

  // ---- Direct audio/video files -----------------------------------------
  if (/\.(mp3|m4a|aac|wav|ogg|flac|opus)$/i.test(url.pathname)) {
    return { url: url.toString(), title: url.pathname.split('/').pop() ?? 'Audio file', source: 'link', kind: 'music' };
  }
  if (/\.(mp4|webm|mkv|mov|m3u8)$/i.test(url.pathname)) {
    return { url: url.toString(), title: url.pathname.split('/').pop() ?? 'Video file', source: 'link', kind: 'video' };
  }

  // ---- Anything else: keep it as a link so it can still be opened together
  return {
    url: url.toString(),
    title: `${host.replace(/^www\./, '')}${url.pathname !== '/' ? url.pathname.slice(0, 40) : ''}`,
    source: 'link',
    kind: 'link',
  };
}

function cleanTakeoutTitle(title: string): { title: string; music: boolean } {
  const raw = title.trim();
  const music = /^listened to\s+/i.test(raw);
  const clean = raw.replace(/^(watched|listened to|viewed)\s+/i, '').trim();
  return { title: clean || raw, music };
}

interface UnknownRecord {
  [key: string]: unknown;
}

function asRecord(value: unknown): UnknownRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as UnknownRecord) : null;
}

function stringField(record: UnknownRecord, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function parseJsonImport(value: unknown, items: ParsedShelfItem[], state: { skipped: number }): void {
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (items.length >= MAX_IMPORT) return;
      const record = asRecord(entry);
      if (!record) continue;

      // Google Takeout watch-history.json entry.
      if ('titleUrl' in record || 'title' in record) {
        const rawTitle = stringField(record, ['title']);
        const url = stringField(record, ['titleUrl', 'url', 'link']);
        const header = stringField(record, ['header']);
        if (header.toLowerCase().includes('google ads')) {
          state.skipped += 1;
          continue;
        }
        if (url && /^https?:\/\//i.test(url)) {
          const parsed = classifyUrl(url);
          if (!parsed) {
            state.skipped += 1;
            continue;
          }
          const cleaned = cleanTakeoutTitle(rawTitle);
          if (cleaned.title) parsed.title = cleaned.title;
          if (cleaned.music) {
            parsed.source = 'youtube-music';
            parsed.kind = 'music';
            // Music takeout links still point at www.youtube.com; keep the
            // host playable by the music player via its video id.
          }
          const subtitles = Array.isArray(record.subtitles) ? record.subtitles : [];
          const channel = asRecord(subtitles[0])?.['name'];
          const listenedAt = stringField(record, ['time']);
          const noteBits = [typeof channel === 'string' ? channel : '', listenedAt.slice(0, 10)].filter(Boolean);
          if (noteBits.length && !parsed.note) parsed.note = noteBits.join(' · ').slice(0, 200);
          items.push(parsed);
          continue;
        }
      }

      // Spotify "StreamingHistory*.json" (endTime, artistName, trackName, msPlayed).
      const trackName = stringField(record, ['trackName', 'track', 'song', 'name']);
      const artistName = stringField(record, ['artistName', 'artist', 'artists']);
      if (trackName) {
        const query = [trackName, artistName].filter(Boolean).join(' ');
        const link = stringField(record, ['url', 'uri', 'spotifyUrl', 'link']);
        const parsed = link ? classifyUrl(link) : null;
        if (parsed) {
          if (!parsed.title || /^Spotify|·/.test(parsed.title)) parsed.title = query;
          parsed.source = 'spotify';
          parsed.kind = 'music';
          items.push(parsed);
        } else {
          // No direct link in the streaming history: save a searchable song
          // so it can still be found and queued in the shared player.
          items.push({
            url: `https://open.spotify.com/search/${encodeURIComponent(query)}`,
            title: query,
            source: 'spotify',
            kind: 'music',
            note: 'from Spotify streaming history',
          });
        }
        continue;
      }

      // Generic { title, url } / { name, link } shapes.
      const genericUrl = stringField(record, ['url', 'url:', 'link', 'href', 'spotifyUrl']);
      if (genericUrl) {
        const parsed = classifyUrl(genericUrl);
        if (parsed) {
          const title = stringField(record, ['title', 'name', 'label', 'caption']);
          if (title) parsed.title = title.slice(0, 180);
          items.push(parsed);
          continue;
        }
      }
      state.skipped += 1;
    }
    return;
  }

  const record = asRecord(value);
  if (!record) return;
  for (const key of ['items', 'history', 'entries', 'data', 'tracks', 'watchHistory', 'browsingHistory']) {
    if (Array.isArray(record[key]) || asRecord(record[key])) {
      parseJsonImport(record[key], items, state);
      if (items.length > 0) return;
    }
  }
}

function extractHtmlImport(html: string, items: ParsedShelfItem[], state: { skipped: number }): void {
  const anchor = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  const textOf = (fragment: string) =>
    fragment
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim();

  // Titles in Takeout's watch-history.html sit in sibling divs after each link;
  // grab the nearest text chunk around the link for a readable title.
  while ((match = anchor.exec(html)) !== null) {
    if (items.length >= MAX_IMPORT) return;
    const href = match[1];
    if (!/^https?:\/\//i.test(href)) continue;
    const parsed = classifyUrl(href);
    if (!parsed) continue;
    const after = html.slice(match.index + match[0].length, match.index + match[0].length + 400);
    const chunk = after.split(/<\/div>/i)[0] ?? '';
    const candidate = textOf(chunk).replace(/^Watched\s+/i, '').replace(/^Listened to\s+/i, '').trim();
    const linkText = textOf(match[2]);
    if (candidate) parsed.title = candidate.slice(0, 180);
    else if (linkText && !/^https?:/i.test(linkText)) parsed.title = linkText.slice(0, 180);
    items.push(parsed);
  }
  state.skipped += 0;
}

function parsePlainText(raw: string, items: ParsedShelfItem[], state: { skipped: number }): void {
  const lines = raw.split(/\r?\n/);
  const seen = new Set(items.map((item) => item.url));
  // M3U/M3U8 playlists carry "#EXTINF:duration,Artist - Title" right before
  // each URL; keep that title instead of turning the directive into junk.
  let pendingExtTitle = '';
  for (const rawLine of lines) {
    if (items.length >= MAX_IMPORT) return;
    const line = rawLine.trim();
    if (!line) continue;
    if (/^#EXTINF:/i.test(line)) {
      const comma = line.indexOf(',');
      pendingExtTitle = (comma >= 0 ? line.slice(comma + 1) : line.replace(/^#EXTINF:\s*-?\d+(\.\d+)?/i, '')).trim();
      continue;
    }
    if (line.startsWith('#')) continue;
    // Skip obvious header lines from CSV exports.
    if (/^(title|name|url|link|track|song)\s*[,|;]/i.test(line) && !/https?:\/\//i.test(line)) continue;

    let title = pendingExtTitle;
    let urlPart = '';
    // "Title | URL" / "Title, URL" / "Title - URL"
    const pair = line.match(/^(.+?)\s*[|,;\t]\s*(https?:\/\/\S+|spotify:[a-z]+:[a-z0-9]+)\s*$/i);
    if (pair) {
      title = pair[1].trim();
      urlPart = pair[2].trim();
    } else {
      const urlMatch = line.match(/(https?:\/\/[^\s"'<>|,]+|spotify:[a-z]+:[a-z0-9]+)/i);
      const bare = !urlMatch ? line.match(/^((?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|open\.spotify\.com|soundcloud\.com|netflix\.com)\/\S+)$/i) : null;
      if (urlMatch) urlPart = urlMatch[1];
      else if (bare) urlPart = bare[1];
      else {
        pendingExtTitle = '';
        // A bare song/title line: save a searchable music link if it looks like one.
        if (line.length >= 2 && line.length <= 160 && !/[{}<>]/.test(line)) {
          const synthetic: ParsedShelfItem = {
            url: `https://music.youtube.com/search?q=${encodeURIComponent(line)}`,
            title: line,
            source: 'youtube-music',
            kind: 'link',
            note: 'title only — search link',
          };
          if (!seen.has(synthetic.url)) {
            seen.add(synthetic.url);
            items.push(synthetic);
          }
        } else {
          state.skipped += 1;
        }
        continue;
      }
    }
    pendingExtTitle = '';

    const parsed = classifyUrl(urlPart);
    if (!parsed) {
      state.skipped += 1;
      continue;
    }
    if (title && !/^https?:/i.test(title) && !/^spotify:/i.test(title)) parsed.title = title.slice(0, 180);
    if (seen.has(parsed.url)) {
      state.skipped += 1;
      continue;
    }
    seen.add(parsed.url);
    items.push(parsed);
  }
}

export function parseMediaImport(raw: string): ImportResult {
  const trimmed = raw.trim();
  const items: ParsedShelfItem[] = [];
  const state = { skipped: 0 };
  if (!trimmed) return { items, skipped: 0, truncated: false };

  if (/^[[{]/.test(trimmed)) {
    try {
      parseJsonImport(JSON.parse(trimmed), items, state);
    } catch {
      // Not valid JSON after all — fall through to the line parser.
      parsePlainText(trimmed, items, state);
    }
  } else if (/<a\s[^>]*href/i.test(trimmed)) {
    extractHtmlImport(trimmed, items, state);
    if (items.length === 0) parsePlainText(trimmed, items, state);
  } else {
    parsePlainText(trimmed, items, state);
  }

  // De-duplicate by URL while preserving order.
  const seen = new Set<string>();
  const unique: ParsedShelfItem[] = [];
  for (const item of items) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    unique.push(item);
  }
  const truncated = unique.length > MAX_IMPORT;
  return { items: unique.slice(0, MAX_IMPORT), skipped: state.skipped, truncated };
}

export { MAX_IMPORT };

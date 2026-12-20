import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

type MusicTrack = {
  id: number;
  title: string;
  artist: { name: string };
  album: { title: string; cover_medium?: string };
  preview: string;
  duration: number;
  /** True when `preview` is the whole song, not a 30s sample. */
  full?: boolean;
  /** YouTube video id when the full song is served from YouTube. */
  youtubeId?: string;
  kind?: 'preview' | 'archive' | 'youtube';
};

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'LuminovaLove/1.0 (couples music catalog)' },
    signal: AbortSignal.timeout(9000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} responded ${response.status}`);
  return (await response.json()) as T;
}

async function searchDeezer(query: string, limit: number): Promise<MusicTrack[]> {
  const payload = await fetchJson<{ data?: Array<{
    id: number;
    title: string;
    artist?: { name: string };
    album?: { title: string; cover_medium?: string };
    preview?: string;
    duration?: number;
  }> }>(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=${limit}`);
  return (payload.data ?? [])
    .filter((track) => track.preview)
    .map((track) => ({
      id: track.id,
      title: track.title,
      artist: { name: track.artist?.name ?? 'Unknown artist' },
      album: { title: track.album?.title ?? '', cover_medium: track.album?.cover_medium },
      preview: track.preview as string,
      duration: track.duration ?? 30,
      kind: 'preview',
    }));
}

/** "312.4" seconds or "5:12" -> seconds. */
function parseArchiveLength(raw: string | undefined): number {
  if (!raw) return 0;
  if (raw.includes(':')) {
    return raw.split(':').reduce((total, part) => total * 60 + (Number(part) || 0), 0);
  }
  return Math.round(Number(raw) || 0);
}

function archiveTrackId(identifier: string): number {
  let hash = 0;
  for (let i = 0; i < identifier.length; i += 1) hash = (hash * 31 + identifier.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

/**
 * Full-length songs from the Internet Archive's audio collection (netlabels,
 * live music and Creative Commons releases). Unlike the Deezer/iTunes
 * catalogues these are complete tracks, streamed straight from archive.org.
 */
async function searchArchiveAudio(query: string, limit: number): Promise<MusicTrack[]> {
  const params = new URLSearchParams();
  params.set('q', `mediatype:(audio) AND (${query})`);
  params.append('fl[]', 'identifier');
  params.append('fl[]', 'title');
  params.append('fl[]', 'creator');
  params.set('rows', String(limit));
  params.set('page', '1');
  params.set('output', 'json');
  params.append('sort[]', 'downloads desc');
  const payload = await fetchJson<{ response?: { docs?: Array<{ identifier?: string; title?: string; creator?: string | string[] }> } }>(
    `https://archive.org/advancedsearch.php?${params.toString()}`,
  );
  const docs = (payload.response?.docs ?? []).filter((doc) => doc.identifier).slice(0, limit);
  const resolved = await Promise.allSettled(docs.map((doc) => resolveArchiveAudio(doc)));
  const tracks = resolved.flatMap((result) => (result.status === 'fulfilled' && result.value ? [result.value] : []));
  // Light relevance ranking: prefer items whose title/artist actually contain
  // the words the couple typed (the archive query matches descriptions too).
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token.length > 2);
  if (!tokens.length || !tracks.length) return tracks;
  const scored = tracks.map((track) => {
    const haystack = `${track.title} ${track.artist.name}`.toLowerCase();
    const score = tokens.reduce((total, token) => total + (haystack.includes(token) ? 1 : 0), 0);
    return { track, score };
  });
  if (!scored.some((item) => item.score > 0)) return tracks;
  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.track);
}

async function resolveArchiveAudio(doc: {
  identifier?: string;
  title?: string;
  creator?: string | string[];
}): Promise<MusicTrack | null> {
  const identifier = doc.identifier as string;
  const meta = await fetchJson<{
    metadata?: { title?: string; creator?: string | string[] };
    files?: Array<{ name?: string; format?: string; length?: string; title?: string }>;
  }>(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
  const mp3s = (meta.files ?? []).filter((file) => file.name && /\.mp3$/i.test(file.name));
  const file = mp3s.find((item) => /vbr mp3|128kbps mp3/i.test(item.format ?? '')) ?? mp3s[0];
  if (!file?.name) return null;
  const creator = meta.metadata?.creator ?? doc.creator;
  const artist = Array.isArray(creator) ? creator[0] : creator;
  return {
    id: archiveTrackId(identifier),
    title: file.title ?? meta.metadata?.title ?? doc.title ?? identifier,
    artist: { name: artist || 'Internet Archive' },
    album: { title: 'Internet Archive', cover_medium: `https://archive.org/services/img/${encodeURIComponent(identifier)}` },
    preview: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(file.name)}`,
    duration: parseArchiveLength(file.length),
    full: true,
    kind: 'archive',
  };
}

async function searchITunes(query: string, limit: number): Promise<MusicTrack[]> {  const payload = await fetchJson<{ results?: Array<{
    trackId?: number;
    trackName?: string;
    artistName?: string;
    collectionName?: string;
    artworkUrl100?: string;
    previewUrl?: string;
    trackTimeMillis?: number;
  }> }>(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&limit=${limit}&country=US`);
  return (payload.results ?? [])
    .filter((track) => track.previewUrl && track.trackName)
    .map((track, index) => ({
      id: track.trackId ?? index + 1,
      title: track.trackName as string,
      artist: { name: track.artistName ?? 'Unknown artist' },
      album: {
        title: track.collectionName ?? '',
        cover_medium: track.artworkUrl100?.replace('100x100bb.jpg', '600x600bb.jpg'),
      },
      preview: track.previewUrl as string,
      duration: track.trackTimeMillis ? Math.round(track.trackTimeMillis / 1000) : 30,
      kind: 'preview',
    }));
}

type YouTubeHit = { videoId: string; title: string; channel: string; duration: number; thumb?: string };

function parseClock(raw?: string): number {
  if (!raw) return 0;
  return raw.split(':').reduce((total, part) => total * 60 + (Number(part) || 0), 0);
}

/**
 * Search YouTube for the full song. Uses the official Data API when a key is
 * configured and otherwise reads the public results page (no key needed).
 */
async function searchYouTubeVideos(query: string, limit: number): Promise<YouTubeHit[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (key) {
    try {
      const params = new URLSearchParams({
        key,
        part: 'snippet',
        type: 'video',
        maxResults: String(limit),
        q: query,
        videoEmbeddable: 'true',
      });
      const payload = await fetchJson<{ items?: Array<{ id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string; thumbnails?: { high?: { url?: string } } } }> }>(
        `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
      );
      const hits = (payload.items ?? [])
        .filter((item) => item.id?.videoId && item.snippet?.title)
        .map<YouTubeHit>((item) => ({
          videoId: item.id?.videoId as string,
          title: item.snippet?.title as string,
          channel: item.snippet?.channelTitle ?? '',
          duration: 0,
          thumb: item.snippet?.thumbnails?.high?.url,
        }));
      if (hits.length) return hits;
    } catch {
      // Fall through to the public results page.
    }
  }
  return scrapeYouTubeSearch(query, limit);
}

async function scrapeYouTubeSearch(query: string, limit: number): Promise<YouTubeHit[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=US&sp=EgIQAQ%3D%3D`;
  const response = await fetch(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      'accept-language': 'en-US,en;q=0.9',
      // Skips the EU consent interstitial.
      cookie: 'SOCS=CAI; CONSENT=YES+',
    },
    signal: AbortSignal.timeout(15000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`YouTube responded ${response.status}`);
  const html = await response.text();
  const match = html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/);
  if (!match) return [];
  const data = JSON.parse(match[1]) as unknown;
  const hits: YouTubeHit[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || hits.length >= limit) return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const record = node as Record<string, unknown>;
    const renderer = record.videoRenderer as {
      videoId?: string;
      title?: { runs?: Array<{ text?: string }> };
      ownerText?: { runs?: Array<{ text?: string }> };
      longBylineText?: { runs?: Array<{ text?: string }> };
      lengthText?: { simpleText?: string };
      thumbnail?: { thumbnails?: Array<{ url?: string }> };
    } | undefined;
    if (renderer?.videoId) {
      hits.push({
        videoId: renderer.videoId,
        title: renderer.title?.runs?.[0]?.text ?? '',
        channel: renderer.ownerText?.runs?.[0]?.text ?? renderer.longBylineText?.runs?.[0]?.text ?? '',
        duration: parseClock(renderer.lengthText?.simpleText),
        thumb: renderer.thumbnail?.thumbnails?.slice(-1)?.[0]?.url,
      });
      return;
    }
    Object.values(record).forEach(walk);
  };
  walk(data);
  return hits.filter((hit) => hit.title);
}

function youtubeTrack(hit: YouTubeHit): MusicTrack {
  return {
    id: archiveTrackId(hit.videoId),
    title: hit.title,
    artist: { name: hit.channel || 'YouTube' },
    album: { title: 'YouTube', cover_medium: hit.thumb },
    preview: `https://music.youtube.com/watch?v=${hit.videoId}`,
    duration: hit.duration,
    full: true,
    youtubeId: hit.videoId,
    kind: 'youtube',
  };
}

/** Keeps the best-matching search hit: title words, duration and "official" uploads. */
function scoreYouTubeHit(hit: YouTubeHit, title: string, artist: string, duration: number): number {
  const haystack = `${hit.title} ${hit.channel}`.toLowerCase();
  const tokens = `${title} ${artist}`.toLowerCase().split(/\s+/).filter((token) => token.length > 1);
  let score = tokens.reduce((total, token) => total + (haystack.includes(token) ? 2 : 0), 0);
  if (duration > 0 && hit.duration > 0) {
    const diff = Math.abs(hit.duration - duration);
    score += diff < 10 ? 4 : diff < 30 ? 2 : diff > duration * 0.6 ? -4 : 0;
  }
  if (/official|audio|lyrics?|topic/i.test(hit.title)) score += 1;
  if (/short|clip/i.test(hit.title) && duration > 0 && hit.duration < duration * 0.5) score -= 2;
  return score;
}

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 120);
  const limit = Math.min(24, Math.max(1, Number.parseInt(request.nextUrl.searchParams.get('limit') ?? '12', 10) || 12));
  const source = request.nextUrl.searchParams.get('source') === 'archive'
    ? 'archive'
    : request.nextUrl.searchParams.get('source') === 'youtube'
      ? 'youtube'
      : 'preview';
  if (!query) {
    return NextResponse.json({ ok: false, error: 'A search term is required.' }, { status: 400 });
  }

  // Resolve one track to its full YouTube version (used when a catalogue entry
  // only has a 30-second preview).
  if (request.nextUrl.searchParams.get('resolve') === '1') {
    const title = request.nextUrl.searchParams.get('title') ?? query;
    const artist = request.nextUrl.searchParams.get('artist') ?? '';
    const duration = Number.parseInt(request.nextUrl.searchParams.get('duration') ?? '0', 10) || 0;
    try {
      const hits = await searchYouTubeVideos(`${title} ${artist}`.trim(), 6);
      const best = hits
        .map((hit) => ({ hit, score: scoreYouTubeHit(hit, title, artist, duration) }))
        .sort((a, b) => b.score - a.score)[0];
      if (!best) return NextResponse.json({ ok: false, error: 'No YouTube match found.' }, { status: 404 });
      return NextResponse.json({
        ok: true,
        youtubeId: best.hit.videoId,
        title: best.hit.title,
        artist: best.hit.channel,
        duration: best.hit.duration,
        url: `https://music.youtube.com/watch?v=${best.hit.videoId}`,
      });
    } catch {
      return NextResponse.json({ ok: false, error: 'YouTube search is unavailable right now.' }, { status: 502 });
    }
  }

  if (source === 'youtube') {
    try {
      const hits = await searchYouTubeVideos(query, limit);
      if (hits.length) return NextResponse.json({ ok: true, source: 'youtube', tracks: hits.map(youtubeTrack) });
      return NextResponse.json(
        { ok: false, source: 'youtube', tracks: [], error: 'No YouTube matches found. Try the artist name or paste a link.' },
        { status: 404 },
      );
    } catch {
      return NextResponse.json(
        { ok: false, source: 'youtube', tracks: [], error: 'YouTube search is unavailable right now.' },
        { status: 502 },
      );
    }
  }

  if (source === 'archive') {
    try {
      const tracks = await searchArchiveAudio(query, limit);
      if (tracks.length) return NextResponse.json({ ok: true, source: 'archive', tracks });
    } catch {
      // Fall through to YouTube so "Full songs" still plays something complete.
    }
    try {
      const hits = await searchYouTubeVideos(query, limit);
      if (hits.length) return NextResponse.json({ ok: true, source: 'youtube', tracks: hits.map(youtubeTrack) });
    } catch {
      // Report the archive failure below.
    }
    return NextResponse.json(
      { ok: false, source: 'archive', tracks: [], error: 'No full songs matched that search. Try the artist name, or paste a track link.' },
      { status: 404 },
    );
  }

  try {
    const tracks = await searchDeezer(query, limit);
    if (tracks.length) return NextResponse.json({ ok: true, source: 'deezer', tracks });
  } catch {
    // Fall through to iTunes previews.
  }

  try {
    const tracks = await searchITunes(query, limit);
    return NextResponse.json({ ok: true, source: 'itunes', tracks });
  } catch {
    return NextResponse.json(
      { ok: false, source: 'deezer', tracks: [], error: 'The music catalogue is unavailable right now.' },
      { status: 502 },
    );
  }
}

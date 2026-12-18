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
    }));
}

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 120);
  const limit = Math.min(24, Math.max(1, Number.parseInt(request.nextUrl.searchParams.get('limit') ?? '12', 10) || 12));
  const source = request.nextUrl.searchParams.get('source') === 'archive' ? 'archive' : 'preview';
  if (!query) {
    return NextResponse.json({ ok: false, error: 'A search term is required.' }, { status: 400 });
  }

  if (source === 'archive') {
    try {
      const tracks = await searchArchiveAudio(query, limit);
      if (tracks.length) return NextResponse.json({ ok: true, source: 'archive', tracks });
      return NextResponse.json(
        { ok: false, source: 'archive', tracks: [], error: 'No full songs matched that search. Try the artist name, or paste a track link.' },
        { status: 404 },
      );
    } catch {
      return NextResponse.json(
        { ok: false, source: 'archive', tracks: [], error: 'The Internet Archive music search is unavailable right now.' },
        { status: 502 },
      );
    }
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

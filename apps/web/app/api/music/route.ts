import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

type MusicTrack = {
  id: number;
  title: string;
  artist: { name: string };
  album: { title: string; cover_medium?: string };
  preview: string;
  duration: number;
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

async function searchITunes(query: string, limit: number): Promise<MusicTrack[]> {
  const payload = await fetchJson<{ results?: Array<{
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
  if (!query) {
    return NextResponse.json({ ok: false, error: 'A search term is required.' }, { status: 400 });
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

import { NextResponse, type NextRequest } from 'next/server';
import { searchYouTube, type YouTubeHit } from '@/lib/youtube';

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

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Common spellings / nicknames people type for modern romance artists. */
const ARTIST_ALIASES: Array<{ name: string; aliases: string[] }> = [
  { name: 'John Michael Howell', aliases: ['john michael howell', 'john howell', 'micheal howell', 'michael howell', 'jm howell'] },
  { name: 'Vaultboy', aliases: ['vaultboy', 'vault boy', 'john vaultboy', 'john vaulttboy', 'vaulttboy', 'john vault'] },
  { name: 'Titiana', aliases: ['titiana'] },
  { name: 'Keshi', aliases: ['keshi', 'keshi official'] },
  { name: 'Lauv', aliases: ['lauv'] },
  { name: 'Gracie Abrams', aliases: ['gracie abrams', 'gracie'] },
  { name: 'Sabrina Carpenter', aliases: ['sabrina carpenter', 'sabrina'] },
  { name: 'd4vd', aliases: ['d4vd'] },
  { name: 'Taylor Swift', aliases: ['taylor swift', 'taytay', 'taylor'] },
  { name: 'Billie Eilish', aliases: ['billie eilish', 'billie'] },
  { name: 'Olivia Rodrigo', aliases: ['olivia rodrigo', 'olivia'] },
  { name: 'SZA', aliases: ['sza'] },
  { name: 'The Weeknd', aliases: ['the weeknd', 'weeknd'] },
  { name: 'Ariana Grande', aliases: ['ariana grande', 'ariana'] },
  { name: 'Bruno Mars', aliases: ['bruno mars', 'bruno'] },
  { name: 'Justin Bieber', aliases: ['justin bieber', 'bieber'] },
  { name: 'Laufey', aliases: ['laufey'] },
  { name: 'Peder Elias', aliases: ['peder elias', 'peder'] },
  { name: 'Conan Gray', aliases: ['conan gray', 'conan'] },
  { name: 'Cigarettes After Sex', aliases: ['cigarettes after sex', 'cas'] },
  { name: 'Khalid', aliases: ['khalid'] },
  { name: 'Troye Sivan', aliases: ['troye sivan', 'troye'] },
  { name: 'Shawn Mendes', aliases: ['shawn mendes', 'shawn'] },
  { name: 'Ed Sheeran', aliases: ['ed sheeran', 'ed'] },
  { name: 'Charlie Puth', aliases: ['charlie puth'] },
  { name: 'Tate McRae', aliases: ['tate mcrae', 'tate'] },
  { name: 'NIKI', aliases: ['niki', 'niki zefanya'] },
  { name: 'Zayn', aliases: ['zayn', 'zayn malik'] },
  { name: 'Selena Gomez', aliases: ['selena gomez', 'selena'] },
  { name: 'Dua Lipa', aliases: ['dua lipa'] },
  { name: 'BTS', aliases: ['bts', 'bangtan', 'bangtan boys'] },
  { name: 'Jung Kook', aliases: ['jung kook', 'jungkook', 'jk'] },
  { name: 'NewJeans', aliases: ['newjeans', 'new jeans'] },
  { name: 'aespa', aliases: ['aespa'] },
  { name: 'SEVENTEEN', aliases: ['seventeen', 'svt'] },
  { name: 'Stray Kids', aliases: ['stray kids', 'skz'] },
  { name: 'TWICE', aliases: ['twice'] },
  { name: 'IU', aliases: ['iu', 'lee ji eun'] },
  { name: 'Crush', aliases: ['crush'] },
  { name: 'Taeyeon', aliases: ['taeyeon', 'kim taeyeon'] },
  { name: 'Baekhyun', aliases: ['baekhyun'] },
  { name: 'Paul Kim', aliases: ['paul kim'] },
  { name: 'Gummy', aliases: ['gummy'] },
  { name: 'Ailee', aliases: ['ailee'] },
  { name: 'BOL4', aliases: ['bol4', 'bolbbalgan4'] },
  { name: 'Punch', aliases: ['punch'] },
  { name: 'Heize', aliases: ['heize'] },
  { name: 'AKMU', aliases: ['akmu'] },
  { name: 'Lim Young Woong', aliases: ['lim young woong', 'lim young-woong'] },
  { name: 'Jay Chou', aliases: ['jay chou', 'zhou jielun'] },
  { name: 'G.E.M.', aliases: ['g.e.m.', 'gem', 'deng ziqi', '邓紫棋'] },
  { name: 'Joker Xue', aliases: ['joker xue', 'xue zhiqian'] },
  { name: 'Zhou Shen', aliases: ['zhou shen'] },
  { name: 'Liu Yuning', aliases: ['liu yuning'] },
  { name: 'Zhou Yiran', aliases: ['zhou yiran'] },
  { name: 'Chen Zheyuan', aliases: ['chen zheyuan'] },
  { name: 'Tan Jianci', aliases: ['tan jianci'] },
  { name: 'Curley Gao', aliases: ['curley gao'] },
  { name: 'Shan Yichun', aliases: ['shan yichun'] },
  { name: 'Lexie Liu', aliases: ['lexie liu'] },
  { name: 'Yoasobi', aliases: ['yoasobi', 'yoasobi official'] },
  { name: 'Kenshi Yonezu', aliases: ['kenshi yonezu', 'yonezu kenshi'] },
  { name: 'Aimyon', aliases: ['aimyon'] },
  { name: 'Official Hige Dandism', aliases: ['official hige dandism', 'official髭男dism', 'higedan'] },
  { name: 'LiSA', aliases: ['lisa'] },
  { name: 'Aimer', aliases: ['aimer'] },
  { name: 'Eve', aliases: ['eve'] },
  { name: 'Ado', aliases: ['ado'] },
  { name: 'Milet', aliases: ['milet'] },
  { name: 'Fujii Kaze', aliases: ['fujii kaze'] },
  { name: 'Tatsuro Yamashita', aliases: ['tatsuro yamashita', 'yamashita tatsuro'] },
  { name: 'Mariya Takeuchi', aliases: ['mariya takeuchi'] },
  { name: 'Prateek Kuhad', aliases: ['prateek kuhad'] },
  { name: 'Arijit Singh', aliases: ['arijit singh', 'arijit'] },
  { name: 'Shreya Ghoshal', aliases: ['shreya ghoshal'] },
  { name: 'Aditya Rikhari', aliases: ['aditya rikhari'] },
  { name: 'Anuv Jain', aliases: ['anuv jain'] },
  { name: 'Darshan Raval', aliases: ['darshan raval'] },
  { name: 'Armaan Malik', aliases: ['armaan malik'] },
  { name: 'Badshah', aliases: ['badshah'] },
  { name: 'Diljit Dosanjh', aliases: ['diljit dosanjh', 'diljit'] },
  { name: 'AP Dhillon', aliases: ['ap dhillon'] },
  { name: 'Shubh', aliases: ['shubh'] },
  { name: 'Bad Bunny', aliases: ['bad bunny'] },
  { name: 'Karol G', aliases: ['karol g', 'karolg'] },
  { name: 'Feid', aliases: ['feid'] },
  { name: 'Rauw Alejandro', aliases: ['rauw alejandro'] },
  { name: 'Peso Pluma', aliases: ['peso pluma'] },
  { name: 'Romeo Santos', aliases: ['romeo santos'] },
  { name: 'Rema', aliases: ['rema'] },
  { name: 'Tems', aliases: ['tems'] },
  { name: 'Wizkid', aliases: ['wizkid'] },
  { name: 'Burna Boy', aliases: ['burna boy'] },
  { name: 'Tyla', aliases: ['tyla'] },
  { name: 'Oxlade', aliases: ['oxlade'] },
  { name: 'Fireboy DML', aliases: ['fireboy dml', 'fireboy'] },
  { name: 'Asake', aliases: ['asake'] },
  { name: 'Sauti Sol', aliases: ['sauti sol'] },
];

const GENERIC_QUERY_WORDS = new Set([
  'love', 'songs', 'song', 'ost', 'soundtrack', 'romance', 'romantic', 'hits', 'hit',
  'playlist', 'mix', 'music', 'lofi', 'piano', 'sad', 'best', 'top', 'popular', 'modern',
  '2023', '2024', '2025', '2026', 'kdrama', 'cdrama', 'anime', 'kpop', 'bollywood',
  'latin', 'rnb', 'gospel', 'worship', 'classical', 'indie', 'bedroom', 'pop', 'country',
  'hiphop', 'rap', 'edm', 'dance', 'throwback', 'throwbacks', 'afrobeats', 'amapiano',
  'instrumental', 'theme', 'bgm', 'chinese', 'korean', 'japanese', 'english', 'hindi',
  'full', 'album', 'singer', 'artist', 'official', 'audio', 'lyrics', 'video', 'all', 'by',
]);

function canonicalArtist(query: string): string | null {
  const wanted = normalizeName(query);
  if (!wanted) return null;
  for (const entry of ARTIST_ALIASES) {
    if (normalizeName(entry.name) === wanted || entry.aliases.some((alias) => normalizeName(alias) === wanted)) {
      return entry.name;
    }
  }
  return null;
}

function isLikelyArtistQuery(query: string): boolean {
  if (canonicalArtist(query)) return true;
  const wanted = normalizeName(query);
  if (!wanted || wanted.length > 40) return false;
  const tokens = wanted.split(' ');
  if (tokens.length === 0 || tokens.length > 4) return false;
  return !tokens.some((token) => GENERIC_QUERY_WORDS.has(token));
}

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

type DeezerTrackRow = {
  id: number;
  title: string;
  artist?: { name: string };
  album?: { title: string; cover_medium?: string };
  preview?: string;
  duration?: number;
};

function toPreviewTrack(track: DeezerTrackRow, fallbackArtist = 'Unknown artist'): MusicTrack {
  return {
    id: track.id,
    title: track.title,
    artist: { name: track.artist?.name ?? fallbackArtist },
    album: { title: track.album?.title ?? '', cover_medium: track.album?.cover_medium },
    preview: track.preview as string,
    duration: track.duration ?? 30,
    kind: 'preview',
  };
}

/**
 * When the query names an artist, return that artist's whole top catalogue
 * instead of a dozen mixed search hits.
 */
async function searchDeezerArtist(query: string, limit: number): Promise<MusicTrack[]> {
  const canonical = canonicalArtist(query) ?? query.trim();
  const wanted = normalizeName(canonical);
  if (!wanted) return [];
  const artistPayload = await fetchJson<{ data?: Array<{ id?: number; name?: string }> }>(
    `https://api.deezer.com/search/artist?q=${encodeURIComponent(canonical)}&limit=6`,
  );
  const artists = (artistPayload.data ?? []).filter((item) => item.id && item.name);
  const artist =
    artists.find((item) => normalizeName(item.name ?? '') === wanted) ??
    artists.find((item) => {
      const name = normalizeName(item.name ?? '');
      return name.includes(wanted) || wanted.includes(name);
    });
  if (!artist?.id || !artist.name) return [];
  // Ask for the full artist catalogue (Deezer supports up to 100 top tracks)
  // rather than only the dozen matches a mixed search would return.
  const topLimit = Math.min(100, Math.max(limit, 50));
  const top = await fetchJson<{ data?: DeezerTrackRow[] }>(
    `https://api.deezer.com/artist/${artist.id}/top?limit=${topLimit}`,
  );
  const tracks = (top.data ?? [])
    .filter((track) => track.preview)
    .map((track) => toPreviewTrack(track, artist.name));
  const seen = new Set<number>();
  return tracks.filter((track) => {
    if (seen.has(track.id)) return false;
    seen.add(track.id);
    return true;
  }).slice(0, limit);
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

function artistHitScore(hit: YouTubeHit, artistName: string, index: number): number {
  const artistNorm = normalizeName(artistName);
  const artistTokens = artistNorm.split(' ').filter((token) => token.length > 1);
  const haystack = normalizeName(`${hit.title} ${hit.channel}`);
  let score = artistTokens.reduce((total, token) => total + (haystack.includes(token) ? 4 : 0), 0);
  if (normalizeName(hit.channel).includes(artistNorm)) score += 7;
  if (/official|audio|lyrics?|visualizer|music video|\bmv\b/i.test(hit.title) || /topic/i.test(hit.channel)) score += 2;
  if (/\b(cover|tribute|karaoke|instrumental|8d|slowed|sped up|reverb|nightcore)\b/i.test(hit.title)) score -= 5;
  if (hit.duration > 0 && hit.duration < 70) score -= 3;
  return score - index * 0.01;
}

/** Artist queries fan out across a few official-audio variants and merge the pages. */
async function searchYouTubeExpanded(query: string, limit: number): Promise<YouTubeHit[]> {
  const canonical = canonicalArtist(query);
  const artistMode = isLikelyArtistQuery(query) || Boolean(canonical);
  if (!artistMode) return searchYouTube(query, limit);

  const artist = canonical ?? query.trim();
  const queries = [
    `"${artist}" official audio`,
    `"${artist}" songs`,
    `"${artist}" lyrics`,
    `${artist} topic`,
    artist,
  ];
  const results = await Promise.allSettled(
    queries.map((variant) => searchYouTube(variant, Math.min(60, limit))),
  );
  const merged: YouTubeHit[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const hit of result.value) {
      if (seen.has(hit.videoId)) continue;
      seen.add(hit.videoId);
      merged.push(hit);
    }
  }
  if (!merged.length) return [];

  const artistTokens = normalizeName(artist).split(' ').filter(Boolean);
  const relevant = merged.filter((hit) => {
    const haystack = normalizeName(`${hit.title} ${hit.channel}`);
    const matches = artistTokens.filter((token) => haystack.includes(token)).length;
    return matches >= Math.max(1, Math.ceil(artistTokens.length * 0.5));
  });
  const pool = relevant.length >= Math.min(5, limit) ? relevant : merged;
  return pool
    .map((hit, index) => ({ hit, score: artistHitScore(hit, artist, index) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.hit);
}

function youtubeEmbeddable(videoId: string): Promise<boolean> {
  return new Promise((resolveEmbed) => {
    let settled = false;
    const done = (value: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveEmbed(value);
    };
    const timer = setTimeout(() => done(true), 3500);
    fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
    )
      .then((response) => done(response.ok))
      .catch(() => done(true)); // network wobble: don't discard the match
  });
}

export async function GET(request: NextRequest) {
  const rawQuery = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 120);
  const limit = Math.min(100, Math.max(1, Number.parseInt(request.nextUrl.searchParams.get('limit') ?? '12', 10) || 12));
  const source = request.nextUrl.searchParams.get('source') === 'archive'
    ? 'archive'
    : request.nextUrl.searchParams.get('source') === 'youtube'
      ? 'youtube'
      : 'preview';
  if (!rawQuery) {
    return NextResponse.json({ ok: false, error: 'A search term is required.' }, { status: 400 });
  }
  const query = rawQuery;
  const canonical = canonicalArtist(query);
  const resolvedQuery = canonical ?? query;
  const artistMode = isLikelyArtistQuery(query) || Boolean(canonical);

  // Resolve one track to its full YouTube version (used when a catalogue entry
  // only has a 30-second preview).
  if (request.nextUrl.searchParams.get('resolve') === '1') {
    const title = request.nextUrl.searchParams.get('title') ?? query;
    const artist = request.nextUrl.searchParams.get('artist') ?? '';
    const duration = Number.parseInt(request.nextUrl.searchParams.get('duration') ?? '0', 10) || 0;
    try {
      const hits = await searchYouTube(`${title} ${artist}`.trim(), 6);
      const ranked = hits
        .map((hit) => ({ hit, score: scoreYouTubeHit(hit, title, artist, duration) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .filter((candidate) => !candidate.hit.duration || candidate.hit.duration > 35); // skip 30s teasers
      if (!ranked.length) return NextResponse.json({ ok: false, error: 'No YouTube match found.' }, { status: 404 });
      // Full song candidates whose owner disabled embedding would throw a
      // player error 150 on every partner's screen. Check the top matches via
      // oEmbed and pick the first one that is actually embeddable.
      let best = ranked[0];
      for (const candidate of ranked) {
        if (await youtubeEmbeddable(candidate.hit.videoId)) {
          best = candidate;
          break;
        }
      }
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
    // Full-song search: prefer YouTube, but never dead-end the user when YouTube
    // is rate-limited or blocked on the host — fall back to the open archive
    // and finally to the 30-second preview catalogue.
    try {
      const hits = await searchYouTubeExpanded(query, limit);
      if (hits.length) return NextResponse.json({ ok: true, source: 'youtube', tracks: hits.map(youtubeTrack) });
    } catch {
      // Fall through to the archive.
    }
    try {
      const tracks = await searchArchiveAudio(query, limit);
      if (tracks.length) return NextResponse.json({ ok: true, source: 'archive', tracks });
    } catch {
      // Fall through to previews below.
    }
    try {
      const tracks = await searchDeezer(resolvedQuery, limit);
      if (tracks.length) return NextResponse.json({ ok: true, source: 'deezer', tracks });
    } catch {
      // Fall through to iTunes.
    }
    try {
      const tracks = await searchITunes(resolvedQuery, limit);
      if (tracks.length) return NextResponse.json({ ok: true, source: 'itunes', tracks });
    } catch {
      // Report the failure below.
    }
    return NextResponse.json(
      {
        ok: false,
        source: 'youtube',
        tracks: [],
        error: 'No full songs matched that search right now. Try the artist name, the 30s preview shelf, or paste a track link.',
      },
      { status: 404 },
    );
  }

  if (source === 'archive') {
    try {
      const tracks = await searchArchiveAudio(query, limit);
      if (tracks.length) return NextResponse.json({ ok: true, source: 'archive', tracks });
    } catch {
      // Fall through to YouTube so "Full songs" still plays something complete.
    }
    try {
      const hits = await searchYouTubeExpanded(query, limit);
      if (hits.length) return NextResponse.json({ ok: true, source: 'youtube', tracks: hits.map(youtubeTrack) });
    } catch {
      // Report the archive failure below.
    }
    return NextResponse.json(
      { ok: false, source: 'archive', tracks: [], error: 'No full songs matched that search. Try the artist name, or paste a track link.' },
      { status: 404 },
    );
  }

  if (artistMode) {
    try {
      const artistTracks = await searchDeezerArtist(resolvedQuery, limit);
      if (artistTracks.length) return NextResponse.json({ ok: true, source: 'deezer-artist', tracks: artistTracks });
    } catch {
      // Fall through to the normal track search.
    }
  }

  try {
    const tracks = await searchDeezer(resolvedQuery, limit);
    if (tracks.length) return NextResponse.json({ ok: true, source: 'deezer', tracks });
  } catch {
    // Fall through to iTunes previews.
  }

  try {
    const tracks = await searchITunes(resolvedQuery, limit);
    return NextResponse.json({ ok: true, source: 'itunes', tracks });
  } catch {
    return NextResponse.json(
      { ok: false, source: 'deezer', tracks: [], error: 'The music catalogue is unavailable right now.' },
      { status: 502 },
    );
  }
}

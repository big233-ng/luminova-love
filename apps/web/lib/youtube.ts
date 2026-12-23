/**
 * YouTube search shared by the movie and music catalogues.
 *
 * Three strategies, best first:
 *   1. The official Data API when YOUTUBE_API_KEY is configured.
 *   2. YouTube's own InnerTube JSON endpoint (what the web player calls) -
 *      JSON is far less likely to be blocked than the HTML results page.
 *   3. The public results page (HTML + ytInitialData).
 *
 * All three follow continuation tokens so artist / catalogue searches can
 * return a full page of songs instead of only the first ~20 hits.
 */

export type YouTubeHit = {
  videoId: string;
  title: string;
  channel: string;
  duration: number;
  thumb?: string;
};

type YouTubePage = {
  hits: YouTubeHit[];
  continuations: string[];
};

export function parseClock(raw?: string): number {
  if (!raw) return 0;
  return raw.split(':').reduce((total, part) => total * 60 + (Number(part) || 0), 0);
}

function parseIsoDuration(raw?: string): number {
  if (!raw) return 0;
  const match = raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!match) return 0;
  return Math.round(
    (Number(match[1] ?? 0) * 3600) + (Number(match[2] ?? 0) * 60) + Number(match[3] ?? 0),
  );
}

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const INNERTUBE_CLIENT = {
  clientName: 'WEB',
  clientVersion: '2.20250701.00.00',
  hl: 'en',
  gl: 'US',
};

const CACHE_MS = 5 * 60 * 1000;
const searchCache = new Map<string, { at: number; hits: YouTubeHit[] }>();

function rememberSearch(cacheKey: string, hits: YouTubeHit[]): void {
  searchCache.set(cacheKey, { at: Date.now(), hits });
  if (searchCache.size > 120) {
    const oldest = searchCache.keys().next().value;
    if (oldest) searchCache.delete(oldest);
  }
}

export async function searchYouTube(query: string, limit: number): Promise<YouTubeHit[]> {
  const capped = Math.max(1, Math.min(120, Math.round(limit) || 20));
  const cacheKey = `${query.toLowerCase()}::${capped}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.hits.slice(0, capped);

  let hits: YouTubeHit[] = [];
  const key = process.env.YOUTUBE_API_KEY;
  if (key) {
    try {
      hits = await searchWithApi(query, capped, key);
    } catch {
      // Fall through to InnerTube.
    }
  }
  if (hits.length === 0) {
    try {
      hits = await searchWithInnerTube(query, capped);
    } catch {
      // Fall through to the HTML page.
    }
  }
  if (hits.length === 0) {
    try {
      hits = await scrapeYouTubeSearch(query, capped);
    } catch {
      hits = [];
    }
  }

  hits = dedupeHits(hits).slice(0, capped);
  if (hits.length > 0) rememberSearch(cacheKey, hits);
  return hits;
}

function dedupeHits(hits: YouTubeHit[]): YouTubeHit[] {
  const seen = new Set<string>();
  const out: YouTubeHit[] = [];
  for (const hit of hits) {
    if (!hit.videoId || !hit.title || seen.has(hit.videoId)) continue;
    seen.add(hit.videoId);
    out.push(hit);
  }
  return out;
}

async function hydrateApiDurations(hits: YouTubeHit[], key: string): Promise<void> {
  for (let start = 0; start < hits.length; start += 50) {
    const chunk = hits.slice(start, start + 50);
    const params = new URLSearchParams({
      key,
      part: 'contentDetails',
      id: chunk.map((hit) => hit.videoId).join(','),
    });
    try {
      const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(9000),
        cache: 'no-store',
      });
      if (!response.ok) continue;
      const payload = (await response.json()) as {
        items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
      };
      const durations = new Map(
        (payload.items ?? []).map((item) => [item.id ?? '', parseIsoDuration(item.contentDetails?.duration)]),
      );
      for (const hit of chunk) {
        const duration = durations.get(hit.videoId);
        if (duration && duration > 0) hit.duration = duration;
      }
    } catch {
      // Durations are optional; titles and ids still work for playback.
    }
  }
}

async function searchWithApi(query: string, limit: number, key: string): Promise<YouTubeHit[]> {
  const hits: YouTubeHit[] = [];
  let pageToken = '';
  for (let page = 0; page < 4 && hits.length < limit; page += 1) {
    const params = new URLSearchParams({
      key,
      part: 'snippet',
      type: 'video',
      maxResults: String(Math.min(50, Math.max(1, limit - hits.length))),
      q: query,
      videoEmbeddable: 'true',
      safeSearch: 'none',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(9000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`YouTube API responded ${response.status}`);
    const payload = (await response.json()) as {
      nextPageToken?: string;
      items?: Array<{
        id?: { videoId?: string };
        snippet?: { title?: string; channelTitle?: string; thumbnails?: { high?: { url?: string } } };
      }>;
    };
    const pageHits = (payload.items ?? [])
      .filter((item) => item.id?.videoId && item.snippet?.title)
      .map<YouTubeHit>((item) => ({
        videoId: item.id?.videoId as string,
        title: item.snippet?.title as string,
        channel: item.snippet?.channelTitle ?? '',
        duration: 0,
        thumb: item.snippet?.thumbnails?.high?.url,
      }));
    hits.push(...pageHits);
    if (!payload.nextPageToken) break;
    pageToken = payload.nextPageToken;
  }
  const unique = dedupeHits(hits).slice(0, limit);
  if (unique.length) await hydrateApiDurations(unique, key);
  return unique;
}

async function innerTubeRequest(query: string | null, continuation?: string): Promise<unknown> {
  const response = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'user-agent': USER_AGENT,
      'accept-language': 'en-US,en;q=0.9',
      origin: 'https://www.youtube.com',
    },
    body: JSON.stringify({
      context: { client: INNERTUBE_CLIENT },
      ...(continuation ? { continuation } : { query }),
    }),
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`YouTube InnerTube responded ${response.status}`);
  return response.json();
}

/** The JSON endpoint the YouTube web player itself uses. */
async function searchWithInnerTube(query: string, limit: number): Promise<YouTubeHit[]> {
  const first = collectPage(await innerTubeRequest(query));
  const hits = [...first.hits];
  const visited = new Set<string>();
  const queue = [...first.continuations];
  let pages = 0;
  while (hits.length < limit && queue.length > 0 && pages < 6) {
    const token = queue.shift() as string;
    if (visited.has(token)) continue;
    visited.add(token);
    try {
      const page = collectPage(await innerTubeRequest(null, token));
      hits.push(...page.hits);
      for (const next of page.continuations) {
        if (!visited.has(next) && !queue.includes(next)) queue.push(next);
      }
    } catch {
      break;
    }
    pages += 1;
  }
  return dedupeHits(hits).slice(0, limit);
}

async function fetchInnerTubeContinuations(tokens: string[], limit: number): Promise<YouTubeHit[]> {
  const hits: YouTubeHit[] = [];
  const visited = new Set<string>();
  const queue = [...tokens];
  let pages = 0;
  while (hits.length < limit && queue.length > 0 && pages < 5) {
    const token = queue.shift() as string;
    if (visited.has(token)) continue;
    visited.add(token);
    try {
      const page = collectPage(await innerTubeRequest(null, token));
      hits.push(...page.hits);
      for (const next of page.continuations) {
        if (!visited.has(next) && !queue.includes(next)) queue.push(next);
      }
    } catch {
      break;
    }
    pages += 1;
  }
  return dedupeHits(hits).slice(0, limit);
}

async function scrapeYouTubeSearch(query: string, limit: number): Promise<YouTubeHit[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=US&sp=EgIQAQ%3D%3D`;
  const response = await fetch(url, {
    headers: {
      'user-agent': USER_AGENT,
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
  const page = collectPage(JSON.parse(match[1]));
  const hits = [...page.hits];
  if (hits.length < limit && page.continuations.length) {
    try {
      hits.push(...await fetchInnerTubeContinuations(page.continuations, limit - hits.length));
    } catch {
      // First page results are still useful.
    }
  }
  return dedupeHits(hits).slice(0, limit);
}

/** Walks any YouTube payload (InnerTube JSON or ytInitialData) for videos and continuation tokens. */
function collectPage(data: unknown): YouTubePage {
  const hits: YouTubeHit[] = [];
  const continuations: string[] = [];
  const seenTokens = new Set<string>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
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
      const title = renderer.title?.runs?.[0]?.text ?? '';
      if (title) {
        hits.push({
          videoId: renderer.videoId,
          title,
          channel: renderer.ownerText?.runs?.[0]?.text ?? renderer.longBylineText?.runs?.[0]?.text ?? '',
          duration: parseClock(renderer.lengthText?.simpleText),
          thumb: renderer.thumbnail?.thumbnails?.slice(-1)?.[0]?.url,
        });
      }
      return;
    }
    const continuationCommand = record.continuationCommand as { token?: unknown } | undefined;
    if (continuationCommand && typeof continuationCommand.token === 'string') {
      const token = continuationCommand.token;
      if (!seenTokens.has(token)) {
        seenTokens.add(token);
        continuations.push(token);
      }
    }
    Object.values(record).forEach(walk);
  };
  walk(data);
  return { hits: dedupeHits(hits), continuations };
}

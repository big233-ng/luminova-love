/**
 * YouTube search shared by the movie and music catalogues.
 *
 * Three strategies, best first:
 *   1. The official Data API when YOUTUBE_API_KEY is configured.
 *   2. YouTube's own InnerTube JSON endpoint (what the web player calls) -
 *      JSON is far less likely to be blocked than the HTML results page.
 *   3. The public results page (HTML + ytInitialData).
 *
 * Successful searches are cached for a few minutes so a shelf reload never
 * pays for the same query twice.
 */

export type YouTubeHit = {
  videoId: string;
  title: string;
  channel: string;
  duration: number;
  thumb?: string;
};

export function parseClock(raw?: string): number {
  if (!raw) return 0;
  return raw.split(':').reduce((total, part) => total * 60 + (Number(part) || 0), 0);
}

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const CACHE_MS = 5 * 60 * 1000;
const searchCache = new Map<string, { at: number; hits: YouTubeHit[] }>();

export async function searchYouTube(query: string, limit: number): Promise<YouTubeHit[]> {
  const cacheKey = `${query.toLowerCase()}::${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.hits.slice(0, limit);

  let hits: YouTubeHit[] = [];
  const key = process.env.YOUTUBE_API_KEY;
  if (key) {
    try {
      hits = await searchWithApi(query, limit, key);
    } catch {
      // Fall through to InnerTube.
    }
  }
  if (hits.length === 0) {
    try {
      hits = await searchWithInnerTube(query, limit);
    } catch {
      // Fall through to the HTML page.
    }
  }
  if (hits.length === 0) {
    try {
      hits = await scrapeYouTubeSearch(query, limit);
    } catch {
      hits = [];
    }
  }

  if (hits.length > 0) {
    searchCache.set(cacheKey, { at: Date.now(), hits });
    if (searchCache.size > 80) {
      const oldest = searchCache.keys().next().value;
      if (oldest) searchCache.delete(oldest);
    }
  }
  return hits.slice(0, limit);
}

async function searchWithApi(query: string, limit: number, key: string): Promise<YouTubeHit[]> {
  const params = new URLSearchParams({
    key,
    part: 'snippet',
    type: 'video',
    maxResults: String(limit),
    q: query,
    videoEmbeddable: 'true',
  });
  const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(9000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`YouTube API responded ${response.status}`);
  const payload = (await response.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: { title?: string; channelTitle?: string; thumbnails?: { high?: { url?: string } } };
    }>;
  };
  return (payload.items ?? [])
    .filter((item) => item.id?.videoId && item.snippet?.title)
    .map<YouTubeHit>((item) => ({
      videoId: item.id?.videoId as string,
      title: item.snippet?.title as string,
      channel: item.snippet?.channelTitle ?? '',
      duration: 0,
      thumb: item.snippet?.thumbnails?.high?.url,
    }));
}

/** The JSON endpoint the YouTube web player itself uses. */
async function searchWithInnerTube(query: string, limit: number): Promise<YouTubeHit[]> {
  const response = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'user-agent': USER_AGENT,
      'accept-language': 'en-US,en;q=0.9',
      origin: 'https://www.youtube.com',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20250701.00.00',
          hl: 'en',
          gl: 'US',
        },
      },
      query,
    }),
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`YouTube InnerTube responded ${response.status}`);
  const data = (await response.json()) as unknown;
  return collectVideos(data, limit);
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
  return collectVideos(JSON.parse(match[1]), limit);
}

/** Walks any YouTube payload (InnerTube JSON or ytInitialData) for videos. */
function collectVideos(data: unknown, limit: number): YouTubeHit[] {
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

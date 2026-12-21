/**
 * YouTube search shared by the movie and music catalogues.
 *
 * Uses the official Data API when YOUTUBE_API_KEY is configured and otherwise
 * reads the public results page, so search works with no key at all.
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

export async function searchYouTube(query: string, limit: number): Promise<YouTubeHit[]> {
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
      const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(9000),
        cache: 'no-store',
      });
      if (response.ok) {
        const payload = (await response.json()) as {
          items?: Array<{
            id?: { videoId?: string };
            snippet?: { title?: string; channelTitle?: string; thumbnails?: { high?: { url?: string } } };
          }>;
        };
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
      }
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
  if (!match) {
    console.warn('[youtube] results page had no ytInitialData', response.status, html.length);
    return [];
  }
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

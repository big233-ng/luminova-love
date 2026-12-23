import { NextResponse, type NextRequest } from 'next/server';
import { searchYouTube } from '@/lib/youtube';

/**
 * In-app browsing backend: YouTube video search + news headlines.
 * Music and movies reuse the existing /api/music and /api/catalog routes
 * from the client, so every tab of the Browse room works with the same
 * libraries the Music/Movie rooms already use.
 *
 * News comes from The Guardian's open API (free test key). If it is rate
 * limited the route returns a friendly error instead of an empty page.
 */

type GuardianArticle = {
  webTitle?: string;
  webUrl?: string;
  webPublicationDate?: string;
  fields?: { thumbnail?: string; trailText?: string };
};

async function searchNews(query: string) {
  const params = new URLSearchParams({
    q: query || 'top stories',
    'page-size': '18',
    'show-fields': 'thumbnail,trailText',
    'api-key': process.env.GUARDIAN_API_KEY || 'test',
    orderBy: 'newest',
  });
  const response = await fetch(`https://content.guardianapis.com/search?${params.toString()}`, {
    headers: { accept: 'application/json', 'user-agent': 'LuminovaLove/1.0 (couples browse)' },
    signal: AbortSignal.timeout(9000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`News source responded ${response.status}`);
  const payload = (await response.json()) as { response?: { results?: GuardianArticle[] } };
  return (payload.response?.results ?? [])
    .filter((article) => article.webTitle && article.webUrl)
    .map((article) => ({
      title: article.webTitle as string,
      url: article.webUrl as string,
      date: article.webPublicationDate ?? '',
      thumb: article.fields?.thumbnail,
      excerpt: (article.fields?.trailText ?? '').replace(/<[^>]+>/g, '').slice(0, 220),
    }));
}

export async function GET(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get('kind') ?? 'videos';
  const query = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 120);
  const limit = Math.min(48, Math.max(1, Number.parseInt(request.nextUrl.searchParams.get('limit') ?? '24', 10) || 24));

  try {
    if (kind === 'news') {
      const articles = await searchNews(query);
      return NextResponse.json({ ok: true, kind, articles });
    }
    if (kind === 'videos') {
      if (!query) return NextResponse.json({ ok: false, error: 'Type something to search videos.' }, { status: 400 });
      const hits = await searchYouTube(query, limit);
      return NextResponse.json({
        ok: true,
        kind,
        videos: hits.map((hit) => ({
          videoId: hit.videoId,
          title: hit.title,
          channel: hit.channel,
          duration: hit.duration,
          thumb: hit.thumb ?? `https://i.ytimg.com/vi/${hit.videoId}/mqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${hit.videoId}`,
        })),
      });
    }
    return NextResponse.json({ ok: false, error: 'Unknown browse kind.' }, { status: 400 });
  } catch (error) {
    console.error('[browse] failed', error);
    return NextResponse.json(
      { ok: false, error: 'Could not load that just now. Check your connection and try again.' },
      { status: 502 },
    );
  }
}

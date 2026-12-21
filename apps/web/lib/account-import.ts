/**
 * Fetches real history-ish data from linked accounts and turns it into
 * media-shelf items (title + link + note) both partners can continue.
 */
import type { LinkProvider, StoredLink } from './oauth';

export type LinkedShelfItem = {
  source: 'youtube' | 'youtube-music' | 'spotify' | 'link';
  kind: 'video' | 'music' | 'link';
  title: string;
  url: string;
  note: string;
};

async function getJson<T>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} responded ${response.status}`);
  return (await response.json()) as T;
}

// ------------------------------------------------------------- YouTube -----

async function importYouTube(accessToken: string): Promise<LinkedShelfItem[]> {
  const items: LinkedShelfItem[] = [];
  const seen = new Set<string>();
  const push = (item: LinkedShelfItem) => {
    if (!item.url || seen.has(item.url)) return;
    seen.add(item.url);
    items.push(item);
  };

  // Videos you liked are the closest thing YouTube exposes to your taste
  // (watch history itself is private and not available through the API).
  try {
    const liked = await getJson<{
      items?: Array<{ id?: string; snippet?: { title?: string; channelTitle?: string; categoryId?: string } }>;
    }>('https://www.googleapis.com/youtube/v3/videos?part=snippet&myRating=like&maxResults=50', accessToken);
    for (const video of liked.items ?? []) {
      if (!video.id || !video.snippet?.title) continue;
      const music = video.snippet.categoryId === '10';
      push({
        source: music ? 'youtube-music' : 'youtube',
        kind: music ? 'music' : 'video',
        title: video.snippet.title,
        url: `https://www.youtube.com/watch?v=${video.id}`,
        note: `${music ? 'Liked song' : 'Liked video'}${video.snippet.channelTitle ? ` · ${video.snippet.channelTitle}` : ''}`,
      });
    }
  } catch {
    // A scope refusal should not hide playlists below.
  }

  // Your playlists (including Watch Later when YouTube allows it).
  try {
    const playlists = await getJson<{
      items?: Array<{ id?: string; snippet?: { title?: string } }>;
    }>('https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=10', accessToken);
    const lists = (playlists.items ?? []).filter((list) => list.id).slice(0, 5);
    const settled = await Promise.allSettled(
      lists.map((list) =>
        getJson<{
          items?: Array<{ snippet?: { title?: string; videoOwnerChannelTitle?: string; resourceId?: { videoId?: string } } }>;
        }>(
          `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=25&playlistId=${encodeURIComponent(list.id as string)}`,
          accessToken,
        ).then((result) => ({ list, result })),
      ),
    );
    for (const entry of settled) {
      if (entry.status !== 'fulfilled') continue;
      const { list, result } = entry.value;
      for (const item of result.items ?? []) {
        const videoId = item.snippet?.resourceId?.videoId;
        if (!videoId || !item.snippet?.title) continue;
        push({
          source: 'youtube',
          kind: 'video',
          title: item.snippet.title,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          note: `Playlist · ${list.snippet?.title ?? 'YouTube'}`,
        });
      }
    }
  } catch {
    // Playlists need the same read-only scope; ignore when unavailable.
  }

  return items.slice(0, 120);
}

// ------------------------------------------------------------- Spotify -----

async function importSpotify(accessToken: string): Promise<LinkedShelfItem[]> {
  const items: LinkedShelfItem[] = [];
  const seen = new Set<string>();
  const push = (item: LinkedShelfItem) => {
    if (!item.url || seen.has(item.url)) return;
    seen.add(item.url);
    items.push(item);
  };
  type SpotifyTrack = {
    name?: string;
    artists?: Array<{ name?: string }>;
    external_urls?: { spotify?: string };
  };
  const toItem = (track: SpotifyTrack, note: string): LinkedShelfItem | null => {
    const url = track.external_urls?.spotify;
    if (!url || !track.name) return null;
    const artists = (track.artists ?? []).map((artist) => artist.name).filter(Boolean).join(', ');
    return {
      source: 'spotify',
      kind: 'music',
      title: artists ? `${track.name} · ${artists}` : track.name,
      url,
      note,
    };
  };

  try {
    const top = await getJson<{ items?: SpotifyTrack[] }>(
      'https://api.spotify.com/v1/me/top/tracks?limit=50&time_range=medium_term',
      accessToken,
    );
    for (const track of top.items ?? []) {
      const item = toItem(track, 'Your top song · Spotify');
      if (item) push(item);
    }
  } catch {
    // Recently played below may still work.
  }

  try {
    const recent = await getJson<{ items?: Array<{ track?: SpotifyTrack }> }>(
      'https://api.spotify.com/v1/me/player/recently-played?limit=50',
      accessToken,
    );
    for (const entry of recent.items ?? []) {
      if (!entry.track) continue;
      const item = toItem(entry.track, 'Recently played · Spotify');
      if (item) push(item);
    }
  } catch {
    // Keep whatever the top-tracks call returned.
  }

  return items.slice(0, 100);
}

export async function importLinkedData(provider: LinkProvider, link: StoredLink): Promise<LinkedShelfItem[]> {
  return provider === 'google' ? importYouTube(link.accessToken) : importSpotify(link.accessToken);
}

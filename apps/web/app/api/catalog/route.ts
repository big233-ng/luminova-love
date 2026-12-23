import { NextResponse, type NextRequest } from 'next/server';
import type { CatalogItem, CatalogKind, CatalogResponse } from '@/lib/catalog';
import { searchYouTube } from '@/lib/youtube';

/**
 * Real media catalog.
 *
 *  - movies → Internet Archive `feature_films` (30k+ public-domain features,
 *    each with a direct MP4 we can play and sync in the room).
 *  - anime  → Kitsu (open anime database with posters, scores and official
 *    YouTube trailers).
 *
 * Neither source needs an API key. Responses are cached in-process for ten
 * minutes so the room stays snappy without hammering the upstreams.
 */

export const dynamic = 'force-dynamic';

const CACHE_TTL_MS = 10 * 60 * 1000;
const PAGE_SIZE = 18;
const FETCH_TIMEOUT_MS = 9000;

const cache = new Map<string, { at: number; value: unknown }>();

function cacheGet<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}

/** Reads a cached value without expiring it, so it can be served stale. */
function cachePeek<T>(key: string): { value: T; age: number } | null {
  const hit = cache.get(key);
  if (!hit) return null;
  return { value: hit.value as T, age: Date.now() - hit.at };
}

function cacheSet(key: string, value: unknown) {
  // Keep the map from growing forever.
  if (cache.size > 250) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) cache.delete(oldest[0]);
  }
  cache.set(key, { at: Date.now(), value });
}

async function fetchJson<T>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const { timeoutMs, ...rest } = init ?? {};
  const response = await fetch(url, {
    ...rest,
    headers: {
      accept: 'application/json',
      'user-agent': 'LuminovaLove/1.0 (couples watch-party catalog)',
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(timeoutMs ?? FETCH_TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`${new URL(url).hostname} responded ${response.status}`);
  }
  return (await response.json()) as T;
}

// --------------------------------------------------------------- archive ----

interface ArchiveDoc {
  identifier: string;
  title?: string;
  year?: string | number;
  description?: string | string[];
  downloads?: number;
}

interface ArchiveSearch {
  response?: { numFound?: number; docs?: ArchiveDoc[] };
}

const QUALITY_NOISE =
  /\b(480p|576p|720p|1080p|2160p|4k|uhd|dvdrip|dvd-?rip|brrip|bdrip|webrip|web-?dl|hdtv|hdrip|xvid|divx|x264|x265|h\.?264|h\.?265|hevc|aac|ac3|dts|mp4|mkv|avi|m4v|remux|proper|repack|extended|unrated|dubbed|subbed|goofyrip)\b/gi;

/** Archive titles are often file names — make them presentation-ready. */
function cleanArchiveTitle(raw: string): string {
  let title = raw
    .replace(/[_.]+/g, ' ')
    .replace(QUALITY_NOISE, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Drop trailing bare years — we render the year as its own chip.
  title = title.replace(/\s*[\[(]?\d{4}[\])]?\s*$/, '').trim();
  title = title.replace(/[-–—:,]+$/, '').trim();
  return title || raw;
}

function stripHtml(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function summarise(value: string | string[] | undefined, max = 320): string {
  const raw = Array.isArray(value) ? value.join(' ') : value ?? '';
  const text = stripHtml(raw);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 0 ? lastSpace : max)}…`;
}

function archiveQuery(term: string, lane = '', kind: 'movie' | 'anime' = 'movie'): string {
  const cleanTerm = (value: string) =>
    value
      .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  if (kind === 'anime') {
    // Open anime films/episodes on the archive (public-domain or CC uploads).
    const clean = cleanTerm(term);
    return (
      'mediatype:movies AND format:(MPEG4 OR "h.264") AND (subject:anime OR title:anime)' +
      (clean ? ` AND (${clean})` : '')
    );
  }
  const base = 'collection:feature_films AND mediatype:movies AND format:(MPEG4 OR "h.264")';
  const laneTerms: Record<string, string> = {
    romance: 'romance OR romantic OR love OR wedding',
    action: 'action OR adventure OR war OR western',
    betrayal: 'mystery OR thriller OR crime OR film-noir OR noir',
    hollywood: 'action OR adventure OR drama OR comedy',
    classics: 'romance OR comedy OR drama OR musical',
    open: 'romance OR drama OR comedy',
    latest: 'romance OR love OR drama OR comedy',
  };
  const clean = cleanTerm(term);
  // Latest / Hollywood describe *recent* cinema. Without a year bound the
  // open catalogue (mostly public-domain classics) floods those lanes, so ask
  // the archive for modern uploads only.
  const yearBound = lane === 'latest' ? ' AND year:[2020 TO 2026]' : lane === 'hollywood' ? ' AND year:[2000 TO 2026]' : '';
  if (!clean) {
    return `${base}${yearBound} AND (${laneTerms[lane] ?? laneTerms.latest})`;
  }
  return `${base}${yearBound} AND (${clean})`;
}

/** Keep the shared screen date-night safe. */
const ADULT_TERMS =
  /\b(sex|sexy|nude|naked|nudist|nudity|erotic|erotica|porn|porno|xxx|stripper|striptease|prostitut|brothel|orgy|nymphomania|incest|fetish|hentai|ecchi|rule ?34|molest\w*|nazi|holocaust|concentration camp|snuff|gore)\b/i;

function familyFriendly(...fields: Array<string | null | undefined>): boolean {
  return !ADULT_TERMS.test(fields.filter(Boolean).join(' '));
}

/** Loose identity key so "The House On Haunted Hill" and "House on Haunted Hill" are one card. */
function dedupeKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/^(the|a|an)\s+/, '')
    .trim();
}

async function searchArchive(term: string, lane = '', kind: 'movie' | 'anime' = 'movie'): Promise<CatalogItem[]> {
  const query = archiveQuery(term, lane, kind);
  const url =
    'https://archive.org/advancedsearch.php?q=' +
    encodeURIComponent(query) +
    '&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=year&fl%5B%5D=description&fl%5B%5D=downloads' +
    `&sort%5B%5D=downloads+desc&rows=${PAGE_SIZE * 2}&page=1&output=json`;

  const payload = await fetchJson<ArchiveSearch>(url);
  const docs = payload.response?.docs ?? [];

  return docs
    .filter((doc) => Boolean(doc.identifier) && Boolean(doc.title))
    .map<CatalogItem>((doc) => {
      const title = cleanArchiveTitle(String(doc.title));
      const year = Number.parseInt(String(doc.year ?? ''), 10);
      return {
        id: `archive:${doc.identifier}`,
        source: 'archive',
        kind,
        title,
        year: Number.isFinite(year) ? year : null,
        poster: `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`,
        backdrop: null,
        overview: summarise(doc.description),
        rating: null,
        episodes: null,
        format: 'feature',
        playUrl: null,
        archiveId: doc.identifier,
        externalUrl: `https://archive.org/details/${doc.identifier}`,
        genre: [],
        country: null,
        language: null,
        status: null,
        runtime: null,
        container: null,
        trailerOnly: false,
      };
    })
    // Compilations, serials and reels are not a single feature film. Anime
    // uploads are often series episodes, so only drop true junk there.
    .filter((item) =>
      kind === 'anime'
        ? !/collection|festival|compilation|box ?set|volumes?|serials?|newsreel|trailer|clip|vtuber|fyp|amv|meme|reaction|review|opening|ending|\bost\b|soundtrack|shorts?|abridged|\blist\b|index|nsfw|slideshow/i.test(
            item.title,
          )
        : !/collection|festival|compilation|box ?set|episodes?|shorts?|cartoons?|volumes?|serials?|newsreel/i.test(
            item.title,
          ),
    )
    // A plausible release year keeps the grid curated to real features.
    // Archive anime uploads frequently omit the year, so keep those too.
    .filter((item) =>
      kind === 'anime'
        ? item.year === null || (item.year >= 1900 && item.year <= new Date().getFullYear() + 1)
        : item.year !== null && item.year >= 1900 && item.year <= new Date().getFullYear() + 1,
    )
    .filter((item) => familyFriendly(item.title, item.overview))
    // One card per film, even when the archive has several uploads of it.
    .filter(
      (item, index, list) => list.findIndex((other) => dedupeKey(other.title) === dedupeKey(item.title)) === index,
    )
    .slice(0, PAGE_SIZE);
}

interface ArchiveFile {
  name: string;
  format?: string;
  size?: string;
  source?: string;
}

interface ArchiveMetadata {
  files?: ArchiveFile[];
  metadata?: { title?: string; year?: string };
  is_dark?: boolean;
}

const VIDEO_EXT = /\.(mp4|m4v|webm|ogv)$/i;

/** Resolves one archive item to a directly playable video URL. */
async function resolveArchive(identifier: string): Promise<{ url: string; title: string } | null> {
  const meta = await fetchJson<ArchiveMetadata>(
    `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
  );
  if (meta.is_dark) return null;

  const candidates = (meta.files ?? [])
    .filter((file) => file.name && VIDEO_EXT.test(file.name))
    .map((file) => ({ ...file, bytes: Number.parseInt(file.size ?? '0', 10) || 0 }))
    .sort((a, b) => b.bytes - a.bytes);

  if (!candidates.length) return null;
  const best = candidates.find((file) => /h\.?264|mpeg4|mp4/i.test(file.format ?? '')) ?? candidates[0];

  const path = best.name.split('/').map(encodeURIComponent).join('/');
  return {
    url: `https://archive.org/download/${encodeURIComponent(identifier)}/${path}`,
    title: meta.metadata?.title ?? identifier,
  };
}

// ----------------------------------------------------------------- kitsu ----

interface KitsuImage {
  medium?: string;
  large?: string;
  small?: string;
  original?: string;
}

interface KitsuAttributes {
  canonicalTitle?: string;
  titles?: Record<string, string | undefined>;
  slug?: string;
  synopsis?: string;
  startDate?: string;
  averageRating?: string;
  episodeCount?: number;
  subtype?: string;
  youtubeVideoId?: string;
  nsfw?: boolean;
  posterImage?: KitsuImage;
  coverImage?: KitsuImage | null;
}

interface KitsuRow {
  id: string;
  attributes: KitsuAttributes;
}

interface KitsuList {
  data?: KitsuRow[];
}

function pickTitle(attributes: KitsuAttributes): string {
  return (
    attributes.canonicalTitle ||
    attributes.titles?.en ||
    attributes.titles?.en_jp ||
    attributes.titles?.ja_jp ||
    'Untitled anime'
  );
}

function mapKitsu(rows: KitsuRow[]): CatalogItem[] {
  return rows
    .filter((row) => !row.attributes.nsfw)
    .filter((row) => familyFriendly(row.attributes.canonicalTitle, row.attributes.synopsis))
    .map<CatalogItem>((row) => {
      const a = row.attributes;
      const year = a.startDate ? Number.parseInt(a.startDate.slice(0, 4), 10) : NaN;
      const score = a.averageRating ? Number.parseFloat(a.averageRating) / 10 : NaN;
      // An anime with a known episode count is a full series, not a trailer-only card.
      const hasEpisodes = (a.episodeCount ?? 0) > 0;
      return {
        id: `kitsu:${row.id}`,
        source: 'kitsu',
        kind: 'anime',
        title: pickTitle(a),
        year: Number.isFinite(year) ? year : null,
        poster: a.posterImage?.medium ?? a.posterImage?.large ?? a.posterImage?.small ?? null,
        backdrop: a.coverImage?.large ?? a.coverImage?.original ?? null,
        overview: summarise(a.synopsis, 320),
        rating: Number.isFinite(score) ? Number(score.toFixed(1)) : null,
        episodes: a.episodeCount ?? null,
        format: a.subtype ?? null,
        playUrl: a.youtubeVideoId ? `https://www.youtube.com/watch?v=${a.youtubeVideoId}` : null,
        archiveId: null,
        externalUrl: a.slug ? `https://kitsu.io/anime/${a.slug}` : null,
        genre: [],
        country: 'JP',
        language: 'Japanese',
        status: null,
        runtime: null,
        container: null,
        trailerOnly: !hasEpisodes,
      };
    });
}

async function searchKitsu(term: string): Promise<CatalogItem[]> {
  const trimmed = term.trim().slice(0, 80);
  const url = trimmed
    ? `https://kitsu.io/api/edge/anime?filter%5Btext%5D=${encodeURIComponent(trimmed)}&page%5Blimit%5D=${PAGE_SIZE}&sort=-averageRating`
    : `https://kitsu.io/api/edge/trending/anime?limit=${PAGE_SIZE}`;
  const payload = await fetchJson<KitsuList>(url);
  return mapKitsu(payload.data ?? []);
}

// --------------------------------------------------------------- AniList---

interface AniListMedia {
  id: number;
  title?: { english?: string | null; native?: string | null; romaji?: string | null };
  description?: string | null;
  averageScore?: number | null;
  episodes?: number | null;
  format?: string | null;
  startDate?: { year?: number | null };
  coverImage?: { extraLarge?: string | null; large?: string | null } | null;
  bannerImage?: string | null;
  trailer?: { id?: string | null; site?: string | null } | null;
  isAdult?: boolean;
  status?: string | null;
  duration?: number | null;
  genres?: string[];
  countryOfOrigin?: string | null;
  siteUrl?: string | null;
}

interface AniListResponse {
  data?: { Page?: { media?: AniListMedia[] } };
}

async function searchAniList(term: string, lane: string): Promise<CatalogItem[]> {
  const genreByLane: Record<string, string> = {
    romance: 'Romance',
    action: 'Action',
    betrayal: 'Drama',
    slice: 'Slice of Life',
    fantasy: 'Fantasy',
    comedy: 'Comedy',
    music: 'Music',
    scifi: 'Sci-Fi',
  };
  const browse = !term.trim();
  const variables: Record<string, unknown> = {
    page: 1,
    // Browse lanes pull a deeper current-season slice so the 2023+ filter in
    // the route still leaves several rows of real posters to scroll.
    perPage: browse ? 36 : PAGE_SIZE,
    search: browse ? undefined : term.trim(),
    genre: browse && genreByLane[lane] ? genreByLane[lane] : undefined,
    startDateGreater: browse ? (lane === 'latest' ? 20240101 : 20230101) : undefined,
    sort: lane === 'latest' && browse ? 'START_DATE_DESC' : 'TRENDING_DESC',
  };
  const payload = await fetchJson<AniListResponse>('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      query: `query ($page:Int,$perPage:Int,$search:String,$genre:String,$startDateGreater:FuzzyDateInt,$startDateLesser:FuzzyDateInt,$sort:[MediaSort]) { Page(page:$page,perPage:$perPage) { media(type:ANIME,search:$search,genre:$genre,startDate_greater:$startDateGreater,startDate_lesser:$startDateLesser,sort:$sort,isAdult:false) { id title { english native romaji } description(asHtml:false) averageScore episodes format startDate { year } coverImage { extraLarge large } bannerImage trailer { id site } status duration genres countryOfOrigin siteUrl } } }`,
      variables: Object.fromEntries(Object.entries(variables).filter(([, value]) => value !== undefined)),
    }),
  });
  return (payload.data?.Page?.media ?? [])
    .filter((media) => !media.isAdult)
    .map<CatalogItem>((media) => {
      const trailerId = media.trailer?.site === 'youtube' ? media.trailer.id : null;
      const playUrl = trailerId ? `https://www.youtube.com/watch?v=${trailerId}` : null;
      // An anime with a known episode count is a full series, not a trailer-only card.
      const hasEpisodes = (media.episodes ?? 0) > 0;
      return {
        id: `anilist:${media.id}`,
        source: 'anilist',
        kind: 'anime',
        title: media.title?.english || media.title?.romaji || media.title?.native || 'Untitled anime',
        year: media.startDate?.year ?? null,
        poster: media.coverImage?.extraLarge ?? media.coverImage?.large ?? null,
        backdrop: media.bannerImage ?? null,
        overview: summarise(media.description ?? '', 320),
        rating: media.averageScore ? Number((media.averageScore / 10).toFixed(1)) : null,
        episodes: media.episodes ?? null,
        format: media.format ?? null,
        playUrl,
        archiveId: null,
        externalUrl: media.siteUrl ?? `https://anilist.co/anime/${media.id}`,
        genre: media.genres ?? [],
        country: media.countryOfOrigin ?? null,
        language: 'Japanese',
        status: media.status ?? null,
        runtime: media.duration ?? null,
        container: null,
        trailerOnly: !hasEpisodes,
      };
    })
    .filter((item) => familyFriendly(item.title, item.overview));
}

// ---------------------------------------------------------------- TVMaze ----

const ANIME_TITLES = [
  'Frieren: Beyond Journey\'s End', 'Apothecary Diaries', 'Dandadan', 'Solo Leveling',
  'Kaiju No. 8', 'Oshi no Ko', 'Jujutsu Kaisen', 'Demon Slayer: Kimetsu no Yaiba',
  'Spy x Family', 'Blue Lock', 'Chainsaw Man', 'Bocchi the Rock!',
  'Kaguya-sama: Love Is War', 'Horimiya: The Missing Pieces', 'My Happy Marriage',
  'The Angel Next Door Spoils Me Rotten', 'A Sign of Affection', 'Blue Box',
  'Two Blue Vortex', 'Blue Exorcist', 'Shangri-La Frontier', 'Mashle: Magic and Muscles',
  'Delicious in Dungeon', 'Wind Breaker', 'The Elusive Samurai', 'Ranma 1/2',
  'Rurouni Kenshin', 'Urusei Yatsura', 'The Apothecary Diaries', 'Mission: Yozakura Family',
  '365 Days to the Wedding', 'Love Is Indivisible by Twins', 'Pseudo Harem',
  'Days with My Stepsister', 'Our Dating Story', 'The Dreaming Boy Is a Realist',
  'Tomo-chan Is a Girl!', 'Sasaki and Miyano', 'Cherry Magic! Thirty Years of Virginity',
  'My Love Story with Yamada-kun', 'Skip and Loafer', 'Insomniacs After School',
  'Kubo Won\'t Let Me Be Invisible', 'The Ice Guy and His Cool Female Colleague',
  'Sugar Apple Fairy Tale', 'Tearmoon Empire', 'Villainess Level 99',
  '7th Time Loop', 'Doctor Elise', 'Raven of the Inner Palace',
  'Yona of the Dawn', 'Fruits Basket', 'Kamisama Kiss', 'Snow White with the Red Hair',
  'The Ancient Magus\' Bride', 'Sacrificial Princess', 'Why Raeliana Ended Up at the Duke\'s',
  'The Saint\'s Magic Power Is Omnipotent', 'I\'m in Love with the Villainess',
  'A Condition Called Love', 'The Demon Prince of Momochi House',
  'The Witch and the Beast', 'Solo Leveling: ReAwakening', 'Tower of God',
  'Sakamoto Days', 'Jujutsu Kaisen: Hidden Inventory', 'One Piece',
  'Dragon Ball Daima', 'Bleach: Thousand-Year Blood War', 'Zom 100',
  'Golden Kamuy', 'Hell\'s Paradise', 'The Eminence in Shadow', 'Re:Zero',
  'Mushoku Tensei', 'That Time I Got Reincarnated as a Slime', 'Classroom of the Elite',
  'Oregairu', 'Rent-a-Girlfriend', 'The Dangers in My Heart', 'Given',
  'Nana', 'Your Lie in April', 'Clannad', 'Toradora!', 'Lovely Complex',
];

const KDRAMA_TITLES = [
  'Queen of Tears', 'Marry My Husband', 'Lovely Runner', 'Love Next Door',
  'When the Phone Rings', 'The Atypical Family', 'Romance in the House',
  'When Life Gives You Tangerines', 'Resident Playbook', 'Bon Appétit, Your Majesty',
  'Dynamite Kiss', 'Would You Marry Me?', 'Squid Game',
  'Our Unwritten Seoul', 'Head Over Heels', 'My Dearest Nemesis', 'The Potato Lab',
  'King the Land', 'Destined With You', 'See You in My 19th Life', 'My Demon',
  'Castaway Diva', 'Welcome to Samdal-ri', 'Doctor Slump', 'Queen of Divorce',
  'Hierarchy', 'The Midnight Romance in Hagwon', "Serendipity's Embrace",
  'No Gain No Love', 'Love in the Big City', 'When the Stars Gossip',
  'The Divorce Insurance', 'Dear X', 'The Trunk', 'Way Back Love',
  'Tempest', 'Trigger', 'The First Night with the Duke', 'Marry You',
  'Pump Up the Healthy Love', 'Beyond the Bar', 'Last Summer', 'Nice to Not Meet You',
  'Lovely Runner', 'My Lovely Liar', 'King the Land', 'Business Proposal',
  'Crash Landing on You', 'Goblin', 'True Beauty', 'Nevertheless',
  'Our Beloved Summer', 'Twenty-Five Twenty-One', 'Start-Up', 'Itaewon Class',
  'Hometown Cha-Cha-Cha', 'Vincenzo', 'Extraordinary Attorney Woo',
  'Alchemy of Souls', 'The Red Sleeve', 'The King\'s Affection', 'Rookie Historian',
  'Love Alarm', 'Romance Is a Bonus Book', 'Her Private Life', 'What\'s Wrong with Secretary Kim',
  'Strong Woman Do Bong Soon', 'Weightlifting Fairy Kim Bok-joo', 'Fight for My Way',
  'While You Were Sleeping', 'Moon Lovers: Scarlet Heart Ryeo', 'My Love from the Star',
  'Legend of the Blue Sea', 'The Heirs', 'Boys Over Flowers', 'Coffee Prince',
  'Because This Is My First Life', 'Another Miss Oh', 'Oh My Ghost', 'Shopping King Louie',
  'My Roommate Is a Gumiho', 'Tale of the Nine Tailed', 'Doom at Your Service',
  'Artificial City', 'Snowdrop', 'Soundtrack #1', 'Soundtrack #2',
  'The Interest of Love', 'The Heavenly Idol', 'Bora! Deborah', 'True to Love',
  'A Time Called You', 'Daily Dose of Sunshine', 'Perfect Marriage Revenge',
  'The Story of Park\'s Marriage Contract', 'My Man Is Cupid', 'Welcome to Wedding Hell',
  'Sweet Home', 'All of Us Are Dead', 'Money Heist: Korea', 'The Glory',
  'Partners for Justice', 'The Good Bad Mother', 'King the Land', 'Fanletter, Please',
  'Kiss Sixth Sense', 'Love to Hate You', 'The Fabulous', 'Celebrity',
  'Mask Girl', 'Doona!', 'A Good Day to Be a Dog', 'My Lovely Boxer',
  'Twinkling Watermelon', 'Sparkling Watermelon', 'Strong Girl Nam-soon',
  'Castaway Diva', 'The Matchmakers', 'My Happy Ending', 'Knight Flower',
  'Captivating the King', 'Doctor Slump', 'Queen of Divorce', 'Wedding Impossible',
  'Beauty and Mr. Romantic', 'Wonderful World', 'Missing Crown Prince',
  'Frankly Speaking', 'Dare to Love Me', 'The Player 2', 'Serendipity\'s Embrace',
  'Bad Memory Eraser', 'Romance in the House', 'DNA Lover', 'Love Next Door',
  'No Gain No Love', 'Dear Hyeri', 'Dog Knows Everything', 'Family by Choice',
  'Brewing Love', 'Face Me', 'When the Phone Rings', 'Namib', 'Motel California',
  'Friendly Rivalry', 'Newtopia', 'The Witch', 'Hyper Knife', 'When Life Gives You Tangerines',
  'The Potato Lab', 'The Art of Negotiation', 'Divorce Insurance', 'Resident Playbook',
  'Heavenly Ever After', 'Dear X', 'My Youth', 'Tempest', 'Bon Appétit, Your Majesty',
  'Dynamite Kiss', 'The First Night with the Duke', 'Marry You', 'Would You Marry Me?',
  'Nice to Not Meet You', 'Way Back Love', 'The Remarried Empress', 'Taxi Driver 3',
  'Squid Game Season 3', 'Trigger', 'Pump Up the Healthy Love', 'Last Summer',
];
const CDRAMA_TITLES = [
  'Blossoms in Adversity', 'The Double', 'Love Game in Eastern Fantasy',
  'Flourished Peony', 'The First Frost', 'Joy of Life', 'Growing Pains',
  'The Princess Royal', 'Are You the One', 'Legend of Female General',
  'Loves Ambition', 'The Best Thing',
  'Story of Kunning Palace', 'Till the End of the Moon', 'Hidden Love',
  'When I Fly Towards You', 'My Journey to You', 'Wonderland of Love',
  'The Last Immortal', 'The Legend of Shen Li', 'In Blossom', "Love's Rebellion",
  'The Rise of Ning', 'Fangs of Fortune', 'Moonlight Mystique', 'The White Olive Tree',
  'Si Jin', 'Perfect Match', 'Kill My Sins', 'The Prisoner of Beauty',
  'The Glory', 'Les Belles', 'Guardians of the Dafeng', 'The Blossoming Love',
  'The Longest Promise', 'Lost You Forever', 'Love Like the Galaxy',
  'Who Rules the World', 'The Untamed', 'Ashes of Love', 'Eternal Love',
  'The Legends', 'The Blue Whisper', 'Immortal Samsara', 'Love Between Fairy and Devil',
  'A Journey to Love', 'A Dream of Splendor', 'New Life Begins', 'Romance of Tiger and Rose',
  'The Romance of Tiger and Rose', 'Intense Love', 'You Are My Glory',
  'You Are My Hero', 'My Little Princess', 'Put Your Head on My Shoulder',
  'A Love So Beautiful', 'Le Coup de Foudre', 'Find Yourself', 'Go Ahead',
  'Skate Into Love', 'Perfect and Casual', 'My Unicorn Girl', 'Sweet Teeth',
  'Our Secret', 'First Love', 'Exclusive Fairytale', 'Time and Him Are Just Right',
  'When We Were Young', 'With You', 'Meeting You', 'Love Scenery',
  'You Are My Splendor', 'The Sleepless Princess', 'The Chang\'an Youth',
  'Scent of Time', 'The Story of Kun Ning', 'The Rise of Phoenixes',
  'Princess Agents', 'Princess Weiyoung', 'The Story of Ming Lan',
  'Ruyi\'s Royal Love in the Palace', 'Story of Yanxi Palace', 'Scarlet Heart',
  'Nirvana in Fire', 'Guardian', 'Word of Honor', 'The Untamed',
  'Falling Into Your Smile', 'You Are My Glory', 'Fireworks of My Heart',
  'Hidden Love', 'When I Fly Towards You', 'The First Frost', 'First Frost',
  'Ski Into Love', 'Yue Zhao Ling', 'Moonlight Mystique', 'The Blossom',
  'A Moment but Forever', 'The Immortal Ascension', 'In the Name of the Brother',
  'Love\'s Ambition', 'The Prisoner of Beauty', 'Perfect Match', 'Si Jin',
  'Kill My Sins', 'The White Olive Tree', 'Filter', 'Fake It Till You Make It',
  'The Love You Give Me', 'Love Is Sweet', 'Dating in the Kitchen',
  'Nice To Meet You', 'My Boss', 'The Best Partner', 'Flight to You',
  'The Outsider', 'Nothing But Thirty', 'Twenty Your Life On', 'Ode to Joy',
  'Go Fighting', 'Everyone Wants to Meet You', 'The Bond', 'Like a Flowing River',
  'Three-Body', 'The Bad Kids', 'The Long Season', 'Reset', 'Under the Skin',
  'The Knockout', 'The Pig, the Snake and the Pigeon', 'A Little Red Flower',
  'Better Days', 'Us and Them', 'The Farewell', 'Love After Love',
];

interface TVMazeShow {
  id: number;
  name: string;
  language?: string | null;
  genres?: string[];
  status?: string | null;
  runtime?: number | null;
  averageRuntime?: number | null;
  premiered?: string | null;
  summary?: string | null;
  image?: { medium?: string; original?: string } | null;
  officialSite?: string | null;
  url?: string;
  country?: { code?: string; name?: string } | null;
}

async function searchTVMaze(term: string, lane: string): Promise<CatalogItem[]> {
  const isChinese = lane === 'cdrama';
  const wanted = isChinese ? 'Chinese' : 'Korean';
  const titles = term.trim() ? [term.trim()] : (isChinese ? CDRAMA_TITLES : KDRAMA_TITLES);
  // The curated lists are deep but TVMaze rate-limits bursts, so lookup a
  // rolling window at a time and merge the best matches in list order.
  const found: TVMazeShow[] = [];
  const windowSize = 14;
  for (let start = 0; start < titles.length && found.length < 60; start += windowSize) {
    const window = titles.slice(start, start + windowSize);
    const settled = await Promise.allSettled(window.map(async (title) => {
      const payload = await fetchJson<Array<{ score?: number; show?: TVMazeShow }>>(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(title)}`,
        { timeoutMs: 7000 },
      );
      const candidates = (payload ?? []).map((row) => row.show).filter(Boolean) as TVMazeShow[];
      const exact = candidates.find((show) => show.name.toLowerCase() === title.toLowerCase() && show.language === wanted);
      const byLanguage = candidates.find((show) => show.language === wanted);
      return exact ?? byLanguage ?? (term.trim() ? candidates[0] : undefined);
    }));
    for (const result of settled) {
      if (result.status === 'fulfilled' && result.value) found.push(result.value);
    }
  }
  return found
    .filter((show) => !term.trim() || Number.parseInt((show.premiered ?? '0').slice(0, 4), 10) >= 2020)
    .map<CatalogItem>((show) => ({
      id: `tvmaze:${show.id}`,
      source: 'tvmaze',
      kind: 'drama',
      title: show.name,
      year: show.premiered ? Number.parseInt(show.premiered.slice(0, 4), 10) : null,
      poster: show.image?.original ?? show.image?.medium ?? null,
      backdrop: show.image?.original ?? null,
      overview: summarise(show.summary ?? '', 320),
      rating: null,
      episodes: null,
      format: 'TV',
      playUrl: null,
      archiveId: null,
      externalUrl: show.officialSite ?? show.url ?? null,
      genre: show.genres ?? [],
      country: show.country?.name ?? null,
      language: show.language ?? null,
      status: show.status ?? null,
      runtime: show.runtime ?? show.averageRuntime ?? null,
      container: null,
      trailerOnly: false,
    }))
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
}

// -------------------------------------------------------------- Commons -----

interface CommonsPage {
  title?: string;
  index?: number;
  imageinfo?: Array<{ url?: string; thumburl?: string; mime?: string; size?: number }>;
}

async function searchCommons(term: string, lane: string): Promise<CatalogItem[]> {
  const fallback = lane === 'action' ? 'action adventure film' : lane === 'betrayal' ? 'mystery thriller film' : 'romance love short film';
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: `filetype:video ${term.trim() || fallback}`,
    gsrnamespace: '6',
    gsrlimit: String(PAGE_SIZE),
    prop: 'imageinfo',
    iiprop: 'url|size|mime',
    iiurlwidth: '480',
  });
  const payload = await fetchJson<{ query?: { pages?: Record<string, CommonsPage> }; error?: unknown }>(
    `https://commons.wikimedia.org/w/api.php?${params.toString()}`,
  );
  if (payload.error || !payload.query?.pages) return [];
  return Object.values(payload.query.pages)
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map<CatalogItem | null>((page) => {
      const info = page.imageinfo?.[0];
      if (!page.title || !info?.url || !info.mime?.startsWith('video/')) return null;
      const title = page.title.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim();
      return {
        id: `commons:${encodeURIComponent(page.title)}`,
        source: 'commons',
        kind: 'movie',
        title: title || 'Open film',
        year: null,
        poster: info.thumburl ?? null,
        backdrop: null,
        overview: 'Creative Commons / public-domain film from Wikimedia Commons. Plays directly in the shared player.',
        rating: null,
        episodes: null,
        format: 'Open film',
        playUrl: info.url,
        archiveId: null,
        externalUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
        genre: lane === 'action' ? ['Action'] : lane === 'betrayal' ? ['Thriller'] : ['Romance'],
        country: null,
        language: null,
        status: null,
        runtime: null,
        container: info.url.split('.').pop()?.split('?')[0]?.toLowerCase() ?? null,
        trailerOnly: false,
      };
    })
    .filter((item): item is CatalogItem => Boolean(item));
}

// ------------------------------------------------------------------ TMDB ----

interface TMDBResult {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genre_ids?: number[];
  vote_average?: number;
  original_language?: string;
  origin_country?: string[];
}

const TMDB_GENRES: Record<number, string> = {
  28: 'Action', 18: 'Drama', 35: 'Comedy', 10749: 'Romance', 53: 'Thriller',
  80: 'Crime', 9648: 'Mystery', 16: 'Animation', 10751: 'Family', 14: 'Fantasy',
};

async function searchTMDB(term: string, lane: string, apiKey: string): Promise<CatalogItem[]> {
  const isTV = lane === 'kdrama' || lane === 'cdrama';
  const mediaType = isTV ? 'tv' : 'movie';
  const genreByLane: Record<string, string> = { romance: '10749', action: '28', betrayal: '53,18', hollywood: '28,18', latest: '10749,18,28' };
  const params = new URLSearchParams({ api_key: apiKey, include_adult: 'false', page: '1', language: 'en-US' });
  let path = '';
  if (term.trim()) {
    path = `/search/${mediaType}`;
    params.set('query', term.trim());
    params.set('include_adult', 'false');
  } else {
    path = `/discover/${mediaType}`;
    params.set('sort_by', 'popularity.desc');
    if (isTV) {
      params.set('with_original_language', lane === 'cdrama' ? 'zh' : 'ko');
      params.set('with_genres', '18');
      params.set('first_air_date.gte', '2024-01-01');
      params.set('first_air_date.lte', '2026-12-31');
    } else {
      params.set('primary_release_date.gte', '2024-01-01');
      params.set('primary_release_date.lte', '2026-12-31');
      if (genreByLane[lane]) params.set('with_genres', genreByLane[lane]);
      if (lane === 'hollywood') params.set('region', 'US');
    }
  }
  const payload = await fetchJson<{ results?: TMDBResult[] }>(`https://api.themoviedb.org/3${path}?${params.toString()}`);
  const results = (payload.results ?? []).slice(0, PAGE_SIZE);
  const mapped = await Promise.all(results.map(async (result) => {
    let trailerKey: string | null = null;
    try {
      const videos = await fetchJson<{ results?: Array<{ key: string; site: string; type: string; official?: boolean }> }>(
        `https://api.themoviedb.org/3/${mediaType}/${result.id}/videos?api_key=${encodeURIComponent(apiKey)}`,
      );
      const trailer = (videos.results ?? []).find((video) => video.site === 'YouTube' && video.type === 'Trailer' && video.official)
        ?? (videos.results ?? []).find((video) => video.site === 'YouTube' && video.type === 'Trailer');
      trailerKey = trailer?.key ?? null;
    } catch { /* metadata can still be useful */ }
    const date = result.release_date ?? result.first_air_date;
    return {
      id: `tmdb:${mediaType}:${result.id}`,
      source: 'tmdb' as const,
      kind: (isTV ? 'drama' : 'movie') as CatalogItem['kind'],
      title: result.title ?? result.name ?? 'Untitled',
      year: date ? Number.parseInt(date.slice(0, 4), 10) : null,
      poster: result.poster_path ? `https://image.tmdb.org/t/p/w500${result.poster_path}` : null,
      backdrop: result.backdrop_path ? `https://image.tmdb.org/t/p/w780${result.backdrop_path}` : null,
      overview: summarise(result.overview ?? '', 320),
      rating: result.vote_average ? Number(result.vote_average.toFixed(1)) : null,
      episodes: null,
      format: isTV ? 'TV' : 'Movie',
      playUrl: trailerKey ? `https://www.youtube.com/watch?v=${trailerKey}` : null,
      archiveId: null,
      externalUrl: `https://www.themoviedb.org/${mediaType}/${result.id}`,
      genre: (result.genre_ids ?? []).map((id) => TMDB_GENRES[id] ?? 'Other'),
      country: result.origin_country?.[0] ?? null,
      language: result.original_language ?? null,
      status: null,
      runtime: null,
      container: null,
      trailerOnly: Boolean(trailerKey),
    };
  }));
  // Browse feeds only show titles that actually play in-app; a specific
  // search keeps metadata-only results too.
  return term.trim() ? mapped : mapped.filter((item) => item.playUrl);
}

// -------------------------------------------------------------- Wikidata --
// Keyless modern-film database: 2024–2026 films with a trailer video ID on
// Wikidata (usually the studio-uploaded YouTube trailer). Genre-filtered
// per lane; posters come from the film's Commons image where available.

interface WikidataBinding {
  film?: { value?: string };
  filmLabel?: { value?: string };
  date?: { value?: string };
  vid?: { value?: string };
  img?: { value?: string };
  desc?: { value?: string };
  genres?: { value?: string };
}

function normalizeTrailerId(raw: string): string | null {
  const watch = raw.match(/[?&]v=([\w-]{11})/) ?? raw.match(/youtu\.be\/([\w-]{11})/) ?? raw.match(/embed\/([\w-]{11})/);
  if (watch) return watch[1];
  return /^[\w-]{11}$/.test(raw.trim()) ? raw.trim() : null;
}

async function searchWikidata(term: string, lane: string): Promise<CatalogItem[]> {
  const genreRegex = ({ romance: 'romance|romantic', action: 'action', betrayal: 'thriller|mystery|crime' } as Record<string, string>)[lane];
  const genrePattern = genreRegex
    ? `?film wdt:P136 ?matchGenre. ?matchGenre rdfs:label ?matchLabel. FILTER(LANG(?matchLabel) = "en" && REGEX(LCASE(STR(?matchLabel)), "${genreRegex}"))`
    : '';
  // Descriptions and genre lists are the expensive part of this query. The
  // Latest lane skips them (cards show title/year/poster), the genre lanes pay
  // a little more for richer chips and overviews.
  const withGenres = Boolean(genreRegex);
  const genresProj = withGenres
    ? '(GROUP_CONCAT(DISTINCT ?genreLabel; separator="|") AS ?genres)'
    : '("" AS ?genres)';
  const selectParts = ['?film', '?filmLabel', '?date', '?vid', '?img', '?sitelinks'];
  if (lane !== 'latest') selectParts.push('?desc');
  selectParts.push(genresProj);
  const select = `${withGenres ? 'SELECT' : 'SELECT DISTINCT'} ${selectParts.join(' ')}`;
  const genreJoin = withGenres
    ? 'OPTIONAL { ?film wdt:P136 ?genre. ?genre rdfs:label ?genreLabel. FILTER(LANG(?genreLabel) = "en") }'
    : '';
  const descJoin = lane === 'latest' ? '' : 'OPTIONAL { ?film schema:description ?desc. FILTER(LANG(?desc) = "en") }';
  const groupBy = withGenres
    ? `GROUP BY ?film ?filmLabel ?date ?vid ?img ?sitelinks${lane === 'latest' ? '' : ' ?desc'}`
    : '';
  const rowLimit = lane === 'latest' ? 300 : 120;
  const sparql = `${select} WHERE {
    ?film wdt:P31 wd:Q11424;
          wdt:P577 ?date;
          wdt:P1651 ?vid;
          wikibase:sitelinks ?sitelinks.
    FILTER(?date >= "2024-01-01T00:00:00Z"^^xsd:dateTime && ?date < "2027-01-01T00:00:00Z"^^xsd:dateTime)
    # A 2025 re-release is not a 2025 film: skip anything already published earlier.
    FILTER NOT EXISTS { ?film wdt:P577 ?firstDate. FILTER(?firstDate < "2024-01-01T00:00:00Z"^^xsd:dateTime) }
    ${genrePattern}
    ${genreJoin}
    ${descJoin}
    OPTIONAL { ?film wdt:P18 ?img }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en" }
  } ${groupBy} ORDER BY DESC(?sitelinks) LIMIT ${rowLimit}`;
  const payload = await fetchJson<{ results?: { bindings?: WikidataBinding[] } }>(
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`,
    { headers: { accept: 'application/sparql-results+json' }, timeoutMs: 30000 },
  );
  const genreFilter: Record<string, RegExp> = {
    romance: /romance|romantic|love/i,
    action: /action/i,
    betrayal: /thriller|mystery|crime|horror/i,
  };
  const wanted = genreFilter[lane];
  const needle = term.trim().toLowerCase();
  const seen = new Set<string>();
  const items: CatalogItem[] = [];
  for (const binding of payload.results?.bindings ?? []) {
    const label = binding.filmLabel?.value ?? '';
    const qid = (binding.film?.value ?? '').split('/').pop() ?? '';
    const trailerId = binding.vid?.value ? normalizeTrailerId(binding.vid.value) : null;
    if (!qid || !trailerId || !label || /^Q\d+$/.test(label) || seen.has(qid)) continue;
    const genres = (binding.genres?.value ?? '').split('|').map((g) => g.trim()).filter(Boolean);
    if (wanted && !wanted.test(genres.join(' '))) continue;
    if (needle && !label.toLowerCase().includes(needle)) continue;
    seen.add(qid);
    const img = binding.img?.value ?? '';
    const fileName = img.includes('/wiki/File:') ? img.split('/wiki/File:')[1] : null;
    const year = binding.date?.value ? Number.parseInt(binding.date.value.slice(0, 4), 10) : null;
    items.push({
      id: `wikidata:${qid}`,
      source: 'wikidata',
      kind: 'movie',
      title: label,
      year: Number.isFinite(year) ? year : null,
      poster: fileName
        ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fileName)}?width=480`
        : `https://i.ytimg.com/vi/${trailerId}/hqdefault.jpg`,
      backdrop: null,
      overview: summarise(binding.desc?.value ?? '', 320),
      rating: null,
      episodes: null,
      format: 'Trailer',
      playUrl: `https://www.youtube.com/watch?v=${trailerId}`,
      archiveId: null,
      externalUrl: binding.film?.value ?? null,
      genre: genres.slice(0, 4),
      country: null,
      language: null,
      status: null,
      runtime: null,
      container: null,
      trailerOnly: true,
    });
    if (items.length >= PAGE_SIZE) break;
  }
  return items;
}

// ------------------------------------------------------------- episodes ---

interface EpisodeItem {
  season: number | null;
  number: number | null;
  title: string;
  airdate: string | null;
  runtime: number | null;
  summary: string;
  url: string | null;
  site: string | null;
}

async function fetchEpisodes(source: string, id: number): Promise<EpisodeItem[]> {
  if (source === 'tvmaze') {
    const rows = await fetchJson<Array<Record<string, unknown>>>(`https://api.tvmaze.com/shows/${id}/episodes`);
    return rows.map((row) => ({
      season: typeof row.season === 'number' ? row.season : null,
      number: typeof row.number === 'number' ? row.number : null,
      title: String(row.name ?? `Episode ${row.number ?? ''}`),
      airdate: typeof row.airdate === 'string' && row.airdate ? row.airdate : null,
      runtime: typeof row.runtime === 'number' ? row.runtime : null,
      summary: summarise(typeof row.summary === 'string' ? row.summary : '', 220),
      url: typeof row.url === 'string' ? row.url : null,
      site: 'TVMaze',
    }));
  }
  if (source === 'anilist') {
    const payload = await fetchJson<AniListResponse & { data?: { Media?: { streamingEpisodes?: Array<{ title?: string; url?: string; site?: string }> } } }>(
      'https://graphql.anilist.co',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          query: `query ($id:Int) { Media(id:$id,type:ANIME) { streamingEpisodes { title url site } } }`,
          variables: { id },
        }),
      },
    );
    return (payload.data?.Media?.streamingEpisodes ?? []).map((ep, i) => ({
      season: 1,
      number: i + 1,
      title: ep.title ?? `Episode ${i + 1}`,
      airdate: null,
      runtime: null,
      summary: '',
      url: ep.url ?? null,
      site: ep.site ?? null,
    }));
  }
  if (source === 'kitsu') {
    const payload = await fetchJson<{ data?: Array<{ attributes?: Record<string, unknown> }> }>(
      `https://kitsu.io/api/edge/anime/${id}/episodes?page%5Blimit%5D=100&sort=number`,
    );
    return (payload.data ?? []).map((row) => {
      const a = row.attributes ?? {};
      const titles = (a.titles ?? {}) as Record<string, string | undefined>;
      return {
        season: typeof a.seasonNumber === 'number' ? a.seasonNumber : 1,
        number: typeof a.number === 'number' ? a.number : null,
        title: String(titles.en ?? a.canonicalTitle ?? `Episode ${a.number ?? ''}`),
        airdate: typeof a.airdate === 'string' ? a.airdate : null,
        runtime: typeof a.length === 'number' ? a.length : null,
        summary: summarise(typeof a.synopsis === 'string' ? a.synopsis : '', 220),
        url: null,
        site: 'Kitsu',
      };
    });
  }
  if (source === 'tmdb') {
    const apiKey = process.env.TMDB_API_KEY;
    if (!apiKey) return [];
    const detail = await fetchJson<{ seasons?: Array<{ season_number: number }> }>(
      `https://api.themoviedb.org/3/tv/${id}?api_key=${encodeURIComponent(apiKey)}`,
    );
    const seasonNumbers = (detail.seasons ?? []).map((s) => s.season_number).filter((n) => n > 0).slice(0, 12);
    const perSeason = await Promise.allSettled(seasonNumbers.map((n) =>
      fetchJson<{ episodes?: Array<Record<string, unknown>> }>(
        `https://api.themoviedb.org/3/tv/${id}/season/${n}?api_key=${encodeURIComponent(apiKey)}`,
      ),
    ));
    const episodes: EpisodeItem[] = [];
    perSeason.forEach((result, seasonIndex) => {
      if (result.status !== 'fulfilled') return;
      for (const ep of result.value.episodes ?? []) {
        episodes.push({
          season: seasonNumbers[seasonIndex],
          number: typeof ep.episode_number === 'number' ? ep.episode_number : null,
          title: String(ep.name ?? `Episode ${ep.episode_number ?? ''}`),
          airdate: typeof ep.air_date === 'string' && ep.air_date ? ep.air_date : null,
          runtime: typeof ep.runtime === 'number' ? ep.runtime : null,
          summary: summarise(typeof ep.overview === 'string' ? ep.overview : '', 220),
          url: null,
          site: 'TMDB',
        });
      }
    });
    return episodes;
  }
  return [];
}

async function searchYouTubeTrailers(term: string, lane: string): Promise<CatalogItem[]> {
  const query = term.trim() || ({ latest: 'official trailer 2025 romance drama', romance: 'romance official trailer', action: 'action official trailer', betrayal: 'thriller official trailer', hollywood: 'official trailer 2025' } as Record<string, string>)[lane] || 'official trailer';
  const hits = await searchYouTube(query, PAGE_SIZE);
  return hits.map<CatalogItem>((hit) => ({
    id: `youtube:${hit.videoId}`,
    source: 'youtube',
    kind: 'movie',
    title: hit.title || 'Trailer',
    year: null,
    poster: hit.thumb ?? null,
    backdrop: null,
    overview: hit.channel ? `YouTube · ${hit.channel}` : 'YouTube',
    rating: null,
    episodes: null,
    format: 'Trailer',
    playUrl: `https://www.youtube.com/watch?v=${hit.videoId}`,
    archiveId: null,
    externalUrl: `https://www.youtube.com/watch?v=${hit.videoId}`,
    genre: lane === 'romance' ? ['Romance'] : lane === 'action' ? ['Action'] : lane === 'betrayal' ? ['Thriller'] : [],
    country: null,
    language: null,
    status: null,
    runtime: null,
    container: null,
    trailerOnly: true,
  }));
}

function dedupeItems(items: CatalogItem[]): CatalogItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${dedupeKey(item.title)}:${item.year ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function loadCatalogItems(kind: CatalogKind, lane: string, query: string): Promise<{ items: CatalogItem[]; source: CatalogResponse['source'] }> {
  // Browse feeds show items that can actually be used: a real trailer link or
  // an anime/movie that is not trailer-only.
  const isWatchable = (item: CatalogItem) => Boolean(item.playUrl) || !item.trailerOnly;
  if (kind === 'anime') {
    // Real, full-length anime on the archive (public-domain / CC uploads) so
    // the anime room is not trailer-only. Merged after the AniList metadata.
    const openAnime = searchArchive(query || lane, lane, 'anime')
      .then((items) => items.filter((item) => Boolean(item.archiveId)))
      .catch(() => [] as CatalogItem[]);
    try {
      const items = await searchAniList(query, lane);
      const playable = query.trim() ? items : items.filter(isWatchable);
      const open = (await openAnime).slice(0, 6);
      if (playable.length || open.length) {
        return {
          items: dedupeItems([...playable, ...open]),
          source: open.length && playable.length ? 'mixed' : open.length ? 'archive' : 'anilist',
        };
      }
    } catch (error) {
      console.error('[catalog] AniList unavailable, falling back to Kitsu', error);
    }
    const kitsu = await searchKitsu(query);
    const open = await openAnime;
    return {
      items: dedupeItems([...(query.trim() ? kitsu : kitsu.filter(isWatchable)), ...open]),
      source: open.length ? 'mixed' : 'kitsu',
    };
  }

  if (lane === 'kdrama' || lane === 'cdrama') {
    const tmdbKey = process.env.TMDB_API_KEY;
    if (tmdbKey) {
      try {
        const items = await searchTMDB(query, lane, tmdbKey);
        if (items.length) return { items, source: 'tmdb' };
      } catch { /* fall through to TVMaze */ }
    }
    return { items: await searchTVMaze(query, lane), source: 'tvmaze' };
  }

  if (kind === 'drama') {
    return { items: await searchTVMaze(query, 'kdrama'), source: 'tvmaze' };
  }

  if (lane === 'latest' || lane === 'hollywood') {
    // Prefer real, playable catalogue entries (public-domain films from the
    // Internet Archive) over trailer-only metadata cards (Wikidata/TMDB only
    // expose the official trailer video).
    const settled = await Promise.allSettled([
      searchCommons(query, lane),
      searchArchive(query, lane === 'latest' ? 'romance' : lane),
    ]);
    const commons = settled[0].status === 'fulfilled' ? settled[0].value : [];
    const archive = settled[1].status === 'fulfilled' ? settled[1].value : [];
    // The open catalogues are rich in public-domain classics. They belong in the
    // classics lane, never in Latest - a 1955 B-movie under "Latest 2024-26"
    // reads as a broken product. Only current titles may pass here.
    const minYear = MIN_YEAR;
    const openItems = dedupeItems([...commons, ...archive])
      .filter((item) => item.year != null && item.year >= minYear)
      .sort((a, b) => Number(Boolean(b.playUrl)) - Number(Boolean(a.playUrl)))
      .slice(0, PAGE_SIZE);
    if (openItems.length) {
      return {
        items: openItems,
        source: openItems.some((item) => item.source === 'commons') && openItems.some((item) => item.source === 'archive')
          ? 'mixed'
          : (openItems[0]?.source ?? 'archive'),
      };
    }
    // The fresh window can be thin (or the archive can hiccup). With a TMDB
    // key, modern titles (with trailers + official watch-party pages) beat a
    // 1955 B-movie in the Latest/Hollywood lanes.
    const tmdbKey = process.env.TMDB_API_KEY;
    if (tmdbKey) {
      try {
        const items = await searchTMDB(query, lane, tmdbKey);
        if (items.length) return { items, source: 'tmdb' };
      } catch { /* fall through to open catalogues */ }
    }
    // A full, playable film is still a better date night than nothing - but
    // only if it is a current one.
    try {
      const fullFilms = modernOnly(await searchArchive(query, 'classics'));
      if (fullFilms.length) return { items: fullFilms, source: 'archive' };
    } catch { /* fall through to metadata sources */ }
    try {
      const wiki = await searchWikidata(query, lane);
      if (wiki.length) return { items: wiki, source: 'wikidata' };
    } catch { /* fall through to open catalogues */ }
    try {
      const yt = await searchYouTubeTrailers(query, lane);
      if (yt.length) return { items: yt, source: 'youtube' };
    } catch (error) {
      console.error('[catalog] YouTube fallback failed', error);
    }
    return { items: [], source: 'archive' };
  }

  if (lane === 'open') {
    const settled = await Promise.allSettled([searchCommons(query, lane), searchArchive(query, lane)]);
    const commons = settled[0].status === 'fulfilled' ? settled[0].value : [];
    const archive = settled[1].status === 'fulfilled' ? settled[1].value : [];
    return { items: dedupeItems([...commons, ...archive]).slice(0, PAGE_SIZE), source: 'mixed' };
  }

  // For movies, prefer playable entries (the open archive) over trailer-only
  // metadata cards (Wikidata only exposes official trailers).
  const archiveItems = modernOnly(await searchArchive(query, lane));
  if (archiveItems.length) return { items: archiveItems, source: 'archive' };
  try {
    const wiki = await searchWikidata(query, lane);
    if (wiki.length) return { items: wiki, source: 'wikidata' };
  } catch { /* fall through */ }
  return { items: [], source: 'archive' };
}

// ---------------------------------------------------------------- route -----

/** Oldest year shown in the catalogue: only current titles. */
const MIN_YEAR = 2023;

/** Best-effort year: the explicit field, else a 4-digit year in the title. */
function itemYear(item: { year?: number | null; title?: string }): number | null {
  if (item.year != null) return item.year;
  const match = String(item.title ?? '').match(/\b(19\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

/** Drops anything known to be older than MIN_YEAR (unknown years stay, except
 *  open archives, which are overwhelmingly old films without year metadata). */
function modernOnly<T extends { year?: number | null; title?: string; source?: string }>(items: T[]): T[] {
  return items.filter((item) => {
    const year = itemYear(item);
    if (year == null) return item.source !== 'archive' && item.source !== 'commons';
    return year >= MIN_YEAR;
  });
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const rawKind = params.get('kind');
  const kind: CatalogKind = rawKind === 'anime' ? 'anime' : rawKind === 'drama' ? 'drama' : 'movie';
  const lane = (params.get('lane') ?? '').trim().slice(0, 40) || (kind === 'anime' ? 'latest' : 'latest');
  const query = (params.get('q') ?? '').trim().slice(0, 80);
  const resolveId = (params.get('resolve') ?? '').trim();

  // Playback resolution for archive.org items (the file name is not in search).
  if (resolveId) {
    const cacheKey = `resolve:${resolveId}`;
    const cached = cacheGet<{ url: string; title: string }>(cacheKey);
    if (cached) return NextResponse.json({ ok: true, ...cached });

    if (!/^[A-Za-z0-9._-]{1,120}$/.test(resolveId)) {
      return NextResponse.json({ ok: false, error: 'Invalid media id.' }, { status: 400 });
    }
    try {
      const resolved = await resolveArchive(resolveId);
      if (!resolved) {
        return NextResponse.json(
          { ok: false, error: 'This title has no playable video file.' },
          { status: 404 },
        );
      }
      cacheSet(cacheKey, resolved);
      return NextResponse.json({ ok: true, ...resolved });
    } catch (error) {
      console.error('[catalog] resolve failed', error);
      return NextResponse.json(
        { ok: false, error: 'Could not reach the media archive. Try again in a moment.' },
        { status: 502 },
      );
    }
  }

  const episodesParam = (params.get('episodes') ?? '').trim();
  if (episodesParam) {
    const [src, idStr] = episodesParam.split(':');
    const numericId = Number.parseInt(idStr ?? '', 10);
    if (!['tvmaze', 'anilist', 'kitsu', 'tmdb'].includes(src ?? '') || !Number.isFinite(numericId)) {
      return NextResponse.json({ ok: false, error: 'Invalid episodes id.' }, { status: 400 });
    }
    const cacheKey = `episodes:${episodesParam}`;
    const cached = cacheGet<{ ok: boolean; episodes: EpisodeItem[] }>(cacheKey);
    if (cached) return NextResponse.json(cached);
    try {
      const episodes = await fetchEpisodes(src, numericId);
      const payload = { ok: true, episodes };
      cacheSet(cacheKey, payload);
      return NextResponse.json(payload);
    } catch (error) {
      console.error('[catalog] episodes failed', error);
      return NextResponse.json({ ok: false, episodes: [], error: 'Could not load episodes right now.' }, { status: 502 });
    }
  }

  const cacheKey = `list:${kind}:${lane}:${query.toLowerCase()}`;
  // Peek first: cacheGet() deletes expired entries, which would make the stale
  // branch below unreachable.
  const peeked = cachePeek<CatalogResponse>(cacheKey);
  if (peeked && peeked.age <= CACHE_TTL_MS) {
    return NextResponse.json({ ...peeked.value, items: modernOnly(peeked.value.items) });
  }

  // Stale-while-revalidate. Live catalogues (especially Wikidata's Latest
  // query) can take a while on a cold cache; serve the previous list
  // instantly and refresh it in the background instead of showing a spinner.
  if (peeked && peeked.age < 24 * 60 * 60 * 1000) {
    void loadCatalogItems(kind, lane, query)
      .then(({ items, source }) => {
        cacheSet(cacheKey, {
          ok: true,
          source,
          kind,
          lane,
          items: modernOnly(items),
          browsing: query.length === 0,
        } satisfies CatalogResponse);
      })
      .catch(() => undefined);
    return NextResponse.json({ ...peeked.value, items: modernOnly(peeked.value.items) });
  }

  try {
    const { items, source } = await loadCatalogItems(kind, lane, query);
    const payload: CatalogResponse = {
      ok: true,
      source,
      kind,
      lane,
      items: modernOnly(items),
      browsing: query.length === 0,
    };
    cacheSet(cacheKey, payload);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('[catalog] search failed', error);
    return NextResponse.json(
      {
        ok: false,
        source: kind === 'anime' ? 'kitsu' : 'archive',
        kind,
        lane,
        items: [],
        browsing: query.length === 0,
        error: 'The catalog is taking a nap. Check your connection and try again.',
      } satisfies CatalogResponse,
      { status: 502 },
    );
  }
}


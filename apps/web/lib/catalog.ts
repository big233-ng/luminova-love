/**
 * Shared shapes for the media catalog (web client + route handler).
 * Keep this file free of server-only imports so components can use it.
 */

export type CatalogKind = 'movie' | 'anime' | 'drama';
export type CatalogSource = 'archive' | 'kitsu' | 'anilist' | 'tvmaze' | 'commons' | 'tmdb' | 'wikidata' | 'youtube';

export interface CatalogItem {
  id: string;
  source: CatalogSource;
  kind: CatalogKind;
  title: string;
  year: number | null;
  poster: string | null;
  backdrop: string | null;
  overview: string;
  /** 0–10, already normalised. */
  rating: number | null;
  episodes: number | null;
  /** Movie / TV / OVA / special… */
  format: string | null;
  /** Ready-to-play URL (trailer or direct file). */
  playUrl: string | null;
  /** Archive.org identifier — the real file is resolved on demand. */
  archiveId: string | null;
  externalUrl: string | null;
  genre: string[];
  country: string | null;
  language: string | null;
  status: string | null;
  runtime: number | null;
  container: string | null;
  trailerOnly: boolean;
}

export interface CatalogResponse {
  ok: boolean;
  source: CatalogSource | 'mixed';
  kind: CatalogKind;
  lane?: string;
  items: CatalogItem[];
  /** True when the list is a curated/browse feed instead of a search. */
  browsing: boolean;
  error?: string;
}

export interface CatalogLane {
  id: string;
  label: string;
  query: string;
}

export const MOVIE_LANES: CatalogLane[] = [
  { id: 'latest', label: 'Latest 2024-26', query: '' },
  { id: 'romance', label: 'Romance', query: 'romance love' },
  { id: 'action', label: 'Action', query: 'action adventure' },
  { id: 'betrayal', label: 'Betrayal & thriller', query: 'betrayal thriller mystery drama' },
  { id: 'hollywood', label: 'Hollywood & world', query: 'hollywood action adventure drama' },
  { id: 'kdrama', label: 'K-Drama', query: '' },
  { id: 'cdrama', label: 'C-Drama', query: '' },
  { id: 'animation', label: 'Animation', query: 'animation cartoons' },
  { id: 'noir', label: 'Film noir', query: 'film noir mystery detective' },
  { id: 'scifi', label: 'Sci-fi & horror', query: 'science fiction horror' },
  { id: 'docs', label: 'Documentaries', query: 'documentary' },
  { id: 'world', label: 'World cinema', query: 'italian french german russian film' },
  { id: 'classics', label: 'Full classics', query: 'classic romance comedy drama' },
  { id: 'open', label: 'Open films', query: 'short film romance drama' },
];

export const ANIME_LANES: CatalogLane[] = [
  { id: 'latest', label: 'Latest 2024–26', query: '' },
  { id: 'romance', label: 'Romance', query: 'romance' },
  { id: 'action', label: 'Action', query: 'action' },
  { id: 'betrayal', label: 'Drama & mystery', query: 'drama mystery thriller' },
  { id: 'slice', label: 'Slice of life', query: 'slice of life' },
  { id: 'fantasy', label: 'Fantasy & isekai', query: 'fantasy' },
  { id: 'comedy', label: 'Comedy', query: 'comedy' },
  { id: 'music', label: 'Music & idols', query: 'music' },
  { id: 'scifi', label: 'Sci-fi & mecha', query: 'sci-fi' },
];

/** Backwards-friendly quick searches (used as plain terms). */
export const MOVIE_QUICK_SEARCHES = MOVIE_LANES.map((lane) => lane.query || lane.label.toLowerCase());
export const ANIME_QUICK_SEARCHES = ANIME_LANES.map((lane) => lane.query || lane.label.toLowerCase());

export function formatRuntime(item: Pick<CatalogItem, 'kind' | 'format' | 'episodes' | 'year' | 'runtime' | 'trailerOnly'>): string {
  const bits: string[] = [];
  if (item.year) bits.push(String(item.year));
  if (item.trailerOnly) bits.push('trailer');
  if (item.runtime) bits.push(`${item.runtime} min`);
  if (item.kind === 'anime' || item.kind === 'drama') {
    if (item.format) bits.push(item.format === 'TV' ? 'series' : item.format.toLowerCase());
    if (item.episodes) bits.push(`${item.episodes} eps`);
  } else if (!item.runtime) {
    bits.push('feature film');
  }
  return bits.join(' · ');
}

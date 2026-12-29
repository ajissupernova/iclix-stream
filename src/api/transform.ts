import type { ImageAsset } from "./tmdbTypes";
import { pickTitleLogo } from "../utils/artwork";
import { preferredTitle } from "../utils/title";

export interface MediaItem {
  id: number;
  mediaType: "movie" | "tv";
  title: string;
  date: string;
  voteAverage: number;
  voteCount: number;
  popularity: number;
  posterPath: string | null;
  backdropPath: string | null;
  titleLogo: ImageAsset | null;
  titleLogoResolved: boolean;
}

interface MovieLike {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  original_language?: string;
  genre_ids?: number[];
  genres?: Array<{ id: number }>;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  images?: { logos?: ImageAsset[] };
}

export function toMediaItem(item: MovieLike, mediaType: "movie" | "tv"): MediaItem {
  return {
    id: item.id,
    mediaType,
    title: preferredTitle(
      item.title || item.name || "",
      item.original_title || item.original_name || "",
      item.original_language,
    ),
    date: item.release_date || item.first_air_date || "",
    voteAverage: item.vote_average ?? 0,
    voteCount: item.vote_count ?? 0,
    popularity: item.popularity ?? 0,
    posterPath: item.poster_path ?? null,
    backdropPath: item.backdrop_path ?? null,
    titleLogo: pickTitleLogo(item.images?.logos),
    titleLogoResolved: Boolean(item.images),
  };
}

export function pageToItems<T extends MovieLike>(
  page: { results: T[] } | null | undefined,
  mediaType: "movie" | "tv",
  limit = 15,
): MediaItem[] | null {
  if (!page) return null;
  return page.results
    .filter((item) => !isExcludedTitle(item))
    .slice(0, limit)
    .map((item) => toMediaItem(item, mediaType));
}

// Documentary (99), News (10763), Reality (10764), and Talk (10767).
const EXCLUDED_GENRE_IDS = new Set([99, 10763, 10764, 10767]);

export function isExcludedGenre(genreId: number): boolean {
  return EXCLUDED_GENRE_IDS.has(genreId);
}

export function isExcludedTitle(item: { genre_ids?: number[]; genres?: Array<{ id: number }> }): boolean {
  return (
    (item.genre_ids ?? []).some(isExcludedGenre) ||
    (item.genres ?? []).some((genre) => isExcludedGenre(genre.id))
  );
}

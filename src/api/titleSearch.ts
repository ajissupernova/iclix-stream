import type { ApiResult } from "./client";
import { api } from "./endpoints";
import { pageToItems, toMediaItem, type MediaItem } from "./transform";
import type { TmdbPage } from "./tmdbTypes";
import type { SortOption } from "./endpoints";
import {
  buildSearchCandidate,
  compactSearchText,
  isRecognizedCandidate,
  meaningfulQueryTokens,
  normalizeSearchText,
  prefixQueries,
  queryTokens,
  rankSearchCandidates,
  scoreSearchCandidate,
  type SearchCandidate,
  type SearchRaw,
} from "../utils/searchRank";

export type TitleSearchResult = ApiResult<MediaItem[]>;

export interface TitleSearchFilters {
  mediaType: "all" | "movie" | "tv";
  genre: string;
  yearFrom: string;
  yearTo: string;
  rating: string;
  sort: SortOption;
  language: string;
}

const GENRE_IDS: Record<string, { movie?: number; tv?: number }> = {
  Action: { movie: 28, tv: 10759 },
  Adventure: { movie: 12, tv: 10759 },
  Animation: { movie: 16, tv: 16 },
  Comedy: { movie: 35, tv: 35 },
  Crime: { movie: 80, tv: 80 },
  Documentary: { movie: 99, tv: 99 },
  Drama: { movie: 18, tv: 18 },
  Fantasy: { movie: 14, tv: 10765 },
  Horror: { movie: 27 },
  Mystery: { movie: 9648, tv: 9648 },
  Romance: { movie: 10749 },
  "Science Fiction": { movie: 878, tv: 10765 },
  Thriller: { movie: 53 },
};

const MAX_RESULTS = 20;
const CONFIDENT_SCORE = 570;
const SATISFIED_SCORE = 500;
const MIN_FALLBACK_SCORE = 400;
const DEEP_FALLBACK_SCORE = 300;
const POOL_TTL_MS = 5 * 60_000;
const TOKEN_PREFIX_LIMIT = 6;

function abortedResult(): TitleSearchResult {
  return { ok: false, status: 0, code: "ABORTED", message: "The request was cancelled." };
}

async function searchCandidates(
  query: string,
  signal?: AbortSignal,
): Promise<SearchCandidate[] | null> {
  const result = await api.search(query, "multi", 1, signal);
  if (!result.ok) return null;
  const candidates: SearchCandidate[] = [];
  for (const raw of result.data.results) {
    const candidate = buildSearchCandidate(raw);
    if (candidate) candidates.push(candidate);
  }
  return candidates;
}

function addCandidates(
  target: Map<string, SearchCandidate>,
  candidates: SearchCandidate[] | null,
): void {
  if (!candidates) return;
  for (const candidate of candidates) {
    if (!target.has(candidate.key)) target.set(candidate.key, candidate);
  }
}

async function listCandidates<T extends SearchRaw>(
  request: Promise<ApiResult<TmdbPage<T>>>,
  mediaType: "movie" | "tv",
): Promise<SearchCandidate[]> {
  const result = await request;
  if (!result.ok) return [];
  const candidates: SearchCandidate[] = [];
  for (const raw of result.data.results) {
    const candidate = buildSearchCandidate(raw, mediaType);
    if (candidate) candidates.push(candidate);
  }
  return candidates;
}

let poolCache: { at: number; items: SearchCandidate[] } | null = null;
let poolRequest: Promise<SearchCandidate[]> | null = null;

function loadSearchPool(): Promise<SearchCandidate[]> {
  if (poolCache && Date.now() - poolCache.at < POOL_TTL_MS) {
    return Promise.resolve(poolCache.items);
  }
  if (poolRequest) return poolRequest;
  poolRequest = Promise.all([
    listCandidates(api.discoverMovies({ page: 1, sort: "vote_count.desc" }), "movie"),
    listCandidates(api.discoverTv({ page: 1, sort: "vote_count.desc" }), "tv"),
    listCandidates(api.trendingMovies(), "movie"),
    listCandidates(api.trendingTv(), "tv"),
    listCandidates(api.popularMovies(), "movie"),
    listCandidates(api.popularTv(), "tv"),
    listCandidates(api.topRatedMovies(), "movie"),
    listCandidates(api.topRatedTv(), "tv"),
  ])
    .then((groups) => {
      const pool = new Map<string, SearchCandidate>();
      for (const group of groups) addCandidates(pool, group);
      const items = [...pool.values()];
      if (items.length > 0) poolCache = { at: Date.now(), items };
      return items;
    })
    .finally(() => {
      poolRequest = null;
    });
  return poolRequest;
}

export async function searchTitles(query: string, signal?: AbortSignal): Promise<TitleSearchResult> {
  const trimmed = query.trim();
  if (!trimmed) return { ok: true, data: [] };
  const queryNorm = normalizeSearchText(trimmed);
  if (!queryNorm) {
    const direct = await api.search(trimmed, "multi", 1, signal);
    if (!direct.ok) return direct;
    const items: MediaItem[] = [];
    const seen = new Set<string>();
    for (const raw of direct.data.results) {
      const candidate = buildSearchCandidate(raw);
      if (!candidate || seen.has(candidate.key)) continue;
      seen.add(candidate.key);
      items.push(candidate.item);
      if (items.length === MAX_RESULTS) break;
    }
    return { ok: true, data: items };
  }

  const direct = await api.search(trimmed, "multi", 1, signal);
  if (!direct.ok) return direct;

  const directMap = new Map<string, SearchCandidate>();
  for (const raw of direct.data.results) {
    const candidate = buildSearchCandidate(raw);
    if (candidate && !directMap.has(candidate.key)) directMap.set(candidate.key, candidate);
  }

  const discovered = new Map<string, SearchCandidate>();
  const toItems = (candidates: SearchCandidate[]) => candidates.map((candidate) => candidate.item);
  const mergedRanked = () => {
    const combined = new Map(directMap);
    for (const candidate of discovered.values()) {
      if (
        !combined.has(candidate.key) &&
        scoreSearchCandidate(candidate, queryNorm) >= MIN_FALLBACK_SCORE
      ) {
        combined.set(candidate.key, candidate);
      }
    }
    return rankSearchCandidates(combined.values(), queryNorm, { limit: MAX_RESULTS });
  };
  const hasRecognizedMatch = (candidates: SearchCandidate[], threshold: number) =>
    candidates.some(
      (candidate) =>
        scoreSearchCandidate(candidate, queryNorm) >= threshold && isRecognizedCandidate(candidate),
    );

  let ranked = rankSearchCandidates(directMap.values(), queryNorm, { limit: MAX_RESULTS });
  if (
    hasRecognizedMatch(ranked, CONFIDENT_SCORE) ||
    compactSearchText(queryNorm).length < 4
  ) {
    return { ok: true, data: toItems(ranked) };
  }

  if (signal?.aborted) return abortedResult();

  const tokens = queryTokens(queryNorm);
  const meaningful = meaningfulQueryTokens(queryNorm);
  const multiWord = tokens.length > 1;

  if (multiWord && meaningful.length > 0) {
    const groups = await Promise.all(
      meaningful.slice(0, 3).map((token) => searchCandidates(token, signal)),
    );
    for (const group of groups) addCandidates(discovered, group);
    ranked = mergedRanked();
    if (hasRecognizedMatch(ranked, SATISFIED_SCORE)) return { ok: true, data: toItems(ranked) };
  } else if (!multiWord && tokens[0] && tokens[0].length >= 5) {
    const groups = await Promise.all(
      prefixQueries(tokens[0]).map((prefix) => searchCandidates(prefix, signal)),
    );
    for (const group of groups) addCandidates(discovered, group);
    ranked = mergedRanked();
    if (hasRecognizedMatch(ranked, SATISFIED_SCORE)) return { ok: true, data: toItems(ranked) };
  }

  if (signal?.aborted) return abortedResult();

  if (multiWord && meaningful.length > 0) {
    const prefixes: string[] = [];
    for (const token of meaningful.slice(0, 2)) prefixes.push(...prefixQueries(token));
    const unique = [...new Set(prefixes)]
      .filter((prefix) => !meaningful.includes(prefix))
      .slice(0, TOKEN_PREFIX_LIMIT);
    if (unique.length > 0) {
      const groups = await Promise.all(
        unique.map((prefix) => searchCandidates(prefix, signal)),
      );
      for (const group of groups) addCandidates(discovered, group);
      ranked = mergedRanked();
      if (hasRecognizedMatch(ranked, SATISFIED_SCORE)) return { ok: true, data: toItems(ranked) };
    }
  }

  if (signal?.aborted) return abortedResult();

  if (meaningful.length > 0) {
    const pool = await loadSearchPool();
    if (signal?.aborted) return abortedResult();
    for (const candidate of pool) {
      if (!discovered.has(candidate.key)) discovered.set(candidate.key, candidate);
    }
    ranked = mergedRanked();
    if (ranked.length === 0) {
      const combined = new Map(directMap);
      for (const candidate of pool) {
        if (!combined.has(candidate.key)) combined.set(candidate.key, candidate);
      }
      ranked = rankSearchCandidates(combined.values(), queryNorm, {
        minScore: DEEP_FALLBACK_SCORE,
        limit: MAX_RESULTS,
      });
    }
  }

  return { ok: true, data: toItems(ranked) };
}

export async function discoverTitles(
  filters: TitleSearchFilters,
  signal?: AbortSignal,
): Promise<TitleSearchResult> {
  const validYear = (value: string) => /^\d{4}$/.test(value) && Number(value) >= 1888 && Number(value) <= 2035
    ? value
    : "";
  const types = filters.mediaType === "all" ? ["movie", "tv"] as const : [filters.mediaType];
  const results = await Promise.all(types.map(async (mediaType) => {
    const genreId = filters.genre ? GENRE_IDS[filters.genre]?.[mediaType] : undefined;
    if (filters.genre && genreId === undefined) {
      return { mediaType, items: [] as MediaItem[], error: null };
    }
    const date = (year: string, end: boolean) => {
      const valid = validYear(year);
      return valid ? `${valid}-${end ? "12-31" : "01-01"}` : undefined;
    };
    const params = {
      genreIds: genreId === undefined ? undefined : [genreId],
      ratingGte: filters.rating ? Number(filters.rating) : undefined,
      dateGte: date(filters.yearFrom, false),
      dateLte: date(filters.yearTo, true),
      language: filters.language || undefined,
      sort: filters.sort,
    };
    if (mediaType === "movie") {
      const result = await api.discoverMovies(params, signal);
      if (!result.ok) return { mediaType, items: [] as MediaItem[], error: result };
      return {
        mediaType,
        items: filters.genre === "Documentary"
          ? result.data.results.slice(0, 8).map((item) => toMediaItem(item, "movie"))
          : pageToItems(result.data, "movie", 8) ?? [],
        error: null,
      };
    }
    const result = await api.discoverTv(params, signal);
    if (!result.ok) return { mediaType, items: [] as MediaItem[], error: result };
    return {
      mediaType,
      items: filters.genre === "Documentary"
        ? result.data.results.slice(0, 8).map((item) => toMediaItem(item, "tv"))
        : pageToItems(result.data, "tv", 8) ?? [],
      error: null,
    };
  }));
  if (signal?.aborted) return abortedResult();
  const failure = results.find((result) => result.error)?.error;
  if (failure) return failure;
  const items = results.flatMap((result) => result.items);
  if (filters.sort === "vote_average.desc") items.sort((a, b) => b.voteAverage - a.voteAverage);
  else if (filters.sort === "release_date.desc") items.sort((a, b) => b.date.localeCompare(a.date));
  else if (filters.sort === "release_date.asc") items.sort((a, b) => a.date.localeCompare(b.date));
  else if (filters.sort === "popularity.desc") items.sort((a, b) => b.popularity - a.popularity);
  return { ok: true, data: items };
}

export async function searchTitlesWithFilters(
  query: string,
  filters: TitleSearchFilters,
  signal?: AbortSignal,
): Promise<TitleSearchResult> {
  const base = filters.genre === "Documentary"
    ? await api.search(query.trim(), "multi", 1, signal).then((result): TitleSearchResult => {
        if (!result.ok) return result;
        return {
          ok: true,
          data: result.data.results
            .filter((item) => (item.media_type === "movie" || item.media_type === "tv") && item.genre_ids?.includes(99))
            .map((item) => toMediaItem(item, item.media_type as "movie" | "tv")),
        };
      })
    : await searchTitles(query, signal);
  if (!base.ok || signal?.aborted) return base;
  const candidates = filters.mediaType === "all"
    ? base.data
    : base.data.filter((item) => item.mediaType === filters.mediaType);
  const hasDiscoverFilters = Boolean(
    filters.genre || filters.yearFrom || filters.yearTo || filters.rating || filters.language ||
    filters.sort !== "popularity.desc",
  );
  if (!hasDiscoverFilters) return { ok: true, data: candidates };

  const discovered = await discoverTitles(filters, signal);
  if (!discovered.ok) return discovered;
  const matches = new Set(discovered.data.map((item) => `${item.mediaType}:${item.id}`));
  const filtered = candidates.filter((item) => matches.has(`${item.mediaType}:${item.id}`));
  if (filters.sort === "vote_average.desc") filtered.sort((a, b) => b.voteAverage - a.voteAverage);
  else if (filters.sort === "release_date.desc") filtered.sort((a, b) => b.date.localeCompare(a.date));
  else if (filters.sort === "release_date.asc") filtered.sort((a, b) => a.date.localeCompare(b.date));
  else if (filters.sort === "popularity.desc") filtered.sort((a, b) => b.popularity - a.popularity);
  return { ok: true, data: filtered };
}

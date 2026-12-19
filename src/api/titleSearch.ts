import type { ApiResult } from "./client";
import { api } from "./endpoints";
import type { MediaItem } from "./transform";
import type { TmdbPage } from "./tmdbTypes";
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

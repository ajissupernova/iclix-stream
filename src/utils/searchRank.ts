import type { ImageAsset } from "../api/tmdbTypes";
import { isExcludedTitle, toMediaItem, type MediaItem } from "../api/transform";

export type SearchMediaType = "movie" | "tv";

export interface SearchRaw {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  original_language?: string;
  genre_ids?: number[];
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  images?: { logos?: ImageAsset[] };
}

export interface SearchCandidate {
  key: string;
  mediaType: SearchMediaType;
  item: MediaItem;
  normalizedNames: string[];
  popularity: number;
  voteCount: number;
}

export interface RankSearchOptions {
  minScore?: number;
  limit?: number;
}

const STOP_WORDS = new Set([
  "the", "a", "an", "of", "and", "or", "in", "on", "to", "for", "with", "at", "by", "from",
]);
const UNRECOGNIZED_FACTOR = 0.7;

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function compactSearchText(value: string): string {
  return value.replace(/ /g, "");
}

export function queryTokens(queryNorm: string): string[] {
  return queryNorm.split(" ").filter(Boolean);
}

export function meaningfulQueryTokens(queryNorm: string): string[] {
  return queryTokens(queryNorm)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token))
    .sort((a, b) => b.length - a.length);
}

export function prefixQueries(token: string): string[] {
  if (token.length < 5) return [];
  const lengths = [
    ...new Set([token.length - 1, Math.max(4, Math.round(token.length * 0.6)), 4, 3]),
  ]
    .filter((length) => length >= 3 && length < token.length)
    .sort((a, b) => b - a);
  return lengths.map((length) => token.slice(0, length));
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const table = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = 0; i <= m; i += 1) table[i][0] = i;
  for (let j = 0; j <= n; j += 1) table[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      table[i][j] = Math.min(
        table[i - 1][j] + 1,
        table[i][j - 1] + 1,
        table[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        table[i][j] = Math.min(table[i][j], table[i - 2][j - 2] + 1);
      }
    }
  }
  return table[m][n];
}

function isSubsequence(needle: string, haystack: string): boolean {
  let matched = 0;
  for (let i = 0; i < haystack.length && matched < needle.length; i += 1) {
    if (haystack[i] === needle[matched]) matched += 1;
  }
  return matched === needle.length;
}

function segmentSimilarity(query: string, segment: string): number {
  if (!query || !segment) return 0;
  if (query === segment) return 1;
  if (query.length >= 2 && segment.startsWith(query)) {
    return 0.7 + 0.28 * (query.length / segment.length);
  }
  if (query.length < 3) return 0;
  if (query.length < 4 && query[0] !== segment[0]) return 0;
  let similarity = 1 - editDistance(query, segment) / Math.max(query.length, segment.length);
  if (query.length >= 4 && segment.length >= query.length && isSubsequence(query, segment)) {
    similarity = Math.max(similarity, 0.55 + 0.3 * (query.length / segment.length));
  }
  return similarity >= 0.5 ? similarity : 0;
}

function buildSegments(tokens: string[]): string[] {
  const segments = new Set(tokens);
  for (let i = 0; i < tokens.length; i += 1) {
    let combined = tokens[i];
    for (let j = i + 1; j < Math.min(tokens.length, i + 4); j += 1) {
      combined += tokens[j];
      segments.add(combined);
    }
  }
  return [...segments];
}

function fuzzyTitleScore(queryNorm: string, titleNorm: string): number {
  const tokens = queryTokens(queryNorm);
  const segments = buildSegments(queryTokens(titleNorm));
  let totalWeight = 0;
  let matchedWeight = 0;
  for (const token of tokens) {
    const weight = STOP_WORDS.has(token) ? 0.25 : token.length;
    totalWeight += weight;
    let best = 0;
    for (const segment of segments) {
      const similarity = segmentSimilarity(token, segment);
      if (similarity > best) best = similarity;
    }
    matchedWeight += weight * best;
  }
  const coverage = totalWeight > 0 ? matchedWeight / totalWeight : 0;
  const queryCompact = compactSearchText(queryNorm);
  const titleCompact = compactSearchText(titleNorm);
  const compactSimilarity = Math.max(
    0,
    1 - editDistance(queryCompact, titleCompact) / Math.max(queryCompact.length, titleCompact.length, 1),
  );
  return 0.72 * coverage + 0.28 * compactSimilarity;
}

function scoreNormalizedTitle(titleNorm: string, queryNorm: string, queryCompact: string): number {
  const titleCompact = compactSearchText(titleNorm);
  if (queryCompact === titleCompact) return 1000;
  if (queryCompact.length >= 2 && titleCompact.startsWith(queryCompact)) {
    return 840 + 40 * (queryCompact.length / titleCompact.length);
  }
  if (queryNorm.length >= 2 && ` ${titleNorm} `.includes(` ${queryNorm} `)) {
    return 760 + 40 * (queryCompact.length / titleCompact.length);
  }
  return fuzzyTitleScore(queryNorm, titleNorm) * 700;
}

export function isRecognizedCandidate(candidate: SearchCandidate): boolean {
  return candidate.popularity >= 5 || candidate.voteCount >= 50;
}

export function scoreSearchCandidate(candidate: SearchCandidate, queryNorm: string): number {
  if (!queryNorm) return 0;
  const queryCompact = compactSearchText(queryNorm);
  let best = 0;
  for (const titleNorm of candidate.normalizedNames) {
    const score = scoreNormalizedTitle(titleNorm, queryNorm, queryCompact);
    if (score > best) best = score;
    if (best >= 1000) break;
  }
  if (best <= 0) return 0;
  return isRecognizedCandidate(candidate) ? best : best * UNRECOGNIZED_FACTOR;
}

export function buildSearchCandidate(
  raw: SearchRaw,
  forcedType?: SearchMediaType,
): SearchCandidate | null {
  const mediaType = forcedType ?? raw.media_type;
  if (mediaType !== "movie" && mediaType !== "tv") return null;
  if (isExcludedTitle(raw, mediaType)) return null;
  const rawTitle = (raw.title || raw.name || "").trim();
  if (!rawTitle) return null;
  const item = toMediaItem(raw, mediaType);
  const originalTitle = (raw.original_title || raw.original_name || "").trim();
  const normalizedNames = [
    ...new Set([rawTitle, originalTitle, item.title].map(normalizeSearchText).filter(Boolean)),
  ];
  return {
    key: `${mediaType}-${raw.id}`,
    mediaType,
    item,
    normalizedNames,
    popularity: raw.popularity ?? 0,
    voteCount: raw.vote_count ?? 0,
  };
}

export function rankSearchCandidates(
  candidates: Iterable<SearchCandidate>,
  queryNorm: string,
  options: RankSearchOptions = {},
): SearchCandidate[] {
  if (!queryNorm) return [];
  const minScore = options.minScore ?? 0;
  const limit = options.limit ?? 20;
  const scored: { candidate: SearchCandidate; score: number }[] = [];
  for (const candidate of candidates) {
    const score = scoreSearchCandidate(candidate, queryNorm);
    if (score >= minScore) scored.push({ candidate, score });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.candidate.popularity - a.candidate.popularity ||
      b.candidate.voteCount - a.candidate.voteCount ||
      a.candidate.item.title.localeCompare(b.candidate.item.title, "en", { sensitivity: "base" }),
  );
  return scored.slice(0, limit).map((entry) => entry.candidate);
}

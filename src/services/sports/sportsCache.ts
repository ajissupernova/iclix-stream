import type { SportsData } from "./sportsTypes";

const CACHE_MS = 60_000;
let cached: { data: SportsData; expiresAt: number } | undefined;

export function getSportsCache() {
  return cached && cached.expiresAt > Date.now() ? cached.data : undefined;
}

export function setSportsCache(data: SportsData) {
  cached = { data, expiresAt: Date.now() + CACHE_MS };
}

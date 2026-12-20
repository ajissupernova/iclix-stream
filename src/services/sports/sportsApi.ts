import { adaptSportsData } from "./sportsAdapter";
import { getSportsCache, setSportsCache } from "./sportsCache";
import type { SportsData } from "./sportsTypes";

export async function getSportsEvents(signal?: AbortSignal, refresh = false): Promise<SportsData> {
  if (!refresh) {
    const cached = getSportsCache();
    if (cached) return cached;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch("https://strmfree.st/api/v1/streams", {
      mode: "cors",
      signal: controller.signal,
    }).catch(() => {
      throw new Error("StreamFree sports data is temporarily unreachable.");
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(`StreamFree sports data request failed (${response.status}).`);
    }
    const data = adaptSportsData(payload);
    setSportsCache(data);
    return data;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };

export type ApiLanguage = "en-US";

const CLIENT_TTL = 5 * 60_000;
const CLIENT_CACHE_LIMIT = 300;

const language: ApiLanguage = "en-US";
const memoryCache = new Map<string, { at: number; result: ApiResult<unknown> }>();

export function getLanguage(): ApiLanguage {
  return language;
}

function buildUrl(
  path: string,
  params: Record<string, string | number | undefined>,
): string {
  const search = new URLSearchParams();
  search.set("language", language);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  return `/api/tmdb${path}?${search.toString()}`;
}

function failure(status: number, code: string, message: string): ApiResult<never> {
  return { ok: false, status, code, message };
}

export async function tmdbFetch<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
  signal?: AbortSignal,
): Promise<ApiResult<T>> {
  const url = buildUrl(path, params);
  const cached = memoryCache.get(url);
  if (cached && Date.now() - cached.at < CLIENT_TTL) {
    return cached.result as ApiResult<T>;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);

  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" } });
    const body = (await res.json().catch(() => null)) as
      | { ok: true; data: T }
      | { ok: false; code?: string; message?: string }
      | null;

    if (!body) {
      return failure(res.status, "BAD_RESPONSE", "The server returned an invalid response.");
    }
    if (!body.ok) {
      return failure(res.status, body.code || "ERROR", body.message || "Could not fetch data.");
    }
    const result: ApiResult<T> = { ok: true, data: body.data };
    memoryCache.set(url, { at: Date.now(), result });
    if (memoryCache.size > CLIENT_CACHE_LIMIT) {
      const oldestKey = memoryCache.keys().next().value;
      if (oldestKey !== undefined) memoryCache.delete(oldestKey);
    }
    return result;
  } catch (err) {
    if (signal?.aborted) {
      return failure(0, "ABORTED", "The request was cancelled.");
    }
    const timedOut = err instanceof DOMException && err.name === "TimeoutError";
    return failure(
      0,
      timedOut ? "TIMEOUT" : "NETWORK",
      timedOut ? "The server took too long to respond." : "Connection failed. Check your network.",
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

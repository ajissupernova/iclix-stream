import { adaptSportsData } from "./sportsAdapter";
import { getSportsCache, setSportsCache } from "./sportsCache";
import type { SportsData, SportsEvent } from "./sportsTypes";

const REQUEST_TIMEOUT_MS = 8_000;
const SCHEDULE_DAYS = 3;

function dateKey(date: Date) {
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function scheduleDates() {
  return Array.from({ length: SCHEDULE_DAYS }, (_, offset) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    return dateKey(date);
  });
}

async function fetchScheduleDay(date: string, timeZone: string, signal: AbortSignal): Promise<SportsEvent[]> {
  const params = new URLSearchParams({
    date,
    tz: timeZone,
    limit: "5000",
    view: "list",
  });
  const response = await fetch(`https://sports4u.st/api/events?${params.toString()}`, {
    headers: { accept: "application/json" },
    mode: "cors",
    signal,
  }).catch(() => {
    throw new Error("Sports4U sports data is temporarily unreachable.");
  });
  if (!response.ok) {
    throw new Error(`Sports4U sports data request failed (${response.status}).`);
  }
  const payload: unknown = await response.json().catch(() => null);
  return adaptSportsData(payload).events;
}

export async function getSportsEvents(signal?: AbortSignal, refresh = false): Promise<SportsData> {
  if (!refresh) {
    const cached = getSportsCache();
    if (cached) return cached;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const results = await Promise.allSettled(
      scheduleDates().map((date) => fetchScheduleDay(date, timeZone, controller.signal)),
    );
    const successful = results.filter((result): result is PromiseFulfilledResult<SportsEvent[]> => result.status === "fulfilled");
    if (!successful.length) {
      const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      throw failure?.reason ?? new Error("Sports4U sports data is temporarily unreachable.");
    }

    const events = new Map<string, SportsEvent>();
    for (const result of successful) {
      for (const event of result.value) events.set(event.id, event);
    }
    const data: SportsData = {
      events: [...events.values()],
      updatedAt: new Date().toISOString(),
    };
    setSportsCache(data);
    return data;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

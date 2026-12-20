import type { SportsData, SportsEvent } from "./sportsTypes";

function safeUrl(value: unknown) {
  if (typeof value !== "string" || !value) return undefined;
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}

function thumbnailUrl(value: unknown) {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "streamfree.top" &&
      /^\/thumbnails\/[a-zA-Z0-9_-]{1,200}$/.test(url.pathname)
      ? `/api/sports-thumbnail?path=${encodeURIComponent(url.pathname)}`
      : undefined;
  } catch {
    return undefined;
  }
}

function embedUrl(value: unknown) {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      ["streamfree.top", "strmfree.st"].includes(url.hostname) &&
      url.pathname.startsWith("/embed/")
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function playbackUrl(stream: Record<string, unknown>) {
  const sources = Array.isArray(stream.additional_sources) ? stream.additional_sources : [];
  const liveSource = sources.find((source) =>
    source && typeof source === "object" && (source as Record<string, unknown>).live === true
  ) as Record<string, unknown> | undefined;
  return embedUrl(liveSource?.url) ?? embedUrl(stream.iframe);
}

const sportFor: Record<string, SportsEvent["sport"]> = {
  soccer: "Football",
  basketball: "Basketball",
  hockey: "Hockey",
  combat: "Combat Sports",
  baseball: "Baseball",
  football: "American Football",
  racing: "Racing",
  tennis: "Tennis",
  cricket: "Cricket",
};

export function adaptSportsData(value: unknown): SportsData {
  if (!value || typeof value !== "object" || !Array.isArray((value as { streams?: unknown }).streams)) {
    throw new Error("Sports provider returned an invalid event list.");
  }

  const events = (value as { streams: unknown[] }).streams.flatMap((entry): SportsEvent[] => {
    if (!entry || typeof entry !== "object") return [];
    const stream = entry as Record<string, unknown>;
    const team1 = stream.team1 && typeof stream.team1 === "object" ? stream.team1 as Record<string, unknown> : undefined;
    const team2 = stream.team2 && typeof stream.team2 === "object" ? stream.team2 as Record<string, unknown> : undefined;
    const sport = typeof stream.category === "string" ? sportFor[stream.category] : undefined;
    const selectedPlaybackUrl = playbackUrl(stream);
    const timestamp = typeof stream.match_timestamp === "number" && Number.isFinite(stream.match_timestamp)
      ? new Date(stream.match_timestamp * 1000).getTime()
      : undefined;
    const startTime = timestamp !== undefined && Number.isFinite(timestamp)
      ? new Date(timestamp).toISOString()
      : undefined;
    if (
      typeof stream.stream_key !== "string" ||
      typeof stream.name !== "string" ||
      !sport ||
      !selectedPlaybackUrl
    ) return [];

    return [{
      id: stream.stream_key,
      title: stream.name,
      sport,
      league: typeof stream.league === "string" ? stream.league : "",
      competition: typeof stream.league === "string" ? stream.league : "",
      homeTeam: typeof team1?.name === "string" ? team1.name : undefined,
      awayTeam: typeof team2?.name === "string" ? team2.name : undefined,
      homeLogo: safeUrl(team1?.logo),
      awayLogo: safeUrl(team2?.logo),
      thumbnail: thumbnailUrl(stream.thumbnail_url),
      status: timestamp !== undefined && timestamp > Date.now() ? "upcoming" : "live",
      startTime,
      authorizedPlaybackProvider: "StreamFree",
      authorizedPlaybackUrl: selectedPlaybackUrl,
      viewers: typeof stream.viewers === "number" && Number.isFinite(stream.viewers) && stream.viewers >= 0
        ? stream.viewers
        : undefined,
    }];
  });

  return { events };
}

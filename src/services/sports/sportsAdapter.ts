import type { SportsData, SportsEvent } from "./sportsTypes";

function safeUrl(value: unknown) {
  if (typeof value !== "string" || !value) return undefined;
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}

function embedUrl(id: string) {
  return `https://sports4u.st/api/embed/event/${encodeURIComponent(id)}`;
}

function textValue(value: unknown) {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

const sportFor: Record<string, SportsEvent["sport"]> = {
  soccer: "Football",
  futsal: "Football",
  basketball: "Basketball",
  "american-football": "American Football",
  baseball: "Baseball",
  "ice-hockey": "Hockey",
  mma: "Combat Sports",
  boxing: "Combat Sports",
  wrestling: "Combat Sports",
  motorsport: "Racing",
  tennis: "Tennis",
  cricket: "Cricket",
  rugby: "Rugby",
  lacrosse: "Lacrosse",
};

const statusFor: Record<string, SportsEvent["status"]> = {
  live: "live",
  scheduled: "upcoming",
  finished: "ended",
  cancelled: "ended",
};

export function adaptSportsData(value: unknown): SportsData {
  if (!value || typeof value !== "object" || !Array.isArray((value as { data?: unknown }).data)) {
    throw new Error("Sports provider returned an invalid event list.");
  }

  const events = (value as { data: unknown[] }).data.flatMap((entry): SportsEvent[] => {
    if (!entry || typeof entry !== "object") return [];
    const event = entry as Record<string, unknown>;
    const league = event.league && typeof event.league === "object" ? event.league as Record<string, unknown> : undefined;
    const status = event.status && typeof event.status === "object" ? event.status as Record<string, unknown> : undefined;
    const competitors = Array.isArray(event.competitors) ? event.competitors : [];
    const home = competitors[0] && typeof competitors[0] === "object" ? competitors[0] as Record<string, unknown> : undefined;
    const away = competitors[1] && typeof competitors[1] === "object" ? competitors[1] as Record<string, unknown> : undefined;
    const sport = typeof event.sport === "string" ? sportFor[event.sport] : undefined;
    const eventStatus = typeof status?.state === "string" ? statusFor[status.state] : undefined;
    const id = typeof event.slug === "string" && event.slug
      ? event.slug
      : typeof event.id === "string" && event.id ? event.id : undefined;
    const startTime = typeof event.start === "string" && Number.isFinite(Date.parse(event.start))
      ? new Date(event.start).toISOString()
      : undefined;
    if (typeof event.name !== "string" || !sport || !eventStatus || !id) return [];

    return [{
      id,
      title: event.name,
      sport,
      league: typeof league?.name === "string" ? league.name : "",
      competition: typeof league?.name === "string" ? league.name : "",
      leagueId: textValue(league?.id),
      leagueCountry: textValue(league?.country),
      homeTeam: typeof home?.name === "string" ? home.name : undefined,
      awayTeam: typeof away?.name === "string" ? away.name : undefined,
      homeLogo: safeUrl(home?.logo),
      awayLogo: safeUrl(away?.logo),
      homeColor: textValue(home?.color),
      awayColor: textValue(away?.color),
      homeScore: textValue(home?.score),
      awayScore: textValue(away?.score),
      leagueLogo: safeUrl(league?.logo),
      status: eventStatus,
      startTime,
      authorizedPlaybackProvider: "Sports4U",
      authorizedPlaybackUrl: embedUrl(id),
    }];
  });

  return { events };
}

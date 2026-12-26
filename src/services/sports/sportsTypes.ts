export const SPORTS = [
  "Football",
  "Basketball",
  "American Football",
  "Baseball",
  "Hockey",
  "Combat Sports",
  "Racing",
  "Tennis",
  "Cricket",
  "Rugby",
  "Lacrosse",
] as const;

export type Sport = (typeof SPORTS)[number];
export type EventStatus = "live" | "upcoming" | "ended";

export interface SportsEvent {
  id: string;
  title: string;
  sport: Sport;
  league: string;
  competition: string;
  leagueId?: string;
  leagueCountry?: string;
  homeTeam?: string;
  awayTeam?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeColor?: string;
  awayColor?: string;
  homeScore?: string;
  awayScore?: string;
  leagueLogo?: string;
  thumbnail?: string;
  backdrop?: string;
  status: EventStatus;
  startTime?: string;
  endTime?: string;
  timezone?: string;
  authorizedPlaybackProvider?: string;
  authorizedPlaybackUrl?: string;
  viewers?: number;
}

export interface SportsData {
  events: SportsEvent[];
  updatedAt?: string;
}

import { useState, type CSSProperties } from "react";
import type { SportsEvent } from "../services/sports/sportsTypes";

type Hsl = { h: number; s: number; l: number };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function parseHex(value?: string): Hsl | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(value?.trim() ?? "");
  if (!match) return null;
  const number = parseInt(match[1], 16);
  const red = (number >> 16 & 255) / 255;
  const green = (number >> 8 & 255) / 255;
  const blue = (number & 255) / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { h: 0, s: 0, l: lightness };
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  const hue = max === red
    ? (green - blue) / delta % 6
    : max === green
      ? (blue - red) / delta + 2
      : (red - green) / delta + 4;
  return { h: (hue * 60 + 360) % 360, s: saturation, l: lightness };
}

function hashHue(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 360;
}

function normalizeColor(color: string | undefined, seed: string): Hsl {
  const parsed = color ? parseHex(color) : null;
  if (!parsed) return { h: hashHue(seed), s: 0.55, l: 0.54 };
  if (parsed.s < 0.14 || parsed.l > 0.93 || parsed.l < 0.04) {
    return { h: 220, s: 0.12, l: 0.78 };
  }
  return { h: parsed.h, s: clamp(parsed.s, 0.5, 0.95), l: clamp(parsed.l, 0.46, 0.62) };
}

function cssHsl({ h, s, l }: Hsl) {
  return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
}

function teamColors(event: SportsEvent): [string, string] {
  if (event.homeTeam && event.awayTeam) {
    const home = normalizeColor(event.homeColor, event.homeTeam);
    const away = normalizeColor(event.awayColor, event.awayTeam);
    const hueDistance = Math.min(Math.abs(home.h - away.h), 360 - Math.abs(home.h - away.h));
    if (home.s < 0.2 && away.s < 0.2) {
      away.h = 215;
      away.s = 0.5;
      away.l = 0.6;
    } else if (hueDistance < 22 && home.s >= 0.2 && away.s >= 0.2) {
      away.h = (away.h + 28) % 360;
      away.l = Math.min(0.72, away.l + 0.12);
    }
    return [cssHsl(home), cssHsl(away)];
  }
  return [
    cssHsl(normalizeColor(undefined, event.league || event.title)),
    cssHsl(normalizeColor(undefined, `${event.title}${event.sport}`)),
  ];
}

function initials(value?: string) {
  return String(value || "?").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "?";
}

function scoreFor(event: SportsEvent) {
  if (!event.homeScore || !event.awayScore) return null;
  if (event.homeScore.length > 3 || event.awayScore.length > 3) return null;
  return [event.homeScore, event.awayScore] as const;
}

function TeamCrest({ src, name }: { src?: string; name?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className="sports-event-art__mono">{initials(name)}</span>;
  return (
    <img
      src={src}
      alt=""
      width="96"
      height="96"
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

export default function SportsEventArt({ event }: { event: SportsEvent }) {
  const [homeColor, awayColor] = teamColors(event);
  const style = { "--c1": homeColor, "--c2": awayColor } as CSSProperties;
  const score = scoreFor(event);
  const hasTeams = Boolean(event.homeTeam && event.awayTeam);

  return (
    <div aria-hidden="true" className="sports-event-art" style={style}>
      {hasTeams ? (
        <div className="sports-event-art__sides">
          <span className="sports-event-art__crest"><TeamCrest src={event.homeLogo} name={event.homeTeam} /></span>
          <span className="sports-event-art__mid">
            {score
              ? <span className={score.join("").length > 4 ? "sports-event-art__score sports-event-art__score--long" : "sports-event-art__score"}>{score[0]}<i>-</i>{score[1]}</span>
              : <small>VS</small>}
          </span>
          <span className="sports-event-art__crest"><TeamCrest src={event.awayLogo} name={event.awayTeam} /></span>
        </div>
      ) : (
        <div className="sports-event-art__sides sports-event-art__sides--solo">
          <span className="sports-event-art__crest"><TeamCrest src={event.leagueLogo} name={event.league || event.title} /></span>
          <b className="sports-event-art__solo-name">{event.title}</b>
        </div>
      )}
    </div>
  );
}

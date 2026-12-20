import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { SportsSpotlightConfig } from "../api/siteConfig";
import type { SportsLeagueSection } from "../api/siteConfig";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import type { SportsEvent } from "../services/sports/sportsTypes";

type RenderedSlide = { item: SportsSpotlightConfig; league?: SportsLeagueSection["leagues"][number]; event?: SportsEvent };

function eventTime(event: SportsEvent) {
  if (!event.startTime) return "Schedule not provided";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", ...(event.timezone ? { timeZone: event.timezone } : {}) }).format(new Date(event.startTime));
}

export default function SportsSpotlight({ events, config, leagueSections }: { events: SportsEvent[]; config: SportsSpotlightConfig[]; leagueSections: SportsLeagueSection[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const leagues = leagueSections.flatMap((section) => section.leagues);
  const slides = config.flatMap<RenderedSlide>((item) => {
    if (item.type === "league") {
      const league = leagues.find((entry) => entry.id === item.leagueId);
      return league ? [{ item, league, event: undefined }] : [];
    }
    const event = events.find((entry) => entry.id === item.eventId);
    return event ? [{ item, event, league: undefined }] : [];
  });
  const active = slides[index];

  useEffect(() => setIndex(0), [config, events, leagueSections]);
  useEffect(() => {
    if (paused || reducedMotion || slides.length < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % slides.length), 7000);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion, slides.length]);

  if (!active) return null;
  const { item, event, league: leagueCard } = active;
  const isLeague = Boolean(leagueCard);
  const title = leagueCard?.title || item.title.trim() || event?.title || "";
  const destination = leagueCard ? item.leagueUrl : `/sports/watch/${encodeURIComponent(event!.id)}`;
  return (
    <section
      aria-label="Sports spotlight"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      className="spotlight-hero relative isolate flex items-end overflow-hidden"
    >
      {slides.map(({ item: slide, event: slideEvent }, i) => (
        <div key={slide.id} aria-hidden={i !== index} className={`absolute inset-0 transition-opacity duration-700 ${i === index ? "opacity-100" : "opacity-0"}`}>
          {(slide.type === "league" ? leagues.find((league) => league.id === slide.leagueId)?.backdropUrl : slide.backdropUrl || slideEvent?.backdrop || slideEvent?.thumbnail) && <img src={slide.type === "league" ? leagues.find((league) => league.id === slide.leagueId)?.backdropUrl : slide.backdropUrl || slideEvent?.backdrop || slideEvent?.thumbnail} alt="" width="1920" height="1080" fetchPriority={i === 0 ? "high" : undefined} loading={i === 0 ? "eager" : "lazy"} className="h-full w-full object-cover" />}
        </div>
      ))}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-5 pt-28 sm:px-6 sm:pb-16 sm:pt-20">
        <div className="max-w-3xl rounded-panel bg-night p-4 sm:p-6">
        <p className="text-sm font-semibold text-paper/90">{isLeague ? "Football League" : "Live Events"}</p>
        {leagueCard?.logoUrl && <img src={leagueCard.logoUrl} alt="" width="240" height="120" className="mt-3 max-h-20 max-w-48 object-contain object-left" />}
        <h1 className="mt-3 max-w-3xl text-balance font-display text-4xl font-bold leading-tight text-paper sm:text-6xl">{title}</h1>
        <p className="mt-3 text-sm text-paper/90">{isLeague ? leagueCard?.competition : `${event?.competition || event?.league} · ${event?.status === "live" ? "Live now" : eventTime(event!)}`}</p>
        {destination && (destination.startsWith("/") ? <Link to={destination} className="btn-primary mt-6">{isLeague ? "View league" : "Watch event"}</Link> : <a href={destination} className="btn-primary mt-6">{isLeague ? "View league" : "Watch event"}</a>)}
        {slides.length > 1 && <div className="mt-5 flex items-center gap-2" aria-label="Spotlight slides">
          {slides.map((slide, i) => <button key={slide.item.id} type="button" aria-label={`Show ${slide.league?.title || slide.item.title || slide.event?.title || "spotlight"}`} aria-current={i === index} onClick={() => setIndex(i)} className="flex min-h-11 min-w-11 items-center justify-center"><span className={`h-3 rounded-full ${i === index ? "w-7 bg-clixText" : "w-3 bg-paper/65"}`} /></button>)}
          <button type="button" className="icon-btn" aria-label={paused ? "Play spotlight" : "Pause spotlight"} aria-pressed={paused} onClick={() => setPaused((value) => !value)}>{paused ? "▶" : "Ⅱ"}</button>
        </div>}
        </div>
      </div>
    </section>
  );
}

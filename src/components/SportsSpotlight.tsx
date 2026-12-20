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
  const logo = leagueCard?.logoUrl;
  const destination = leagueCard ? item.leagueUrl : `/sports/watch/${encodeURIComponent(event!.id)}`;
  return (
    <section
      aria-label="Sports spotlight"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      style={{ touchAction: "pan-y" }}
      className="spotlight-hero relative isolate flex items-end overflow-hidden"
    >
      {slides.map(({ item: slide, event: slideEvent }, i) => (
        <div key={slide.id} aria-hidden={i !== index} className={`absolute inset-0 -z-10 transition-opacity duration-700 ${i === index ? "opacity-100" : "opacity-0"}`}>
          {(slide.type === "league" ? leagues.find((league) => league.id === slide.leagueId)?.backdropUrl : slide.backdropUrl || slideEvent?.backdrop || slideEvent?.thumbnail) && <img src={slide.type === "league" ? leagues.find((league) => league.id === slide.leagueId)?.backdropUrl : slide.backdropUrl || slideEvent?.backdrop || slideEvent?.thumbnail} alt="" width="1920" height="1080" fetchPriority={i === 0 ? "high" : undefined} loading={i === 0 ? "eager" : "lazy"} className="h-full w-full object-cover" />}
        </div>
      ))}
      <div className="hero-copy relative z-10 mx-auto w-full max-w-7xl px-[18px] pb-5 pt-28 text-center sm:px-6 sm:pb-16 sm:pt-20 sm:text-left">
        <div key={item.id}>
          <p className="hidden max-w-xl text-sm italic text-paper/90 sm:block sm:text-base">{isLeague ? "Football League" : "Live Events"}</p>
          <h1 className="mt-1 flex min-h-[3.5rem] items-center justify-center sm:mt-4 sm:h-28 sm:min-h-0 sm:justify-start lg:h-32">
            {logo ? <img src={logo} alt={title} width="500" height="200" className="h-auto max-h-[3.5rem] w-auto max-w-full object-contain object-left drop-shadow-[0_2px_14px_rgba(9,8,26,0.9)] sm:max-h-28 lg:max-h-32" /> : <span className="line-clamp-2 block max-w-3xl break-words font-display text-[clamp(2rem,9vw,2.5rem)] font-extrabold leading-[0.95] tracking-tight sm:line-clamp-none sm:text-6xl lg:text-7xl">{title}</span>}
          </h1>
          <div className="mt-1 flex min-w-0 items-center justify-center gap-x-2 text-xs sm:mt-4 sm:justify-start sm:flex-wrap sm:gap-x-4 sm:gap-y-1.5 sm:text-sm">
            <p className="text-paper/90">{isLeague ? `Football · ${leagueCard?.competition}` : `${event?.sport} · ${event?.competition || event?.league} · ${event?.status === "live" ? "Live now" : eventTime(event!)}`}</p>
          </div>
          {isLeague && item.description && <p className="mt-2 max-w-xl text-sm leading-relaxed text-paper sm:mt-4 sm:text-base">{item.description}</p>}
          {destination && (destination.startsWith("/") ? <Link to={destination} className="btn-primary mt-4 min-h-11 min-w-40 justify-center px-6 sm:mt-7">{isLeague ? "View league" : "Watch event"}</Link> : <a href={destination} className="btn-primary mt-4 min-h-11 min-w-40 justify-center px-6 sm:mt-7">{isLeague ? "View league" : "Watch event"}</a>)}
        </div>
        {slides.length > 1 && <div className="relative mt-3 flex items-center justify-center gap-2 sm:mt-8 sm:justify-start sm:gap-4">
          <ul className="hidden items-center gap-2 sm:flex">
            {slides.map((slide, i) => <li key={slide.item.id}><button type="button" onClick={() => setIndex(i)} aria-label={`Show ${slide.league?.title || slide.item.title || slide.event?.title || "spotlight"}`} aria-current={i === index} className="flex h-11 w-11 items-center justify-center"><span className={`h-2.5 rounded-full ${i === index ? "w-7 bg-clix" : "w-2.5 bg-mist/60 hover:bg-mist"}`} /></button></li>)}
          </ul>
          <ul className="flex items-center justify-center gap-0.5 sm:hidden">
            {slides.map((slide, i) => <li key={slide.item.id}><button type="button" onClick={() => setIndex(i)} aria-label={`Show ${slide.league?.title || slide.item.title || slide.event?.title || "spotlight"}`} aria-current={i === index} className="flex h-11 w-6 items-center justify-center"><span className={`h-2 rounded-full ${i === index ? "w-4 bg-clix" : "w-2 bg-paper/60"}`} /></button></li>)}
          </ul>
          <button type="button" className="icon-btn h-11 w-11" aria-label={paused ? "Play spotlight" : "Pause spotlight"} aria-pressed={paused} onClick={() => setPaused((value) => !value)}>{paused ? "▶" : "Ⅱ"}</button>
        </div>}
      </div>
    </section>
  );
}

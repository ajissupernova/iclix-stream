import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { SportsSpotlightConfig } from "../api/siteConfig";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import type { SportsEvent } from "../services/sports/sportsTypes";

export default function SportsSpotlight({ events, config }: { events: SportsEvent[]; config: SportsSpotlightConfig[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const slides = config.flatMap((item) => {
    const matches = item.type === "league"
      ? events.filter((event) => event.sport === "Football" && (event.competition || event.league).toLocaleLowerCase() === item.competition.trim().toLocaleLowerCase())
      : events.filter((event) => event.id === item.eventId);
    return matches.length ? [{ item, event: matches[0] }] : [];
  });
  const active = slides[index];

  useEffect(() => setIndex(0), [config, events]);
  useEffect(() => {
    if (paused || reducedMotion || slides.length < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % slides.length), 7000);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion, slides.length]);

  if (!active) return null;
  const { item, event } = active;
  const league = item.type === "league";
  const title = league ? item.competition : item.title.trim() || event.title;
  const destination = `/sports/watch/${encodeURIComponent(event.id)}`;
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
          {(slide.backdropUrl || slideEvent.backdrop || slideEvent.thumbnail) && <img src={slide.backdropUrl || slideEvent.backdrop || slideEvent.thumbnail} alt="" width="1920" height="1080" fetchPriority={i === 0 ? "high" : undefined} loading={i === 0 ? "eager" : "lazy"} className="h-full w-full object-cover" />}
        </div>
      ))}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-night/75 via-night/30 to-transparent max-sm:bg-gradient-to-b max-sm:from-night/15 max-sm:to-night/80" aria-hidden="true" />
      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-5 pt-28 sm:px-6 sm:pb-16 sm:pt-20">
        <p className="text-sm font-semibold text-paper/90">{league ? "Football League" : "Live Events"}</p>
        {league && item.logoUrl && <img src={item.logoUrl} alt="" width="240" height="120" className="mt-3 max-h-20 max-w-48 object-contain object-left" />}
        <h1 className="mt-3 max-w-3xl text-balance font-display text-4xl font-bold leading-tight text-paper sm:text-6xl">{title}</h1>
        <p className="mt-3 text-sm text-paper/90">{league ? `${slides.length ? events.filter((candidate) => candidate.sport === "Football" && (candidate.competition || candidate.league).toLocaleLowerCase() === item.competition.trim().toLocaleLowerCase()).length : 0} matches` : `${event.competition || event.league} · ${event.status === "live" ? "Live now" : event.title}`}</p>
        <Link to={destination} className="btn-primary mt-6">{league ? "Watch matches" : "Watch event"}</Link>
        {slides.length > 1 && <div className="mt-5 flex items-center gap-2" aria-label="Spotlight slides">
          {slides.map((slide, i) => <button key={slide.item.id} type="button" aria-label={`Show ${slide.item.type === "league" ? slide.item.competition : slide.item.title || slide.event.title}`} aria-current={i === index} onClick={() => setIndex(i)} className="flex min-h-11 min-w-11 items-center justify-center"><span className={`h-3 rounded-full ${i === index ? "w-7 bg-clixText" : "w-3 bg-paper/65"}`} /></button>)}
          <button type="button" className="icon-btn" aria-label={paused ? "Play spotlight" : "Pause spotlight"} aria-pressed={paused} onClick={() => setPaused((value) => !value)}>{paused ? "▶" : "Ⅱ"}</button>
        </div>}
      </div>
    </section>
  );
}

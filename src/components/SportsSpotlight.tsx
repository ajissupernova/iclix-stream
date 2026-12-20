import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { SportsSpotlightConfig } from "../api/siteConfig";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import type { SportsEvent } from "../services/sports/sportsTypes";

const ROTATE_MS = 7000;

function eventTime(event: SportsEvent) {
  if (!event.startTime) return "Schedule not provided";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(event.timezone ? { timeZone: event.timezone } : {}),
  }).format(new Date(event.startTime));
}

export default function SportsSpotlight({ events, config }: { events: SportsEvent[]; config: SportsSpotlightConfig }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [autoPlay, setAutoPlay] = useState(true);
  const reducedMotion = usePrefersReducedMotion();
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const featured = events[index];
  const title = config.title.trim() || featured?.title || "iClix Sports";
  const destination = config.destinationUrl.trim() || (featured ? `/sports/watch/${encodeURIComponent(featured.id)}` : "");

  useEffect(() => {
    setIndex(0);
  }, [events]);

  useEffect(() => {
    if (!autoPlay || paused || reducedMotion || events.length < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % events.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [autoPlay, events.length, paused, reducedMotion]);

  if (!featured) {
    return (
      <section className="spotlight-hero relative isolate flex items-end overflow-hidden" aria-label="Sports spotlight">
        {config.backdropUrl && <img src={config.backdropUrl} alt="" width="1920" height="1080" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-night/65 via-night/20 to-transparent max-sm:bg-gradient-to-b max-sm:from-night/0 max-sm:via-night/10 max-sm:to-night/65" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-night/70 via-night/35 to-transparent max-sm:h-48 max-sm:from-night/75 max-sm:via-night/25 max-sm:to-transparent" aria-hidden="true" />
        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-5 pt-28 sm:px-6 sm:pb-16 sm:pt-20">
          <h1 className="hero-copy mt-3 max-w-2xl font-display text-4xl font-bold leading-tight text-paper sm:text-6xl">{title}</h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-paper/85 sm:text-base">
            No sports events are listed right now.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Sports spotlight"
      aria-roledescription="carousel"
      className="spotlight-hero relative isolate flex items-end overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={(event) => {
        if (event.touches.length === 1) touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      }}
      onTouchEnd={(event) => {
        const start = touchStart.current;
        const touch = event.changedTouches[0];
        touchStart.current = null;
        if (!start || !touch || events.length < 2) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy)) return;
        setIndex((current) => (current + (dx < 0 ? 1 : -1) + events.length) % events.length);
      }}
      style={{ touchAction: "pan-y" }}
    >
      {events.map((event, i) => (
        <div
          key={event.id}
          aria-hidden={i !== index}
          className={`absolute inset-0 transition-[opacity,transform] duration-700 ${i === index ? "opacity-100" : "scale-[1.02] opacity-0"}`}
        >
          {(config.backdropUrl || event.backdrop || event.thumbnail) && <img src={config.backdropUrl || event.backdrop || event.thumbnail} alt="" width="1920" height="1080" fetchPriority={i === 0 ? "high" : undefined} loading={i === 0 ? "eager" : "lazy"} className="h-full w-full object-cover" />}
        </div>
      ))}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-night/65 via-night/20 to-transparent max-sm:bg-gradient-to-b max-sm:from-night/0 max-sm:via-night/10 max-sm:to-night/65" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-night/70 via-night/35 to-transparent max-sm:h-48 max-sm:from-night/75 max-sm:via-night/25 max-sm:to-transparent" aria-hidden="true" />
      <div className="hero-copy relative z-10 mx-auto w-full max-w-7xl px-4 pb-5 pt-28 text-center sm:px-6 sm:pb-16 sm:pt-20 sm:text-left">
        <p className="hidden max-w-xl text-sm text-paper/85 sm:block sm:text-base">{featured.competition || featured.league || featured.sport}</p>
        <h1 className="mx-auto mt-3 max-w-3xl text-balance font-display text-4xl font-bold leading-tight text-paper sm:mx-0 sm:text-6xl">{title}</h1>
        <p className="mt-3 text-sm text-paper/90">{featured.sport} <span aria-hidden="true">·</span> {featured.status === "live" ? "Live now" : eventTime(featured)}</p>
        {featured.authorizedPlaybackUrl && destination && (destination.startsWith("/") ? (
          <Link to={destination} className="btn-primary mt-6">Watch event</Link>
        ) : (
          <a href={destination} className="btn-primary mt-6">Watch event</a>
        ))}
        <div className="mt-5 flex items-center justify-center gap-1 sm:mt-7 sm:justify-start sm:gap-3" aria-label="Spotlight slides">
          {events.map((event, i) => (
            <button
              key={event.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show ${event.title}`}
              aria-current={i === index}
              className="flex h-11 min-w-11 items-center justify-center"
            >
              <span className={`h-3 rounded-full transition-[width,background-color] ${i === index ? "w-7 bg-clixText" : "w-3 bg-paper/55 hover:bg-paper"}`} />
            </button>
          ))}
          {events.length > 1 && (
            <>
              <button type="button" className="icon-btn ml-1" aria-label="Previous event" onClick={() => setIndex((index - 1 + events.length) % events.length)}>←</button>
              <button type="button" className="icon-btn" aria-label="Next event" onClick={() => setIndex((index + 1) % events.length)}>→</button>
            </>
          )}
          <button type="button" className="icon-btn" aria-pressed={!autoPlay} aria-label={autoPlay ? "Pause spotlight" : "Play spotlight"} onClick={() => setAutoPlay((value) => !value)}>
            {autoPlay ? "Ⅱ" : "▶"}
          </button>
        </div>
      </div>
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { Link, useParams } from "react-router-dom";
import EmptyState from "../components/EmptyState";
import SportsSpotlight from "../components/SportsSpotlight";
import { HeroSkeleton, MediaRowSkeleton, SkeletonBox } from "../components/Skeleton";
import { getSportsEvents } from "../services/sports/sportsApi";
import { DEFAULT_SITE_CONTENT, type SportsLeague, type SportsLeagueSection, type SportsSpotlightConfig } from "../api/siteConfig";
import { SPORTS, type SportsEvent, type Sport } from "../services/sports/sportsTypes";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const MotionLink = motion.create(Link);
const MotionButton = motion.create("button");

function eventWhen(date?: string, timezone?: string) {
  if (!date) return "Schedule not provided";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(timezone ? { timeZone: timezone } : {}),
  }).format(new Date(date));
}

function EventCard({ event }: { event: SportsEvent }) {
  const [thumbnailFailed, setThumbnailFailed] = useState(false);

  return (
    <article className="group min-w-0">
      <MotionLink
        to={`/sports/watch/${encodeURIComponent(event.id)}`}
        initial={{ opacity: 0, y: 8 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        whileHover={{ y: -4 }}
        whileTap={{ scale: 0.985 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        className="block rounded-card"
      >
        <div className="relative aspect-video overflow-hidden rounded-card bg-dusk ring-1 ring-paper/10 transition duration-200 group-hover:ring-paper/30">
          {event.thumbnail && !thumbnailFailed && (
          <img src={event.thumbnail} alt="" width="480" height="270" loading="lazy" decoding="async" onError={() => setThumbnailFailed(true)} className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
          )}
          {(!event.thumbnail || thumbnailFailed) && <span className="absolute inset-0 grid place-items-center font-display text-sm font-semibold text-mist">{event.sport}</span>}
          {event.status === "live" && <span className="absolute left-2 top-2 rounded-full bg-clix px-2.5 py-1 text-xs font-semibold text-paper">Live</span>}
        </div>
        <div className="mt-2.5 px-0.5">
          <p className="text-xs font-semibold text-clixText">{event.sport}{event.competition ? ` · ${event.competition}` : ""}</p>
          <h3 className="mt-1 line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-paper">{event.title}</h3>
          {event.homeTeam && event.awayTeam && <p className="mt-1 text-sm text-mist">{event.homeTeam} vs {event.awayTeam}</p>}
          <p className="mt-1 text-xs tabular-nums text-mist">{event.status === "live" ? `Live now${event.startTime ? ` · Started ${eventWhen(event.startTime, event.timezone)}` : ""}` : eventWhen(event.startTime, event.timezone)}</p>
          {event.viewers !== undefined && <p className="mt-1 text-xs text-mist">{new Intl.NumberFormat().format(event.viewers)} viewers</p>}
        </div>
      </MotionLink>
    </article>
  );
}

function SectionHeading({ id, title }: { id?: string; title: string }) {
  return <h2 id={id} className="text-balance font-display text-xl font-bold tracking-tight sm:text-[1.65rem]">{title}</h2>;
}

function LeagueSection({ section }: { section: SportsLeagueSection }) {
  const track = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const update = () => {
      setAtStart(element.scrollLeft <= 4);
      setAtEnd(element.scrollLeft + element.clientWidth >= element.scrollWidth - 4);
    };
    update();
    element.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      element.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [section.leagues]);

  const move = (direction: -1 | 1) => {
    if (!track.current) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    track.current.scrollBy({ left: direction * track.current.clientWidth * 0.8, behavior });
  };

  if (!section.leagues.length) return null;
  return <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-label={section.title} className="py-5 sm:py-8">
    <div className="mb-4 flex items-center justify-between gap-3">
      <SectionHeading title={section.title} />
      <div className="flex gap-2">
        <button type="button" onClick={() => move(-1)} disabled={atStart} aria-label={`Scroll ${section.title} left`} className="icon-btn h-11 w-11 disabled:cursor-not-allowed disabled:opacity-40">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
        </button>
        <button type="button" onClick={() => move(1)} disabled={atEnd} aria-label={`Scroll ${section.title} right`} className="icon-btn h-11 w-11 disabled:cursor-not-allowed disabled:opacity-40">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
        </button>
      </div>
    </div>
    <div ref={track} tabIndex={0} aria-label={`${section.title}, scroll horizontally to see leagues`} className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 focus-visible:rounded-panel sm:gap-4">
      {section.leagues.map((league) => {
        const cardBackdrop = league.cardBackdropUrl || league.backdropUrl;
        return <MotionLink key={league.id} to={`/sports/league/${encodeURIComponent(league.slug)}`} aria-label={`Open ${league.title}`} initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.15 }} whileHover={{ y: -3 }} whileTap={{ scale: 0.985 }} transition={{ type: "spring", stiffness: 420, damping: 30 }} className="group relative block aspect-video w-[min(68vw,15rem)] shrink-0 snap-start overflow-hidden rounded-card border border-line bg-dusk transition-colors hover:border-lineStrong sm:w-64 lg:w-72">
          {cardBackdrop && <picture className="absolute inset-0">
            {league.mobileBackdropUrl && !league.cardBackdropUrl && <source media="(max-width: 639px)" srcSet={league.mobileBackdropUrl} />}
            <img src={cardBackdrop} alt="" width="1280" height="720" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
          </picture>}
          <div className="absolute inset-x-0 bottom-0 flex h-1/2 items-end justify-center bg-gradient-to-t from-night/70 via-night/20 to-transparent px-4 pb-3 sm:pb-4">
            {league.logoUrl
              ? <img src={league.logoUrl} alt="" width="500" height="200" loading="lazy" className="max-h-full max-w-[72%] object-contain drop-shadow-[0_2px_10px_rgba(9,8,26,0.9)]" />
              : <span className="text-center font-display text-sm font-bold text-paper drop-shadow-[0_2px_8px_rgba(9,8,26,0.9)] sm:text-base">{league.title}</span>}
          </div>
        </MotionLink>;
      })}
    </div>
  </motion.section>;
}

export function SportsPage() {
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sport, setSport] = useState<Sport | "all">("all");
  const [status, setStatus] = useState<"all" | "live" | "upcoming">("all");
  const [spotlightConfig, setSpotlightConfig] = useState<SportsSpotlightConfig[]>(DEFAULT_SITE_CONTENT.sportsSpotlight);
  const [leagueSections, setLeagueSections] = useState<SportsLeagueSection[]>([]);
  useDocumentTitle("Sports");

  const load = useCallback(async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const result = await getSportsEvents(undefined, refresh);
      setEvents(result.events);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sports events could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/site-content", { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        const config = result?.content?.sportsSpotlight;
        if (Array.isArray(config)) {
          setSpotlightConfig(config);
        }
        if (Array.isArray(result?.content?.sportsLeagueSections)) setLeagueSections(result.content.sportsLeagueSections);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return events.filter((event) => {
      const textMatch = !term || [event.title, event.homeTeam, event.awayTeam, event.league, event.competition]
        .some((value) => value?.toLocaleLowerCase().includes(term));
      return textMatch && (sport === "all" || event.sport === sport) && (status === "all" || event.status === status);
    });
  }, [events, query, sport, status]);
  const live = filtered.filter((event) => event.status === "live");
  const upcoming = filtered.filter((event) => event.status === "upcoming").sort((a, b) => (Date.parse(a.startTime ?? "") || Number.MAX_SAFE_INTEGER) - (Date.parse(b.startTime ?? "") || Number.MAX_SAFE_INTEGER));
  const competitions = [...new Set(filtered.map((event) => event.competition || event.league).filter(Boolean))];

  return (
    <div className="sports-page min-h-screen">
      {loading ? (
        <div role="status" aria-label="Loading sports spotlight" aria-busy="true"><HeroSkeleton /></div>
      ) : (
        <SportsSpotlight events={events} config={spotlightConfig} leagueSections={leagueSections} />
      )}
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        {loading && (
          <div role="status" aria-label="Loading sports events" aria-busy="true" className="py-5 sm:py-8">
            <SectionHeading title="Loading sports events" />
            <MediaRowSkeleton count={4} inset landscape />
          </div>
        )}
        {error && (
          <div role="alert" className="panel p-5">
            <p>{error}</p>
            <button type="button" className="btn-secondary mt-3" onClick={() => void load(true)}>Retry</button>
          </div>
        )}

        {!loading && !error && leagueSections.map((section) => <LeagueSection key={section.id} section={section} />)}

        <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-labelledby="sports-categories-title" className="py-5 sm:py-8">
          <div className="mb-4 flex items-end justify-between gap-3">
            <SectionHeading id="sports-categories-title" title="Sports categories" />
            {sport !== "all" && <MotionButton type="button" whileTap={{ scale: 0.96 }} transition={{ duration: 0.12 }} onClick={() => setSport("all")} className="min-h-11 text-sm font-medium text-mist underline-offset-4 hover:text-paper hover:underline">Show all</MotionButton>}
          </div>
          <div className="flex flex-wrap gap-2">
            {SPORTS.map((item) => (
              <MotionButton key={item} type="button" whileTap={{ scale: 0.96 }} transition={{ duration: 0.12 }} aria-pressed={sport === item} onClick={() => setSport(sport === item ? "all" : item)} className={`chip ${sport === item ? "chip-active" : "chip-idle"}`}>
                {item}
              </MotionButton>
            ))}
          </div>
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-label="Search and filters" className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between sm:pb-8">
          <label className="grid w-full max-w-md gap-1.5 text-sm font-semibold text-paper" htmlFor="sports-search">
            <span>Search events, teams, or competitions</span>
            <input id="sports-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search sports" className="min-h-11 rounded-lg border border-lineStrong bg-dusk px-3 font-normal text-paper placeholder:text-mist" />
          </label>
          <div className="flex flex-wrap gap-2" aria-label="Filter by event status">
            {(["all", "live", "upcoming"] as const).map((item) => (
              <MotionButton key={item} type="button" whileTap={{ scale: 0.96 }} transition={{ duration: 0.12 }} aria-pressed={status === item} onClick={() => setStatus(item)} className={`chip ${status === item ? "chip-active" : "chip-idle"}`}>
                {item === "all" ? "All events" : item === "live" ? "Live now" : "Upcoming"}
              </MotionButton>
            ))}
          </div>
        </motion.section>

        {!loading && !error && (
          <>
            <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-labelledby="sports-live-title" className="py-5 sm:py-8">
              <div className="mb-4"><SectionHeading id="sports-live-title" title="Live now" /></div>
              {live.length ? <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-3 xl:grid-cols-4 sm:gap-x-4">{live.map((event) => <EventCard key={event.id} event={event} />)}</div> : <p className="panel p-4 text-sm text-mist">No live events match these filters.</p>}
            </motion.section>
            <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-labelledby="sports-upcoming-title" className="py-5 sm:py-8">
              <div className="mb-4"><SectionHeading id="sports-upcoming-title" title="Upcoming events" /></div>
              {upcoming.length ? <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-3 xl:grid-cols-4 sm:gap-x-4">{upcoming.map((event) => <EventCard key={event.id} event={event} />)}</div> : <p className="panel p-4 text-sm text-mist">No upcoming events match these filters.</p>}
            </motion.section>
            <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-labelledby="sports-competitions-title" className="py-5 sm:py-8">
              <div className="mb-4"><SectionHeading id="sports-competitions-title" title="Competitions" /></div>
              {competitions.length ? (
                <div className="flex flex-wrap gap-2">
                  {competitions.map((name) => <MotionButton key={name} type="button" whileTap={{ scale: 0.96 }} transition={{ duration: 0.12 }} onClick={() => setQuery(name)} className="chip chip-idle">{name}</MotionButton>)}
                </div>
              ) : <p className="panel p-4 text-sm text-mist">No competition names are available for these events.</p>}
            </motion.section>
            {filtered.length === 0 && <EmptyState title={events.length ? "No events found" : "No sports events yet"} description={events.length ? "Try another sport, status, or search term." : "No events are available from the sports provider right now."} />}
          </>
        )}
      </div>
    </div>
  );
}

export function SportsLeaguePage() {
  const { slug = "" } = useParams();
  const [league, setLeague] = useState<SportsLeague | null>(null);
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useDocumentTitle(league?.title || "Football League");

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/site-content").then((response) => {
        if (!response.ok) throw new Error("League details could not be loaded.");
        return response.json();
      }),
      getSportsEvents(),
    ]).then(([contentResult, sportsResult]) => {
      if (!active) return;
      const sections: SportsLeagueSection[] = contentResult.content?.sportsLeagueSections ?? [];
      const selected = sections.flatMap((section) => section.leagues).find((item) => item.slug === slug);
      if (!selected) throw new Error("League not found.");
      setLeague(selected);
      setEvents(selected.competition.trim() ? sportsResult.events.filter((event) =>
        event.sport === "Football" &&
        (event.competition || event.league).toLocaleLowerCase() === selected.competition.trim().toLocaleLowerCase() &&
        event.status !== "ended",
      ).sort((a, b) => (Date.parse(a.startTime ?? "") || Number.MAX_SAFE_INTEGER) - (Date.parse(b.startTime ?? "") || Number.MAX_SAFE_INTEGER)) : []);
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : "League could not be loaded.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug]);

  return <main className="sports-page min-h-screen">
    {loading ? <div role="status" aria-label="Loading league" aria-busy="true">
      <div className="aspect-video bg-dusk sm:aspect-[2.85/1]">
        <SkeletonBox className="h-full w-full rounded-none" />
      </div>
      <section className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
        <SkeletonBox className="h-7 w-56 rounded" />
        <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-7 sm:gap-x-4 md:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => <div key={item}>
            <SkeletonBox className="aspect-video w-full rounded-card" />
            <SkeletonBox className="mt-3 h-4 w-3/4 rounded" />
            <SkeletonBox className="mt-2 h-4 w-1/2 rounded" />
          </div>)}
        </div>
      </section>
    </div>
      : error || !league ? <div className="mx-auto max-w-7xl px-4 py-10"><EmptyState title="League unavailable" description={error || "League not found."} action={<Link to="/sports" className="btn-secondary">Back to Sports</Link>} /></div>
      : <>
        <motion.header initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }} aria-label={`${league.title} backdrop`} className="relative aspect-video overflow-hidden border-b border-line bg-dusk sm:aspect-[2.85/1]">
          {league.backdropUrl && <picture className="absolute inset-0">
            {league.mobileBackdropUrl && <source media="(max-width: 639px)" srcSet={league.mobileBackdropUrl} />}
            <img src={league.backdropUrl} alt="" width="1600" height="561" fetchPriority="high" className="h-full w-full object-cover" />
          </picture>}
          <h1 className="sr-only">{league.title}</h1>
        </motion.header>
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
          <SectionHeading title="Live and upcoming matches" />
          {events.length ? <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-7 sm:gap-x-4 md:grid-cols-3 xl:grid-cols-4">{events.map((event) => <EventCard key={event.id} event={event} />)}</div>
            : <p className="panel mt-5 p-4 text-sm text-mist">Belum ada pertandingan live atau mendatang di kompetisi ini.</p>}
        </motion.section>
      </>}
  </main>;
}

export function SportsWatchPage() {
  const { eventId = "" } = useParams();
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [error, setError] = useState(false);
  useDocumentTitle("Sports event");

  useEffect(() => {
    let active = true;
    getSportsEvents().then((data) => { if (active) setEvents(data.events); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);

  const event = events.find((item) => item.id === eventId);
  const related = events.filter((item) => item.id !== eventId && item.status === "upcoming").sort((a, b) => (Date.parse(a.startTime ?? "") || Number.MAX_SAFE_INTEGER) - (Date.parse(b.startTime ?? "") || Number.MAX_SAFE_INTEGER)).slice(0, 4);

  return (
    <div className="sports-page min-h-screen">
      <div className="mx-auto max-w-7xl px-4 pb-10 pt-4 sm:px-6 sm:pb-12 sm:pt-6">
        <Link to="/sports" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-mist underline-offset-4 hover:text-paper hover:underline">
          <span aria-hidden="true">←</span> Sports
        </Link>
        {error && <EmptyState title="Event unavailable" description="The sports event provider could not be reached. Try again from the Sports page." action={<Link to="/sports" className="btn-secondary">Back to Sports</Link>} />}
        {!error && !event && (
          <div role="status" aria-busy="true" className="mt-1">
            <SectionHeading title="Loading event details" />
            <div className="mt-3 aspect-video rounded-panel bg-dusk" />
          </div>
        )}
        {event && (
          <>
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="mt-1 flex flex-wrap items-end justify-between gap-x-5 gap-y-2">
              <h1 className="min-w-0 flex-1 font-display text-2xl font-bold leading-tight tracking-tight text-paper sm:text-3xl">{event.title}</h1>
              <p className="text-xs font-medium text-mist sm:pb-1 sm:text-sm">{[event.competition, event.league, event.sport, event.status === "live" ? "Live now" : eventWhen(event.startTime, event.timezone)].filter(Boolean).join(" · ")}</p>
            </motion.div>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="mt-3 grid aspect-video max-h-[72svh] place-items-center overflow-hidden rounded-panel border border-line bg-night sm:mt-4">
              {event.authorizedPlaybackUrl ? (
                <iframe title={`${event.title} video player`} src={event.authorizedPlaybackUrl} width="1280" height="720" allow="fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="h-full w-full border-0" />
              ) : (
                <div className="px-6 py-12 text-center">
                  <h2 className="font-display text-xl font-semibold text-paper">Playback unavailable</h2>
                  <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-mist">No authorized playback provider has supplied a stream for this event.</p>
                </div>
              )}
            </motion.div>
            <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-labelledby="sports-related-title" className="py-8">
              <div className="mb-4"><SectionHeading id="sports-related-title" title="Related events" /></div>
              {related.length ? <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-3 xl:grid-cols-4 sm:gap-x-4">{related.map((item) => <EventCard key={item.id} event={item} />)}</div> : <p className="panel p-4 text-sm text-mist">No related upcoming events are listed.</p>}
            </motion.section>
          </>
        )}
      </div>
    </div>
  );
}

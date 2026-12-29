import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { Link, useParams } from "react-router-dom";
import EmptyState from "../components/EmptyState";
import SportsEventArt from "../components/SportsEventArt";
import SportsSpotlight from "../components/SportsSpotlight";
import { HeroSkeleton, SkeletonBox } from "../components/Skeleton";
import { getSportsEvents } from "../services/sports/sportsApi";
import { DEFAULT_SITE_CONTENT, type SportsLeague, type SportsLeagueSection, type SportsSpotlightConfig } from "../api/siteConfig";
import { SPORTS, type SportsEvent, type Sport } from "../services/sports/sportsTypes";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const MotionLink = motion.create(Link);
const MotionButton = motion.create("button");
const COMPETITION_PAGE_SIZE = 6;
const COMPETITION_EVENT_LIMIT = 4;

type CompetitionGroup = {
  key: string;
  competition: string;
  sport: string;
  country?: string;
  events: SportsEvent[];
};

type RegionDisplayNames = { of: (code: string) => string | undefined };
let regionNames: RegionDisplayNames | null | undefined;

function regionName(code?: string) {
  if (!code) return "";
  if (regionNames === undefined) {
    try {
      const DisplayNames = (Intl as unknown as {
        DisplayNames?: new (locales?: string[], options?: { type: "region" }) => RegionDisplayNames;
      }).DisplayNames;
      regionNames = DisplayNames ? new DisplayNames(undefined, { type: "region" }) : null;
    } catch {
      regionNames = null;
    }
  }
  let label: string | undefined;
  try {
    label = regionNames?.of(code);
  } catch {
    return code;
  }
  return label && label !== code ? label : code;
}

function dateKey(date: Date) {
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function eventDateKey(event: SportsEvent) {
  if (!event.startTime) return "";
  const date = new Date(event.startTime);
  return Number.isNaN(date.getTime()) ? "" : dateKey(date);
}

function offsetDateKey(offset: number) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return dateKey(date);
}

function eventWhen(date?: string, timezone?: string) {
  if (!date) return "Schedule not provided";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(timezone ? { timeZone: timezone } : {}),
  }).format(new Date(date));
}

function eventClock(value?: string) {
  if (!value) return "TBD";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "TBD";
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

function eventShortDate(value?: string) {
  if (!value) return "Date TBD";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date TBD";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(date);
}

function dateChipLabel(key: string, todayKey: string, tomorrowKey: string) {
  const date = new Date(`${key}T12:00:00`);
  if (Number.isNaN(date.getTime())) return key;
  const short = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(date);
  if (key === todayKey) return `Today, ${short}`;
  if (key === tomorrowKey) return `Tomorrow, ${short}`;
  return new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" }).format(date);
}

function startTimestamp(event: SportsEvent) {
  const value = event.startTime ? Date.parse(event.startTime) : Number.NaN;
  return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
}

function UpcomingEventRow({ event }: { event: SportsEvent }) {
  return (
    <li className="min-w-0">
      <Link
        to={`/sports/watch/${encodeURIComponent(event.id)}`}
        className="group flex min-h-12 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/[0.06] focus-visible:bg-white/[0.06]"
      >
        <time dateTime={event.startTime} className="w-12 shrink-0 text-right">
          <span className="block font-display text-base font-bold leading-tight tabular-nums text-paper">{eventClock(event.startTime)}</span>
          <span className="mt-0.5 block text-[11px] leading-tight text-mist">{eventShortDate(event.startTime)}</span>
        </time>
        <span aria-hidden="true" className="h-8 w-px shrink-0 bg-line" />
        <span className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-5 text-paper transition-colors group-hover:text-clixText">{event.title}</span>
      </Link>
    </li>
  );
}

function EventCard({ event }: { event: SportsEvent }) {
  const [thumbnailFailed, setThumbnailFailed] = useState(false);

  return (
    <article className="glass group min-w-0 rounded-card p-2.5">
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
          <div className="h-full w-full transition duration-200 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100">
            {event.thumbnail && !thumbnailFailed ? (
              <img src={event.thumbnail} alt="" width="480" height="270" loading="lazy" decoding="async" onError={() => setThumbnailFailed(true)} className="h-full w-full object-cover" />
            ) : (
              <SportsEventArt event={event} />
            )}
          </div>
          {event.status === "live" && <span className="absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded-full bg-clix px-2.5 py-1 text-xs font-semibold text-paper shadow-sm">Live</span>}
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
    let frame = 0;
    let lastStart = true;
    let lastEnd = false;
    const update = () => {
      frame = 0;
      const start = element.scrollLeft <= 4;
      const end = element.scrollLeft + element.clientWidth >= element.scrollWidth - 4;
      if (start !== lastStart) {
        lastStart = start;
        setAtStart(start);
      }
      if (end !== lastEnd) {
        lastEnd = end;
        setAtEnd(end);
      }
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    element.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      element.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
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
      <div className="hidden gap-2 sm:flex">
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
        return <Link key={league.id} to={`/sports/league/${encodeURIComponent(league.slug)}`} aria-label={`Open ${league.title}`} className="glass group relative block aspect-video w-[min(68vw,15rem)] shrink-0 snap-start overflow-hidden rounded-card transition-colors hover:border-lineStrong sm:w-64 lg:w-72">
          {cardBackdrop && <picture className="absolute inset-0">
            {league.mobileBackdropUrl && !league.cardBackdropUrl && <source media="(max-width: 639px)" srcSet={league.mobileBackdropUrl} />}
            <img src={cardBackdrop} alt="" width="1280" height="720" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
          </picture>}
          <div className="absolute inset-x-0 bottom-0 flex h-1/2 items-end justify-center bg-gradient-to-t from-night/70 via-night/20 to-transparent px-4 pb-3 sm:pb-4">
            {league.logoUrl
              ? <img src={league.logoUrl} alt="" width="500" height="200" loading="lazy" className="max-h-full max-w-[72%] object-contain drop-shadow-[0_2px_10px_rgba(9,8,26,0.9)]" />
              : <span className="text-center font-display text-sm font-bold text-paper drop-shadow-[0_2px_8px_rgba(9,8,26,0.9)] sm:text-base">{league.title}</span>}
          </div>
        </Link>;
      })}
    </div>
  </motion.section>;
}

export function SportsPage() {
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sport, setSport] = useState<Sport | "all">("all");
  const [status, setStatus] = useState<"all" | "live" | "upcoming">("all");
  const [dateFilter, setDateFilter] = useState("all");
  const [visibleCompetitions, setVisibleCompetitions] = useState(COMPETITION_PAGE_SIZE);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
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

  const sportEvents = useMemo(
    () => events.filter((event) => sport === "all" || event.sport === sport),
    [events, sport],
  );
  const live = useMemo(
    () => sportEvents.filter((event) => event.status === "live").sort((a, b) => startTimestamp(a) - startTimestamp(b)),
    [sportEvents],
  );
  const allUpcoming = useMemo(() => {
    const now = Date.now();
    return sportEvents
      .filter((event) => event.status === "upcoming" && startTimestamp(event) >= now)
      .sort((a, b) => startTimestamp(a) - startTimestamp(b));
  }, [sportEvents]);
  const dateOptions = useMemo(
    () => [...new Set(allUpcoming.map(eventDateKey).filter(Boolean))].sort(),
    [allUpcoming],
  );
  const activeDate = dateFilter === "all" || dateOptions.includes(dateFilter) ? dateFilter : "all";
  const upcoming = useMemo(
    () => activeDate === "all" ? allUpcoming : allUpcoming.filter((event) => eventDateKey(event) === activeDate),
    [activeDate, allUpcoming],
  );
  const competitionGroups = useMemo(() => {
    const groups = new Map<string, CompetitionGroup>();
    for (const event of upcoming) {
      const competition = event.competition || event.league || "Other events";
      const key = `${event.leagueId || competition}::${event.sport}`;
      const group = groups.get(key);
      if (group) group.events.push(event);
      else groups.set(key, { key, competition, sport: event.sport, country: event.leagueCountry, events: [event] });
    }
    return [...groups.values()];
  }, [upcoming]);
  const shownGroups = competitionGroups.slice(0, visibleCompetitions);
  const todayKey = dateKey(new Date());
  const tomorrowKey = offsetDateKey(1);
  const showLive = status === "all" || status === "live";
  const showUpcoming = status === "all" || status === "upcoming";

  useEffect(() => {
    setVisibleCompetitions(COMPETITION_PAGE_SIZE);
    setExpandedGroups(new Set());
  }, [activeDate, sport, status]);

  const toggleGroup = (key: string) => {
    setExpandedGroups((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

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
            <div className="mt-4 space-y-3">
              {Array.from({ length: 2 }, (_, index) => (
                <div key={index} className="glass rounded-panel p-3 sm:p-4">
                  <div className="flex items-start justify-between gap-3 border-b border-line/80 pb-3">
                    <div>
                      <SkeletonBox className="h-4 w-40 rounded" />
                      <SkeletonBox className="mt-2 h-3 w-20 rounded" />
                    </div>
                    <SkeletonBox className="h-3 w-14 rounded" />
                  </div>
                  <div className="mt-1.5 grid gap-x-3 lg:grid-cols-2">
                    {Array.from({ length: 4 }, (_, row) => (
                      <div key={row} className="flex min-h-12 items-center gap-3 px-2 py-1.5">
                        <SkeletonBox className="h-8 w-12 shrink-0 rounded" />
                        <SkeletonBox className="h-4 flex-1 rounded" />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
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
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            {SPORTS.map((item) => (
              <MotionButton key={item} type="button" whileTap={{ scale: 0.96 }} transition={{ duration: 0.12 }} aria-pressed={sport === item} onClick={() => setSport(sport === item ? "all" : item)} className={`chip ${sport === item ? "chip-active" : "chip-idle"}`}>
                {item}
              </MotionButton>
            ))}
          </div>
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-label="Filter by event status" className="border-b border-line pb-5 sm:pb-8">
          <div className="flex flex-wrap gap-2" aria-label="Filter by event status">
            {(["all", "live", "upcoming"] as const).map((item) => (
              <MotionButton key={item} type="button" whileTap={{ scale: 0.96 }} transition={{ duration: 0.12 }} aria-pressed={status === item} onClick={() => setStatus(item)} className={`chip ${status === item ? "chip-active" : "chip-idle"}`}>
                {item === "all" ? "All events" : item === "live" ? "Live now" : "Upcoming"}
              </MotionButton>
            ))}
          </div>
        </motion.section>

        {!loading && !error && (
          events.length === 0 ? (
            <EmptyState title="No sports events yet" description="No events are available from the sports provider right now." />
          ) : sportEvents.length === 0 ? (
            <EmptyState title="No events found" description="Try another sport or show all sports." />
          ) : (
            <>
              {showLive && <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-labelledby="sports-live-title" className="py-5 sm:py-8">
                <div className="mb-4"><SectionHeading id="sports-live-title" title="Live now" /></div>
                {live.length ? <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-3 xl:grid-cols-4 sm:gap-x-4">{live.map((event) => <EventCard key={event.id} event={event} />)}</div> : <p className="panel p-4 text-sm text-mist">No live events match these filters.</p>}
              </motion.section>}
              {showUpcoming && <motion.section initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.3 }} aria-labelledby="sports-upcoming-title" className="py-5 sm:py-8">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                  <SectionHeading id="sports-upcoming-title" title="Upcoming events" />
                  {upcoming.length > 0 && <p className="text-sm tabular-nums text-mist" aria-live="polite">{upcoming.length} {upcoming.length === 1 ? "event" : "events"}</p>}
                </div>
                {upcoming.length ? (
                  <>
                    {dateOptions.length > 1 && (
                      <div role="group" aria-label="Filter upcoming events by date" className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
                        {["all", ...dateOptions].map((key) => (
                          <MotionButton key={key} type="button" whileTap={{ scale: 0.96 }} transition={{ duration: 0.12 }} aria-pressed={activeDate === key} onClick={() => setDateFilter(key)} className={`chip ${activeDate === key ? "chip-active" : "chip-idle"}`}>
                            {key === "all" ? "All dates" : dateChipLabel(key, todayKey, tomorrowKey)}
                          </MotionButton>
                        ))}
                      </div>
                    )}
                    <div className="space-y-3">
                      {shownGroups.map((group) => {
                        const expanded = expandedGroups.has(group.key);
                        const visibleEvents = expanded ? group.events : group.events.slice(0, COMPETITION_EVENT_LIMIT);
                        const country = regionName(group.country);
                        const headingLabel = [group.competition, country, group.sport].filter(Boolean).join(" · ");
                        return (
                          <section key={group.key} aria-label={headingLabel} className="glass rounded-panel p-3 sm:p-4">
                            <div className="flex items-start justify-between gap-3 border-b border-line/80 pb-2.5">
                              <div className="min-w-0">
                                <h3 className="truncate font-display text-[15px] font-bold leading-5 text-paper">{group.competition}</h3>
                                <p className="mt-0.5 text-xs leading-4 text-mist">{group.sport}{country ? ` · ${country}` : ""}</p>
                              </div>
                              <span className="shrink-0 pt-0.5 text-xs tabular-nums text-mist">{group.events.length} {group.events.length === 1 ? "event" : "events"}</span>
                            </div>
                            <ul aria-label={`${group.competition} upcoming events`} className="mt-1.5 grid gap-x-3 lg:grid-cols-2">
                              {visibleEvents.map((event) => <UpcomingEventRow key={event.id} event={event} />)}
                            </ul>
                            {group.events.length > COMPETITION_EVENT_LIMIT && (
                              <button type="button" aria-expanded={expanded} onClick={() => toggleGroup(group.key)} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-clixText underline-offset-4 hover:underline">
                                {expanded ? "Show fewer" : `Show all ${group.events.length} events`}
                              </button>
                            )}
                          </section>
                        );
                      })}
                    </div>
                    {competitionGroups.length > COMPETITION_PAGE_SIZE && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <p role="status" className="text-xs tabular-nums text-mist">Showing {shownGroups.length} of {competitionGroups.length} competitions</p>
                        {shownGroups.length < competitionGroups.length && (
                          <button type="button" onClick={() => setVisibleCompetitions((count) => count + COMPETITION_PAGE_SIZE)} className="btn-secondary px-5">
                            Show more competitions
                          </button>
                        )}
                      </div>
                    )}
                  </>
                ) : <p className="panel p-4 text-sm text-mist">No upcoming events match these filters.</p>}
              </motion.section>}
            </>
          )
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
      const competition = selected.competition.trim().toLocaleLowerCase();
      const region = selected.region.trim().toUpperCase();
      setEvents(competition ? sportsResult.events.filter((event) =>
        (event.competition || event.league).toLocaleLowerCase() === competition &&
        (!region || event.leagueCountry?.toUpperCase() === region) &&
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
  const [playerAttempt, setPlayerAttempt] = useState(0);
  const [playerFailed, setPlayerFailed] = useState(false);
  const playerRetries = useRef(0);
  useDocumentTitle("Sports event");

  useEffect(() => {
    let active = true;
    getSportsEvents().then((data) => { if (active) setEvents(data.events); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    playerRetries.current = 0;
    setPlayerFailed(false);
    setPlayerAttempt(0);
  }, [eventId]);

  useEffect(() => {
    const onEmbedMessage = (message: MessageEvent) => {
      if (message.origin !== "https://sports4u.st") return;
      const data = message.data as { source?: string; type?: string; message?: string } | null;
      if (!data || data.source !== "sports4u-embed" || data.type !== "error") return;
      if (!/hls\.js|Could not start stream/i.test(data.message ?? "")) return;
      // The embed caches its rejected hls.js promise, so its own Try again button cannot recover; remount the iframe instead.
      if (playerRetries.current < 2) {
        playerRetries.current += 1;
        setPlayerAttempt((attempt) => attempt + 1);
      } else {
        setPlayerFailed(true);
      }
    };
    window.addEventListener("message", onEmbedMessage);
    return () => window.removeEventListener("message", onEmbedMessage);
  }, []);

  const event = events.find((item) => item.id === eventId);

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
              <p className="text-xs font-medium text-mist sm:pb-1 sm:text-sm">{[event.competition || event.league, event.sport, event.status === "live" ? "Live now" : eventWhen(event.startTime, event.timezone)].filter(Boolean).join(" · ")}</p>
            </motion.div>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="glass-strong mx-auto mt-3 grid aspect-video w-full max-w-4xl place-items-center overflow-hidden rounded-panel sm:mt-4">
              {event.authorizedPlaybackUrl ? (
                <iframe key={playerAttempt} title={`${event.title} video player`} src={event.authorizedPlaybackUrl} width="1280" height="720" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="h-full w-full border-0" />
              ) : (
                <div className="px-6 py-12 text-center">
                  <h2 className="font-display text-xl font-semibold text-paper">Playback unavailable</h2>
                  <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-mist">No authorized playback provider has supplied a stream for this event.</p>
                </div>
              )}
            </motion.div>
            {playerFailed && event.authorizedPlaybackUrl && (
              <div role="alert" className="glass mx-auto mt-3 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-xl p-3 text-sm">
                <p className="text-mist">The player could not load hls.js from its CDN.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => { playerRetries.current = 0; setPlayerFailed(false); setPlayerAttempt((attempt) => attempt + 1); }} className="btn-secondary">Reload player</button>
                  <a href={`https://sports4u.st/play/${encodeURIComponent(event.id)}`} target="_blank" rel="noreferrer" className="btn-secondary">Open on sports4u.st</a>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

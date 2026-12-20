import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Link, useParams } from "react-router-dom";
import EmptyState from "../components/EmptyState";
import SportsSpotlight from "../components/SportsSpotlight";
import { HeroSkeleton, MediaRowSkeleton } from "../components/Skeleton";
import { getSportsEvents } from "../services/sports/sportsApi";
import { DEFAULT_SITE_CONTENT, type SportsSpotlightConfig } from "../api/siteConfig";
import { SPORTS, type SportsEvent, type Sport } from "../services/sports/sportsTypes";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const MotionLink = motion.create(Link);

function eventWhen(date?: string, timezone?: string) {
  if (!date) return "Schedule not provided";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(timezone ? { timeZone: timezone } : {}),
  }).format(new Date(date));
}

function EventCard({ event }: { event: SportsEvent }) {
  return (
    <article className="group min-w-0">
      <MotionLink
        to={`/sports/watch/${encodeURIComponent(event.id)}`}
        whileHover={{ y: -4 }}
        whileTap={{ scale: 0.985 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        className="block rounded-card"
      >
        <div className="relative aspect-video overflow-hidden rounded-card bg-dusk ring-1 ring-paper/10 transition duration-200 group-hover:ring-paper/30">
          {event.thumbnail && (
            <img src={event.thumbnail} alt="" width="480" height="270" loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.04]" />
          )}
          {!event.thumbnail && <span className="absolute inset-0 grid place-items-center font-display text-sm font-semibold text-mist">{event.sport}</span>}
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

export function SportsPage() {
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sport, setSport] = useState<Sport | "all">("all");
  const [status, setStatus] = useState<"all" | "live" | "upcoming">("all");
  const [spotlightConfig, setSpotlightConfig] = useState<SportsSpotlightConfig[]>(DEFAULT_SITE_CONTENT.sportsSpotlight);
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
        <SportsSpotlight events={events} config={spotlightConfig} />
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

        {!loading && !error && spotlightConfig.some((slide) => slide.type === "league") && <section aria-labelledby="football-leagues-title" className="py-5 sm:py-8">
          <div className="mb-4"><SectionHeading id="football-leagues-title" title="Football League" /></div>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {spotlightConfig.filter((slide) => slide.type === "league").map((league) => {
              const matches = events.filter((event) => event.sport === "Football" && (event.competition || event.league).toLocaleLowerCase() === league.competition.trim().toLocaleLowerCase());
              return <article key={league.id} className="overflow-hidden rounded-panel border border-line bg-dusk">
                <button type="button" onClick={() => setQuery(league.competition)} aria-label={`Show ${league.competition} matches`} className="group relative flex aspect-video w-full items-center justify-center overflow-hidden bg-night p-5 text-left">
                  {league.backdropUrl && <img src={league.backdropUrl} alt="" width="1280" height="720" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-[1.03]" />}
                  <span className="absolute inset-0 bg-night/55" aria-hidden="true" />
                  {league.logoUrl ? <img src={league.logoUrl} alt={league.competition} width="500" height="160" loading="lazy" className="relative max-h-full max-w-full object-contain" /> : <span className="relative font-display text-xl font-bold">{league.competition}</span>}
                </button>
                <div className="p-4"><h3 className="font-display text-lg font-bold">{league.competition}</h3><p className="mt-1 text-sm text-mist">{matches.length} matches</p>
                  {matches.length > 0 && <div className="mt-4 grid gap-5 sm:grid-cols-2">{matches.map((event) => <EventCard key={event.id} event={event} />)}</div>}
                  {matches.length === 0 && <p className="mt-3 text-sm text-mist">Belum ada pertandingan untuk kompetisi ini.</p>}
                </div>
              </article>;
            })}
          </div>
        </section>}

        <section aria-labelledby="sports-categories-title" className="py-5 sm:py-8">
          <div className="mb-4 flex items-end justify-between gap-3">
            <SectionHeading id="sports-categories-title" title="Sports categories" />
            {sport !== "all" && <button type="button" onClick={() => setSport("all")} className="min-h-11 text-sm font-medium text-mist underline-offset-4 hover:text-paper hover:underline">Show all</button>}
          </div>
          <div className="flex flex-wrap gap-2">
            {SPORTS.map((item) => (
              <button key={item} type="button" aria-pressed={sport === item} onClick={() => setSport(sport === item ? "all" : item)} className={`chip ${sport === item ? "chip-active" : "chip-idle"}`}>
                {item}
              </button>
            ))}
          </div>
        </section>

        <section aria-label="Search and filters" className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between sm:pb-8">
          <label className="grid w-full max-w-md gap-1.5 text-sm font-semibold text-paper" htmlFor="sports-search">
            <span>Search events, teams, or competitions</span>
            <input id="sports-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search sports" className="min-h-11 rounded-lg border border-lineStrong bg-dusk px-3 font-normal text-paper placeholder:text-mist" />
          </label>
          <div className="flex flex-wrap gap-2" aria-label="Filter by event status">
            {(["all", "live", "upcoming"] as const).map((item) => (
              <button key={item} type="button" aria-pressed={status === item} onClick={() => setStatus(item)} className={`chip ${status === item ? "chip-active" : "chip-idle"}`}>
                {item === "all" ? "All events" : item === "live" ? "Live now" : "Upcoming"}
              </button>
            ))}
          </div>
        </section>

        {!loading && !error && (
          <>
            <section aria-labelledby="sports-live-title" className="py-5 sm:py-8">
              <div className="mb-4"><SectionHeading id="sports-live-title" title="Live now" /></div>
              {live.length ? <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-3 xl:grid-cols-4 sm:gap-x-4">{live.map((event) => <EventCard key={event.id} event={event} />)}</div> : <p className="panel p-4 text-sm text-mist">No live events match these filters.</p>}
            </section>
            <section aria-labelledby="sports-upcoming-title" className="py-5 sm:py-8">
              <div className="mb-4"><SectionHeading id="sports-upcoming-title" title="Upcoming events" /></div>
              {upcoming.length ? <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-3 xl:grid-cols-4 sm:gap-x-4">{upcoming.map((event) => <EventCard key={event.id} event={event} />)}</div> : <p className="panel p-4 text-sm text-mist">No upcoming events match these filters.</p>}
            </section>
            <section aria-labelledby="sports-competitions-title" className="py-5 sm:py-8">
              <div className="mb-4"><SectionHeading id="sports-competitions-title" title="Competitions" /></div>
              {competitions.length ? (
                <div className="flex flex-wrap gap-2">
                  {competitions.map((name) => <button key={name} type="button" onClick={() => setQuery(name)} className="chip chip-idle">{name}</button>)}
                </div>
              ) : <p className="panel p-4 text-sm text-mist">No competition names are available for these events.</p>}
            </section>
            {filtered.length === 0 && <EmptyState title={events.length ? "No events found" : "No sports events yet"} description={events.length ? "Try another sport, status, or search term." : "No events are available from the sports provider right now."} />}
          </>
        )}
      </div>
    </div>
  );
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
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-28 sm:px-6 sm:pt-32">
        <Link to="/sports" className="mb-5 inline-flex min-h-11 items-center text-sm font-medium text-mist underline-offset-4 hover:text-paper hover:underline">Sports</Link>
        {error && <EmptyState title="Event unavailable" description="The sports event provider could not be reached. Try again from the Sports page." action={<Link to="/sports" className="btn-secondary">Back to Sports</Link>} />}
        {!error && !event && (
          <div role="status" aria-busy="true" className="py-6">
            <SectionHeading title="Loading event details" />
            <div className="mt-5 aspect-video rounded-panel bg-dusk" />
          </div>
        )}
        {event && (
          <>
            <h1 className="font-display text-3xl font-bold tracking-tight text-paper sm:text-5xl">{event.title}</h1>
            <p className="mt-3 text-sm text-mist">{[event.competition, event.league, event.sport, event.status === "live" ? "Live now" : eventWhen(event.startTime, event.timezone)].filter(Boolean).join(" · ")}</p>
            <div className="mt-6 grid aspect-video max-h-[72svh] place-items-center overflow-hidden rounded-panel border border-line bg-night">
              {event.authorizedPlaybackUrl ? (
                <iframe title={`${event.title} video player`} src={event.authorizedPlaybackUrl} width="1280" height="720" allow="fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="h-full w-full border-0" />
              ) : (
                <div className="px-6 py-12 text-center">
                  <h2 className="font-display text-xl font-semibold text-paper">Playback unavailable</h2>
                  <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-mist">No authorized playback provider has supplied a stream for this event.</p>
                </div>
              )}
            </div>
            {(event.homeTeam || event.awayTeam) && <p className="mt-5 text-paper">{[event.homeTeam, event.awayTeam].filter(Boolean).join(" vs ")}</p>}
            <section aria-labelledby="sports-related-title" className="py-8">
              <div className="mb-4"><SectionHeading id="sports-related-title" title="Related events" /></div>
              {related.length ? <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-3 xl:grid-cols-4 sm:gap-x-4">{related.map((item) => <EventCard key={item.id} event={item} />)}</div> : <p className="panel p-4 text-sm text-mist">No related upcoming events are listed.</p>}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link, useLocation } from "react-router-dom";
import { posterUrl, profileUrl } from "../api/images";
import { discoverTitles, searchTitlesWithFilters, type TitleSearchFilters } from "../api/titleSearch";
import { api } from "../api/endpoints";
import type { MediaItem } from "../api/transform";
import { pageToItems } from "../api/transform";
import type { MultiSearchItem } from "../api/tmdbTypes";
import { useLanguage } from "../context/Language";
import { useApi } from "../hooks/useApi";
import { useDebounced } from "../hooks/useDebounced";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { errorMessage } from "../utils/errors";
import { formatYear } from "../utils/format";
import { EASE_OUT, listContainer, listItem } from "../utils/motion";
import { getSportsEvents } from "../services/sports/sportsApi";
import type { SportsEvent } from "../services/sports/sportsTypes";
import TmdbImage from "./TmdbImage";

const SEARCH_DEBOUNCE_MS = 350;
const RECENT_SEARCHES_KEY = "iclix:search-recent:v1";
const EMPTY_FILTERS: TitleSearchFilters = {
  mediaType: "all",
  genre: "",
  yearFrom: "",
  yearTo: "",
  rating: "",
  sort: "popularity.desc",
  language: "",
};
const GENRES = [
  "Action", "Adventure", "Animation", "Comedy", "Crime", "Documentary", "Drama",
  "Fantasy", "Horror", "Mystery", "Romance", "Science Fiction", "Thriller",
];
const LANGUAGES = [
  ["", "Any language"], ["en", "English"], ["id", "Indonesian"], ["ja", "Japanese"],
  ["ko", "Korean"], ["es", "Spanish"], ["fr", "French"], ["hi", "Hindi"],
];

function readRecentSearches(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(query: string): string[] {
  const recent = [query, ...readRecentSearches().filter((item) => item.toLowerCase() !== query.toLowerCase())].slice(0, 5);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(recent));
  } catch {
    // Search history remains usable in memory when browser storage is unavailable.
  }
  return recent;
}

function HighlightedTitle({ title, query }: { title: string; query: string }) {
  const trimmed = query.trim();
  if (!trimmed) return title;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = title.split(new RegExp(`(${escaped})`, "ig"));
  return parts.map((part, index) =>
    part.toLowerCase() === trimmed.toLowerCase()
      ? <mark key={index} className="rounded bg-clix/30 text-paper">{part}</mark>
      : part,
  );
}

function titleHref(item: MediaItem) {
  return item.mediaType === "tv" ? `/series/${item.id}` : `/movie/${item.id}`;
}

function useTitleSearch(query: string, enabled: boolean, filters: TitleSearchFilters) {
  const trimmed = query.trim();
  const debounced = useDebounced(trimmed, SEARCH_DEBOUNCE_MS);
  const pending = trimmed !== debounced;
  const state = useApi(
    (signal) => searchTitlesWithFilters(debounced, filters, signal),
    [debounced, filters.mediaType, filters.genre, filters.yearFrom, filters.yearTo, filters.rating, filters.sort, filters.language],
    enabled && debounced.length > 0,
  );

  const active = enabled && trimmed.length > 0;
  return {
    trimmed,
    items: state.data ?? [],
    loading: active && (pending || state.loading),
    error: active && !pending ? state.error : null,
    code: active && !pending ? state.code : null,
    reload: state.reload,
  };
}

function usePeopleSearch(query: string, enabled: boolean) {
  const trimmed = query.trim();
  const debounced = useDebounced(trimmed, SEARCH_DEBOUNCE_MS);
  const pending = trimmed !== debounced;
  const state = useApi(
    (signal) => api.search(debounced, "person", 1, signal),
    [debounced],
    enabled && debounced.length > 0,
  );
  return {
    items: enabled && !pending ? state.data?.results.filter((item) => item.media_type === "person") ?? [] : [],
    loading: enabled && trimmed.length > 0 && (pending || state.loading),
    error: enabled && !pending ? state.error : null,
    reload: state.reload,
  };
}

function useDiscovery(enabled: boolean, filters: TitleSearchFilters) {
  const filtered = Boolean(filters.genre || filters.yearFrom || filters.yearTo || filters.rating || filters.language || filters.sort !== "popularity.desc");
  const state = useApi(async (signal) => {
    if (filtered) return discoverTitles(filters, signal);
    const [movies, series] = await Promise.all([api.popularMovies(signal), api.popularTv(signal)]);
    if (!movies.ok) return movies;
    if (!series.ok) return series;
    return {
      ok: true as const,
      data: [
        ...(filters.mediaType !== "tv" ? pageToItems(movies.data, "movie", 8) ?? [] : []),
        ...(filters.mediaType !== "movie" ? pageToItems(series.data, "tv", 8) ?? [] : []),
      ],
    };
  }, [filters.mediaType, filters.genre, filters.yearFrom, filters.yearTo, filters.rating, filters.sort, filters.language], enabled);
  return state;
}

function useSportsEventSearch(query: string, enabled: boolean) {
  const trimmed = query.trim();
  const debounced = useDebounced(trimmed, SEARCH_DEBOUNCE_MS);
  const pending = trimmed !== debounced;
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!enabled || !debounced) {
      setEvents([]);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    getSportsEvents(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        const term = debounced.toLocaleLowerCase();
        setEvents(data.events.filter((event) =>
          event.status !== "ended" &&
          [event.title, event.homeTeam, event.awayTeam, event.league, event.competition, event.sport]
            .some((value) => value?.toLocaleLowerCase().includes(term)),
        ).slice(0, 8));
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "Sports events could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [debounced, enabled, retryKey]);

  return {
    events: enabled && !pending ? events : [],
    loading: enabled && trimmed.length > 0 && (pending || loading),
    error: enabled && !pending ? error : null,
    retry: () => setRetryKey((value) => value + 1),
  };
}

interface ResultsPanelProps {
  panelId: string;
  panelRef: RefObject<HTMLDivElement>;
  inputRef: RefObject<HTMLInputElement>;
  items: MediaItem[];
  loading: boolean;
  error: string | null;
  code: string | null;
  onRetry: () => void;
  sportsEvents: SportsEvent[];
  sportsLoading: boolean;
  sportsError: string | null;
  onRetrySports: () => void;
  query: string;
  people: MultiSearchItem[];
  peopleLoading: boolean;
  peopleError: string | null;
  onRetryPeople: () => void;
  discovery: MediaItem[];
  discoveryLoading: boolean;
  recent: string[];
  onPickRecent: (query: string) => void;
  onClearRecent: () => void;
  filters: TitleSearchFilters;
  onFiltersChange: (next: TitleSearchFilters) => void;
  filtersOpen: boolean;
  onToggleFilters: () => void;
  onClearFilters: () => void;
  onNavigate: () => void;
  className: string;
}

function SearchResultsPanel({
  panelId,
  panelRef,
  inputRef,
  items,
  loading,
  error,
  code,
  onRetry,
  sportsEvents,
  sportsLoading,
  sportsError,
  onRetrySports,
  query,
  people,
  peopleLoading,
  peopleError,
  onRetryPeople,
  discovery,
  discoveryLoading,
  recent,
  onPickRecent,
  onClearRecent,
  filters,
  onFiltersChange,
  filtersOpen,
  onToggleFilters,
  onClearFilters,
  onNavigate,
  className,
}: ResultsPanelProps) {
  const { lang, copy } = useLanguage();

  const moveFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!(event.target instanceof HTMLAnchorElement)) return;
    const links = Array.from(
      panelRef.current?.querySelectorAll<HTMLAnchorElement>("a[data-search-link]") ?? [],
    );
    if (links.length === 0) return;
    event.preventDefault();
    if (event.key === "ArrowDown") {
      const current = links.indexOf(document.activeElement as HTMLAnchorElement);
      (links[current + 1] ?? links[0]).focus();
      return;
    }
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (current <= 0) inputRef.current?.focus();
    else links[current - 1].focus();
  };

  const isLoading = loading || sportsLoading || peopleLoading || (!query && discoveryLoading);
  const resultCount = items.length + sportsEvents.length + people.length;
  const stateKey = isLoading ? "loading" : error || sportsError || peopleError ? "error" : resultCount === 0 ? "empty" : "results";
  const activeFilters = [
    filters.mediaType !== "all" ? { key: "mediaType" as const, label: filters.mediaType === "movie" ? copy.search.movies : copy.search.tv } : null,
    filters.genre ? { key: "genre" as const, label: filters.genre } : null,
    filters.yearFrom || filters.yearTo ? { key: "yearFrom" as const, label: `${filters.yearFrom || "…"}–${filters.yearTo || "…"}` } : null,
    filters.rating ? { key: "rating" as const, label: `${filters.rating}+` } : null,
    filters.sort !== "popularity.desc" ? { key: "sort" as const, label: filters.sort === "vote_average.desc" ? copy.search.highestRated : filters.sort === "release_date.desc" ? copy.search.latest : copy.search.oldest } : null,
    filters.language ? { key: "language" as const, label: LANGUAGES.find(([code]) => code === filters.language)?.[1] ?? filters.language } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  const changeFilter = (key: keyof TitleSearchFilters, value: string) =>
    onFiltersChange({ ...filters, [key]: value });

  return (
    <motion.div
      ref={panelRef}
      id={panelId}
      onKeyDown={moveFocus}
      layout
      initial={{ opacity: 0, y: -6, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.985 }}
      transition={{ duration: 0.18, ease: EASE_OUT, layout: { duration: 0.2, ease: EASE_OUT } }}
      className={`glass-strong overflow-hidden rounded-panel ${className}`}
      >
      {resultCount > 0 && (
        <p className="sr-only" role="status">
          {copy.search.resultCount(resultCount)}
        </p>
      )}
      <div className="border-b border-line px-3 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 truncate text-xs font-semibold text-mist">
            {query ? copy.search.filterResults : copy.search.discover}
          </p>
          <button
            type="button"
            aria-expanded={filtersOpen}
            onClick={onToggleFilters}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-xs font-semibold text-paper transition hover:border-lineStrong hover:bg-white/5"
          >
            {copy.search.filters}
            {activeFilters.length > 0 && <span className="rounded-full bg-clix px-1.5 py-0.5 text-[10px]">{activeFilters.length}</span>}
          </button>
        </div>
        {activeFilters.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {activeFilters.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onFiltersChange({ ...filters, [item.key]: item.key === "mediaType" ? "all" : item.key === "sort" ? "popularity.desc" : "" })}
                aria-label={copy.search.removeFilter(item.label)}
                className="inline-flex min-h-11 items-center gap-1 rounded-full border border-line bg-white/5 px-3 text-[11px] text-paper transition hover:border-lineStrong"
              >
                {item.label}<span aria-hidden="true">×</span>
              </button>
            ))}
            <button type="button" onClick={onClearFilters} className="min-h-11 px-2 text-[11px] font-semibold text-clixText hover:text-paper">
              {copy.search.clearFilters}
            </button>
          </div>
        )}
        {filtersOpen && (
          <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-line pt-3 sm:grid-cols-3">
            <label className="text-[11px] font-medium text-mist">
              {copy.search.contentType}
              <select value={filters.mediaType} onChange={(event) => changeFilter("mediaType", event.target.value)} className="glass-input mt-1 min-h-11 w-full rounded-lg px-2 text-xs text-paper">
                <option value="all">{copy.search.all}</option><option value="movie">{copy.search.movies}</option><option value="tv">{copy.search.tv}</option>
              </select>
            </label>
            <label className="text-[11px] font-medium text-mist">
              {copy.search.genre}
              <select value={filters.genre} onChange={(event) => changeFilter("genre", event.target.value)} className="glass-input mt-1 min-h-11 w-full rounded-lg px-2 text-xs text-paper">
                <option value="">{copy.search.anyGenre}</option>{GENRES.map((genre) => <option key={genre} value={genre}>{genre}</option>)}
              </select>
            </label>
            <label className="text-[11px] font-medium text-mist">
              {copy.search.rating}
              <select value={filters.rating} onChange={(event) => changeFilter("rating", event.target.value)} className="glass-input mt-1 min-h-11 w-full rounded-lg px-2 text-xs text-paper">
                <option value="">{copy.search.anyRating}</option>{["5", "6", "7", "8"].map((rating) => <option key={rating} value={rating}>{rating}+</option>)}
              </select>
            </label>
            <label className="text-[11px] font-medium text-mist">
              {copy.search.fromYear}
              <input type="number" min="1888" max="2035" value={filters.yearFrom} onChange={(event) => changeFilter("yearFrom", event.target.value)} placeholder="Any" className="glass-input mt-1 min-h-11 w-full rounded-lg px-2 text-xs text-paper" />
            </label>
            <label className="text-[11px] font-medium text-mist">
              {copy.search.toYear}
              <input type="number" min="1888" max="2035" value={filters.yearTo} onChange={(event) => changeFilter("yearTo", event.target.value)} placeholder="Any" className="glass-input mt-1 min-h-11 w-full rounded-lg px-2 text-xs text-paper" />
            </label>
            <label className="text-[11px] font-medium text-mist">
              {copy.search.sortBy}
              <select value={filters.sort} onChange={(event) => changeFilter("sort", event.target.value)} className="glass-input mt-1 min-h-11 w-full rounded-lg px-2 text-xs text-paper">
                <option value="popularity.desc">{copy.search.popularity}</option><option value="vote_average.desc">{copy.search.highestRated}</option><option value="release_date.desc">{copy.search.latest}</option><option value="release_date.asc">{copy.search.oldest}</option>
              </select>
            </label>
            <label className="col-span-2 text-[11px] font-medium text-mist sm:col-span-3">
              {copy.search.language}
              <select value={filters.language} onChange={(event) => changeFilter("language", event.target.value)} className="glass-input mt-1 min-h-11 w-full rounded-lg px-2 text-xs text-paper">
                {LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            {activeFilters.length > 0 && <button type="button" onClick={onClearFilters} className="col-span-2 min-h-11 text-left text-xs font-semibold text-clixText hover:text-paper sm:col-span-3">{copy.search.clearFilters}</button>}
          </div>
        )}
      </div>
      <motion.div
        key={stateKey}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15, ease: EASE_OUT }}
      >
        {isLoading && (
          <div role="status" className="flex items-center gap-2.5 px-4 py-4 text-sm text-mist">
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-lineStrong border-t-clixText"
              aria-hidden="true"
            />
            {copy.search.searching}
          </div>
        )}

        {!loading && error && (
          <div role="alert" className="px-4 py-4">
            <p className="font-display text-base font-bold text-paper">{copy.errors.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-mist">
              {errorMessage(lang, code, error)}
            </p>
            <button type="button" onClick={onRetry} className="btn-secondary mt-3 min-h-11 px-4 text-xs">
              {copy.common.retry}
            </button>
          </div>
        )}

        {!sportsLoading && sportsError && (
          <div role="alert" className="border-t border-line px-4 py-4">
            <p className="font-display text-base font-bold text-paper">{copy.errors.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-mist">{sportsError}</p>
            <button type="button" onClick={onRetrySports} className="btn-secondary mt-3 min-h-11 px-4 text-xs">
              {copy.common.retry}
            </button>
          </div>
        )}

        {!isLoading && !error && !sportsError && !peopleError && items.length === 0 && sportsEvents.length === 0 && people.length === 0 && query && (
          <div role="status" className="px-4 py-4">
            <p className="text-sm font-semibold text-paper">{copy.search.noResults}</p>
            <p className="mt-1 text-xs leading-relaxed text-mist">{copy.search.noResultsHint}</p>
          </div>
        )}

        {!query && (
          <div className="grid gap-3 p-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <section aria-label={copy.search.recent}>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-mist">{copy.search.recent}</h3>
                {recent.length > 0 && <button type="button" onClick={onClearRecent} className="min-h-11 text-[11px] text-clixText hover:text-paper">{copy.search.clearRecent}</button>}
              </div>
              {recent.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {recent.map((term) => <button key={term} type="button" onClick={() => onPickRecent(term)} className="min-h-11 max-w-full truncate rounded-full border border-line px-3 text-[11px] text-paper hover:bg-white/10">{term}</button>)}
                </div>
              ) : <p className="text-xs text-mist">{copy.search.noRecent}</p>}
            </section>
            <section aria-label={copy.search.discover}>
              {discoveryLoading ? (
                <p role="status" className="text-xs text-mist">{copy.search.searching}</p>
              ) : discovery.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["movie", "tv"] as const).map((mediaType) => {
                    const group = discovery.filter((item) => item.mediaType === mediaType).slice(0, 4);
                    if (group.length === 0) return null;
                    return (
                      <section key={mediaType} aria-label={mediaType === "movie" ? copy.search.popularMovies : copy.search.popularTv}>
                        <h3 className="mb-1.5 text-xs font-semibold text-mist">{mediaType === "movie" ? copy.search.popularMovies : copy.search.popularTv}</h3>
                        <ul className="grid gap-1.5">
                          {group.map((item) => (
                            <li key={`${item.mediaType}:${item.id}`}>
                              <Link to={titleHref(item)} data-search-link="" onClick={onNavigate} className="flex min-h-12 items-center gap-2 rounded-lg p-1.5 text-xs font-medium text-paper hover:bg-white/10">
                                <TmdbImage kind="poster" src={posterUrl(item.posterPath)} alt="" className="h-10 w-7 shrink-0 rounded object-cover" />
                                <span className="min-w-0 truncate">{item.title}</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              ) : <p className="text-xs text-mist">{copy.search.discoveryUnavailable}</p>}
            </section>
          </div>
        )}

        {items.length > 0 && (
          <>
            <p className="border-b border-line px-4 pb-2 pt-3 text-xs font-medium text-mist">
              {copy.search.moviesAndSeries}
            </p>
            <motion.ul
              aria-label={copy.search.resultsLabel}
              variants={listContainer}
              initial="hidden"
              animate="show"
              className="max-h-[min(24rem,52svh)] overflow-y-auto overscroll-contain p-1.5"
            >
              {items.map((item, index) => {
                const typeLabel = item.mediaType === "tv" ? copy.common.tvLabel : copy.common.movieLabel;
                const year = formatYear(item.date);
                return (
                  <motion.li key={`${item.mediaType}-${item.id}`} variants={listItem} custom={index}>
                    <Link
                      to={titleHref(item)}
                      data-search-link=""
                      onClick={(event) => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                        onNavigate();
                      }}
                      className="flex min-h-[4.5rem] items-center gap-3 rounded-lg px-2.5 py-2 transition hover:bg-white/10 focus-visible:bg-white/10"
                    >
                      <TmdbImage
                        kind="poster"
                        src={posterUrl(item.posterPath)}
                        alt={copy.common.posterAlt(item.title)}
                        className="w-10 shrink-0 rounded-md"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-paper">
                          <HighlightedTitle title={item.title} query={query} />
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-mist">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none ${
                              item.mediaType === "tv"
                                ? "bg-gold text-night"
                                : "bg-clix text-paper"
                            }`}
                          >
                            {typeLabel}
                          </span>
                          {year && <span>{year}</span>}
                          {item.voteAverage > 0 && (
                            <span className="inline-flex items-center gap-1 text-gold">
                              <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor" aria-hidden="true">
                                <path d="M10 1.8l2.5 5.3 5.8.7-4.3 4 1.1 5.7L10 14.6l-5.1 2.9L6 11.8 1.7 7.8l5.8-.7L10 1.8z" />
                              </svg>
                              <span className="sr-only">{copy.common.rating} </span>
                              {item.voteAverage.toFixed(1)}
                            </span>
                          )}
                        </span>
                      </span>
                    </Link>
                  </motion.li>
                );
              })}
            </motion.ul>
          </>
        )}
        {sportsEvents.length > 0 && (
          <section aria-label={copy.search.sportsEvents} className={items.length ? "border-t border-line" : ""}>
            <h3 className="px-4 pb-2 pt-3 text-xs font-medium text-mist">{copy.search.sportsEvents}</h3>
            <ul aria-label={copy.search.sportsEvents} className="max-h-[min(24rem,52svh)] overflow-y-auto p-1.5">
              {sportsEvents.map((event) => (
                <li key={event.id}>
                  <Link
                    to={`/sports/watch/${encodeURIComponent(event.id)}`}
                    data-search-link=""
                    onClick={(click) => {
                      if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
                      onNavigate();
                    }}
                    className="flex min-h-[4.5rem] items-center gap-3 rounded-lg px-2.5 py-2 transition hover:bg-white/10 focus-visible:bg-white/10"
                  >
                    {event.thumbnail ? (
                      <img src={event.thumbnail} alt="" width="64" height="44" loading="lazy" decoding="async" className="h-11 w-16 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span aria-hidden="true" className="glass-soft grid h-11 w-16 shrink-0 place-items-center rounded-md text-xs font-semibold text-mist">{event.sport}</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-paper">{event.title}</span>
                      <span className="mt-1 block truncate text-xs text-mist">
                        {[event.sport, event.competition || event.league, event.status === "live" ? "Live now" : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!peopleLoading && peopleError && !error && (
          <div role="alert" className="border-t border-line px-4 py-3 text-xs text-mist">
            {copy.search.peopleUnavailable}
            <button type="button" onClick={onRetryPeople} className="ml-3 min-h-11 font-semibold text-paper hover:text-clixText">{copy.common.retry}</button>
          </div>
        )}
        {people.length > 0 && (
          <section aria-label={copy.search.peopleSection} className="border-t border-line">
            <h3 className="px-4 pb-2 pt-3 text-xs font-medium text-mist">{copy.search.peopleSection}</h3>
            <ul className="p-1.5">
              {people.slice(0, 6).map((person) => (
                <li key={person.id}>
                  <Link to={`/person/${person.id}`} data-search-link="" onClick={onNavigate} className="flex min-h-14 items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-white/10 focus-visible:bg-white/10">
                    <TmdbImage kind="profile" src={profileUrl(person.profile_path)} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-paper"><HighlightedTitle title={person.name ?? ""} query={query} /></span>
                      <span className="block truncate text-xs text-mist">
                        {person.known_for_department || copy.search.filmIndustry}
                        {person.known_for?.length ? ` · ${person.known_for.slice(0, 2).map((item) => item.title || item.name).filter(Boolean).join(", ")}` : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </motion.div>
    </motion.div>
  );
}

export function DesktopNavSearch({ onClose }: { onClose: (restoreFocus?: boolean) => void }) {
  const { copy } = useLanguage();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<TitleSearchFilters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [recent, setRecent] = useState(readRecentSearches);
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const panelId = useId();
  const search = useTitleSearch(query, true, filters);
  const peopleSearch = usePeopleSearch(query, true);
  const sportsSearch = useSportsEventSearch(query, true);
  const discovery = useDiscovery(!query.trim(), filters);
  const hasQuery = search.trimmed.length > 0;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (formRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      onClose(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose(true);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!hasQuery || search.loading || sportsSearch.loading || peopleSearch.loading) return;
    panelRef.current?.querySelector<HTMLAnchorElement>("a[data-search-link]")?.click();
  };
  const navigate = () => {
    if (query.trim()) setRecent(saveRecentSearch(query.trim()));
    onClose(false);
  };

  return (
    <>
      <form
        ref={formRef}
        role="search"
        aria-label={copy.search.label}
        onSubmit={submit}
        className="flex w-full items-center gap-1"
      >
        <label
          htmlFor={inputId}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-sm font-medium text-paper ring-1 ring-white/15"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          {copy.search.label}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown") return;
            const first = panelRef.current?.querySelector<HTMLAnchorElement>("a[data-search-link]");
            if (!first) return;
            event.preventDefault();
            first.focus();
          }}
          placeholder={copy.search.navPlaceholder}
          autoComplete="off"
          spellCheck={false}
          aria-controls={panelId}
          className="min-w-0 flex-1 bg-transparent px-2 text-sm text-paper placeholder:text-mist focus-visible:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label={copy.search.clear}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-mist transition hover:bg-white/10 hover:text-paper active:scale-95"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
        <button
          type="button"
          onClick={() => onClose(true)}
          aria-label={copy.search.close}
          className="inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-mist transition hover:bg-white/10 hover:text-paper"
        >
          <kbd
            aria-hidden="true"
            className="rounded-md border border-line px-2 py-1 font-sans text-xs font-semibold"
          >
            Esc
          </kbd>
        </button>
      </form>
      <AnimatePresence initial={false}>
        <SearchResultsPanel
            panelId={panelId}
            panelRef={panelRef}
            inputRef={inputRef}
            items={search.items}
            loading={search.loading}
            error={search.error}
            code={search.code}
            onRetry={() => {
              search.reload();
              inputRef.current?.focus();
            }}
            sportsEvents={sportsSearch.events}
            sportsLoading={sportsSearch.loading}
            sportsError={sportsSearch.error}
            onRetrySports={sportsSearch.retry}
            query={search.trimmed}
            people={peopleSearch.items}
            peopleLoading={peopleSearch.loading}
            peopleError={peopleSearch.error}
            onRetryPeople={peopleSearch.reload}
            discovery={discovery.data ?? []}
            discoveryLoading={discovery.loading}
            recent={recent}
            onPickRecent={setQuery}
            onClearRecent={() => {
              try { localStorage.removeItem(RECENT_SEARCHES_KEY); } catch { /* Keep the visible state usable. */ }
              setRecent([]);
            }}
            filters={filters}
            onFiltersChange={setFilters}
            filtersOpen={filtersOpen}
            onToggleFilters={() => setFiltersOpen((open) => !open)}
            onClearFilters={() => setFilters(EMPTY_FILTERS)}
            onNavigate={navigate}
            className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-30 max-h-[min(70dvh,42rem)] origin-top overflow-y-auto overscroll-contain"
        />
      </AnimatePresence>
    </>
  );
}

export function MobileNavSearch() {
  const { copy } = useLanguage();
  const location = useLocation();
  const reducedMotion = usePrefersReducedMotion();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<TitleSearchFilters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [recent, setRecent] = useState(readRecentSearches);
  const [panelOpen, setPanelOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const panelId = useId();
  const search = useTitleSearch(query, panelOpen, filters);
  const peopleSearch = usePeopleSearch(query, panelOpen);
  const sportsSearch = useSportsEventSearch(query, panelOpen);
  const discovery = useDiscovery(panelOpen && !query.trim(), filters);
  const hasQuery = search.trimmed.length > 0;
  const showPanel = panelOpen;

  useLayoutEffect(() => {
    if (expanded) inputRef.current?.focus();
  }, [expanded]);

  useEffect(() => {
    setQuery("");
    setPanelOpen(false);
    setExpanded(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const searchShortcut = event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey);
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (searchShortcut && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT" && !target?.isContentEditable) {
        event.preventDefault();
        setExpanded(true);
        setPanelOpen(true);
        return;
      }
      if (event.key === "Escape" && panelOpen) {
        event.preventDefault();
        setPanelOpen(false);
        return;
      }
      if (event.key === "Escape" && expanded) {
        event.preventDefault();
        setExpanded(false);
        setQuery("");
        return;
      }
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (window.matchMedia("(min-width: 1024px)").matches) return;
       if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      event.preventDefault();
      if (inputRef.current) inputRef.current.focus();
      else setExpanded(true);
      setPanelOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panelOpen, expanded]);

  useEffect(() => {
    if (!panelOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && rootRef.current?.contains(target)) return;
      setPanelOpen(false);
      if (!query.trim()) setExpanded(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [panelOpen, query]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!hasQuery || search.loading || sportsSearch.loading || peopleSearch.loading) return;
    panelRef.current?.querySelector<HTMLAnchorElement>("a[data-search-link]")?.click();
  };
  const navigate = () => {
    if (query.trim()) setRecent(saveRecentSearch(query.trim()));
    setQuery("");
    setPanelOpen(false);
  };

  return (
    <div
      ref={rootRef}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next && rootRef.current && !rootRef.current.contains(next)) setPanelOpen(false);
      }}
      className="relative z-20 ml-auto flex min-w-0 flex-1 justify-end sm:w-64 sm:flex-none lg:hidden"
    >
      {expanded ? (
        <form
          role="search"
          aria-label={copy.search.label}
          onSubmit={submit}
          className="glass flex w-full min-h-11 items-center rounded-full pl-3 pr-0.5 transition focus-within:border-mist/60 focus-within:ring-2 focus-within:ring-mist/20"
        >
        <label
          htmlFor={inputId}
          className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-mist"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          {copy.search.label}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          value={query}
          onFocus={() => setPanelOpen(true)}
          onClick={() => setPanelOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setPanelOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown") return;
            const first = panelRef.current?.querySelector<HTMLAnchorElement>("a[data-search-link]");
            if (!first) return;
            event.preventDefault();
            first.focus();
          }}
          placeholder={copy.search.navPlaceholder}
          autoComplete="off"
          spellCheck={false}
          aria-controls={showPanel ? panelId : undefined}
          className="ml-2 min-w-0 flex-1 bg-transparent py-2 pr-1 text-base text-paper placeholder:text-mist focus-visible:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label={copy.search.clear}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-mist transition hover:bg-white/10 hover:text-paper active:scale-95"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
        </form>
      ) : (
        <motion.button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label={copy.search.label}
          whileTap={reducedMotion ? undefined : { scale: 0.88, y: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 18 }}
          className="glass inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-mist transition hover:border-lineStrong hover:text-paper active:scale-95"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
        </motion.button>
      )}
      <AnimatePresence initial={false}>
        {showPanel && (
          <SearchResultsPanel
            panelId={panelId}
            panelRef={panelRef}
            inputRef={inputRef}
            items={search.items}
            loading={search.loading}
            error={search.error}
            code={search.code}
            onRetry={() => {
              search.reload();
              inputRef.current?.focus();
            }}
            sportsEvents={sportsSearch.events}
            sportsLoading={sportsSearch.loading}
            sportsError={sportsSearch.error}
            onRetrySports={sportsSearch.retry}
            query={search.trimmed}
            people={peopleSearch.items}
            peopleLoading={peopleSearch.loading}
            peopleError={peopleSearch.error}
            onRetryPeople={peopleSearch.reload}
            discovery={discovery.data ?? []}
            discoveryLoading={discovery.loading}
            recent={recent}
            onPickRecent={(value) => {
              setQuery(value);
              setPanelOpen(true);
              inputRef.current?.focus();
            }}
            onClearRecent={() => {
              try { localStorage.removeItem(RECENT_SEARCHES_KEY); } catch { /* Keep the visible state usable. */ }
              setRecent([]);
            }}
            filters={filters}
            onFiltersChange={setFilters}
            filtersOpen={filtersOpen}
            onToggleFilters={() => setFiltersOpen((open) => !open)}
            onClearFilters={() => setFilters(EMPTY_FILTERS)}
            onNavigate={navigate}
            className="absolute right-0 top-[calc(100%+0.5rem)] z-40 max-h-[min(70dvh,42rem)] w-[min(24rem,calc(100vw-2rem))] origin-top-right overflow-y-auto overscroll-contain"
          />
        )}
      </AnimatePresence>
    </div>
  );
}

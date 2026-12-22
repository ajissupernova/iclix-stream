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
import { posterUrl } from "../api/images";
import { searchTitles } from "../api/titleSearch";
import type { MediaItem } from "../api/transform";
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

const SEARCH_DEBOUNCE_MS = 320;

function titleHref(item: MediaItem) {
  return item.mediaType === "tv" ? `/series/${item.id}` : `/movie/${item.id}`;
}

function useTitleSearch(query: string, enabled: boolean) {
  const trimmed = query.trim();
  const debounced = useDebounced(trimmed, SEARCH_DEBOUNCE_MS);
  const pending = trimmed !== debounced;
  const state = useApi(
    (signal) => searchTitles(debounced, signal),
    [debounced],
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
  onNavigate,
  className,
}: ResultsPanelProps) {
  const { lang, copy } = useLanguage();

  const moveFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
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

  const isLoading = loading || sportsLoading;
  const stateKey = isLoading ? "loading" : error || sportsError ? "error" : items.length + sportsEvents.length === 0 ? "empty" : "results";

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
      className={`overflow-hidden rounded-panel border border-line bg-dusk shadow-raise ${className}`}
      >
      {items.length + sportsEvents.length > 0 && (
        <p className="sr-only" role="status">
          {copy.search.resultCount(items.length + sportsEvents.length)}
        </p>
      )}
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

        {!isLoading && !error && !sportsError && items.length === 0 && sportsEvents.length === 0 && (
          <div role="status" className="px-4 py-4">
            <p className="text-sm font-semibold text-paper">{copy.search.noResults}</p>
            <p className="mt-1 text-xs leading-relaxed text-mist">{copy.search.noResultsHint}</p>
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
                      className="flex min-h-[4.5rem] items-center gap-3 rounded-lg px-2.5 py-2 transition hover:bg-panel focus-visible:bg-panel"
                    >
                      <TmdbImage
                        kind="poster"
                        src={posterUrl(item.posterPath)}
                        alt={copy.common.posterAlt(item.title)}
                        className="w-10 shrink-0 rounded-md"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-paper">
                          {item.title}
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
                    className="flex min-h-[4.5rem] items-center gap-3 rounded-lg px-2.5 py-2 transition hover:bg-panel focus-visible:bg-panel"
                  >
                    {event.thumbnail ? (
                      <img src={event.thumbnail} alt="" width="64" height="44" loading="lazy" decoding="async" className="h-11 w-16 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span aria-hidden="true" className="grid h-11 w-16 shrink-0 place-items-center rounded-md bg-panel text-xs font-semibold text-mist">{event.sport}</span>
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
      </motion.div>
    </motion.div>
  );
}

export function DesktopNavSearch({ onClose }: { onClose: (restoreFocus?: boolean) => void }) {
  const { copy } = useLanguage();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const panelId = useId();
  const search = useTitleSearch(query, true);
  const sportsSearch = useSportsEventSearch(query, true);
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
    if (!hasQuery || search.loading || sportsSearch.loading) return;
    panelRef.current?.querySelector<HTMLAnchorElement>("a[data-search-link]")?.click();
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
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-haze px-3 text-sm font-medium text-paper"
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
          aria-controls={hasQuery ? panelId : undefined}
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
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-mist transition hover:bg-panel hover:text-paper active:scale-95"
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
          className="inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-mist transition hover:bg-panel hover:text-paper"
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
        {hasQuery && (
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
            onNavigate={() => onClose(false)}
            className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-30 origin-top"
          />
        )}
      </AnimatePresence>
    </>
  );
}

export function MobileNavSearch() {
  const { copy } = useLanguage();
  const location = useLocation();
  const reducedMotion = usePrefersReducedMotion();
  const [query, setQuery] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const panelId = useId();
  const search = useTitleSearch(query, panelOpen);
  const sportsSearch = useSportsEventSearch(query, panelOpen);
  const hasQuery = search.trimmed.length > 0;
  const showPanel = panelOpen && hasQuery;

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
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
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
    if (!showPanel || search.loading || sportsSearch.loading) return;
    panelRef.current?.querySelector<HTMLAnchorElement>("a[data-search-link]")?.click();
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
          className="flex w-full min-h-11 items-center rounded-full border border-line bg-dusk pl-3 pr-0.5 transition focus-within:border-mist/60 focus-within:ring-2 focus-within:ring-mist/20"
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
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-mist transition hover:bg-panel hover:text-paper active:scale-95"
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
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-dusk text-mist transition hover:border-lineStrong hover:text-paper active:scale-95"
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
            onNavigate={() => {
              setQuery("");
              setPanelOpen(false);
            }}
            className="absolute right-0 top-[calc(100%+0.5rem)] z-40 w-[min(22rem,calc(100vw-2rem))] origin-top-right"
          />
        )}
      </AnimatePresence>
    </div>
  );
}

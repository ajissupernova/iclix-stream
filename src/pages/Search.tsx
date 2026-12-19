import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link, useSearchParams } from "react-router-dom";
import { profileUrl } from "../api/images";
import { api } from "../api/endpoints";
import { isExcludedTitle, pageToItems, toMediaItem } from "../api/transform";
import { useLanguage } from "../context/Language";
import { useApi } from "../hooks/useApi";
import { useDebounced } from "../hooks/useDebounced";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { formatDepartment, formatNumber } from "../utils/format";
import { EASE_OUT, listContainer, listItem } from "../utils/motion";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import MediaCard from "../components/MediaCard";
import { GridSkeleton } from "../components/Skeleton";
import TmdbImage from "../components/TmdbImage";

const MotionLink = motion.create(Link);
const RECENT_KEY = "iclix:pencarian-terakhir";
const RECENT_MAX = 5;

function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === "string").slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

function saveRecent(query: string): string[] {
  const next = [query, ...readRecent().filter((item) => item.toLowerCase() !== query.toLowerCase())].slice(
    0,
    RECENT_MAX,
  );
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Penyimpanan diblokir: riwayat tetap tampil selama sesi berjalan.
  }
  return next;
}

export default function Search() {
  const [params, setParams] = useSearchParams();
  const { lang, copy } = useLanguage();
  const reducedMotion = usePrefersReducedMotion();
  useDocumentTitle(copy.search.docTitle);

  const queryParam = params.get("q") ?? "";
  const page = Math.max(1, Math.min(500, Number(params.get("page")) || 1));

  const [input, setInput] = useState(queryParam);
  const [recent, setRecent] = useState<string[]>(readRecent);
  const inputRef = useRef<HTMLInputElement>(null);
  const debouncedInput = useDebounced(input, 400);

  // Hasil debounce ditulis ke URL supaya bisa dibagikan dan dimuat ulang.
  useEffect(() => {
    if (debouncedInput === queryParam) return;
    const next = new URLSearchParams(params);
    if (debouncedInput) next.set("q", debouncedInput);
    else next.delete("q");
    next.delete("page");
    setParams(next, { replace: true });
  }, [debouncedInput]);

  // Tombol back/forward atau URL eksternal membawa q baru: samakan isi kolom.
  useEffect(() => {
    if (queryParam !== input && queryParam !== debouncedInput) setInput(queryParam);
  }, [queryParam]);

  // Garis miring membuka kolom cari, kecuali saat pengguna sedang mengetik di kolom lain.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useApi(
    (signal) =>
      queryParam.trim()
        ? api.search(queryParam.trim(), "multi", page, signal)
        : Promise.resolve({
            ok: true as const,
            data: { page: 1, results: [], total_pages: 0, total_results: 0 },
          }),
    [queryParam, page, lang],
  );
  const randomMoviesState = useApi((signal) => api.trendingMovies(signal), [lang], !queryParam.trim());
  const randomTvState = useApi((signal) => api.trendingTv(signal), [lang], !queryParam.trim());
  const randomMovies = useMemo(
    () => pageToItems(
      randomMoviesState.data
        ? { results: [...randomMoviesState.data.results].sort(() => Math.random() - 0.5) }
        : null,
      "movie",
      6,
    ) ?? [],
    [randomMoviesState.data],
  );
  const randomTv = useMemo(
    () => pageToItems(
      randomTvState.data
        ? { results: [...randomTvState.data.results].sort(() => Math.random() - 0.5) }
        : null,
      "tv",
      6,
    ) ?? [],
    [randomTvState.data],
  );
  const randomPicks = useMemo(
    () => [...randomMovies, ...randomTv].sort(() => Math.random() - 0.5),
    [randomMovies, randomTv],
  );

  const titles = useMemo(() => {
    const data = results.data;
    if (!data) return null;
    return data.results
      .flatMap((r) => {
        if (r.media_type === "person" || isExcludedTitle(r, r.media_type)) return [];
        return [toMediaItem(r, r.media_type)];
      })
      .sort((a, b) => (a.mediaType === "tv" ? 0 : 1) - (b.mediaType === "tv" ? 0 : 1));
  }, [results.data]);

  const people = useMemo(() => {
    const data = results.data;
    if (!data) return [];
    return data.results.filter((r) => r.media_type === "person");
  }, [results.data]);

  const displayedResults = (titles?.length ?? 0) + people.length;
  const totalPages = Math.min(500, results.data?.total_pages ?? 0);
  const hasQuery = queryParam.trim() !== "";
  const showResultCount = hasQuery && !results.loading && !results.error && titles !== null;

  const updatePage = (nextPage: number) => {
    const next = new URLSearchParams(params);
    if (nextPage > 1) next.set("page", String(nextPage));
    else next.delete("page");
    setParams(next, { replace: true });
    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
  };

  const applyQuery = (value: string) => {
    setInput(value);
    const next = new URLSearchParams(params);
    if (value) next.set("q", value);
    else next.delete("q");
    next.delete("page");
    setParams(next, { replace: true });
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const query = input.trim();
    if (query.length >= 2) setRecent(saveRecent(query));
  };

  const clearRecent = () => {
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      // Penyimpanan diblokir: cukup kosongkan tampilan.
    }
    setRecent([]);
  };

  const noResults =
    !results.loading && !results.error && hasQuery && titles?.length === 0 && people.length === 0;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 sm:pt-[132px]">
      <header className="border-b border-line pb-8 sm:pb-10">
        <div className="mb-5 flex items-end justify-between gap-4">
          <h1 className="text-balance font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {copy.search.heading}
          </h1>
          {showResultCount && (
            <p className="hidden pb-1 text-sm text-mist sm:block" aria-live="polite">
              {formatNumber(displayedResults)} {copy.search.resultsFor}{" "}
              <span className="font-semibold text-paper">“{queryParam}”</span>
            </p>
          )}
        </div>
        <form onSubmit={onSubmit} className="relative">
          <label htmlFor="cari" className="sr-only">
            {copy.search.inputLabel}
          </label>
          <svg
            viewBox="0 0 24 24"
            className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-clixText"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            id="cari"
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={copy.search.placeholder}
            autoComplete="off"
            className="w-full rounded-2xl border border-line bg-dusk py-4 pl-14 pr-14 text-base text-paper placeholder:text-mist transition hover:border-lineStrong focus:border-clix sm:py-[1.125rem]"
          />
          {input ? (
            <button
              type="button"
              onClick={() => applyQuery("")}
              aria-label={copy.search.clear}
              className="absolute right-1.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-mist transition hover:bg-panel hover:text-paper"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-4 top-1/2 hidden -translate-y-1/2 rounded-md border border-line px-2 py-1 text-xs font-semibold text-mist sm:block"
            >
              /
            </kbd>
          )}
        </form>

        {showResultCount && (
          <p className="mt-4 text-sm tabular-nums text-mist sm:hidden" aria-live="polite">
            {`${formatNumber(displayedResults)} ${copy.search.resultsFor} “${queryParam}”`}
          </p>
        )}
      </header>

      <AnimatePresence initial={false}>
        {!hasQuery && recent.length > 0 && (
          <motion.div
            key="recent-searches"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="mt-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-paper">{copy.search.recent}</h2>
              <button
                type="button"
                onClick={clearRecent}
                className="min-h-11 text-sm font-medium text-mist transition hover:text-paper"
              >
                {copy.search.clearRecent}
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {recent.map((query) => (
                <button
                  key={query}
                  type="button"
                  onClick={() => applyQuery(query)}
                  className="chip chip-idle"
                >
                  {query}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {hasQuery && results.loading && <GridSkeleton />}

      {hasQuery && !results.loading && results.error && (
        <div className="mt-6">
          <ErrorState message={results.error} code={results.code} onRetry={results.reload} />
        </div>
      )}

      {!results.loading && !results.error && noResults && (
        <EmptyState
          title={copy.search.noResults}
          description={copy.search.noResultsHint}
        />
      )}

      {!hasQuery && (randomMoviesState.loading || randomTvState.loading) && <GridSkeleton />}

      {!hasQuery && !randomMoviesState.loading && !randomTvState.loading && (
        <>
          {(randomMoviesState.error || randomTvState.error) && (
            <div className="mt-6">
              <ErrorState
                message={randomMoviesState.error ?? randomTvState.error ?? ""}
                code={randomMoviesState.error ? randomMoviesState.code : randomTvState.code}
                onRetry={() => {
                  randomMoviesState.reload();
                  randomTvState.reload();
                }}
              />
            </div>
          )}
          {randomPicks.length > 0 && (
            <section aria-label={copy.search.heading} className="mt-8">
              <motion.ul
                variants={listContainer}
                initial="hidden"
                animate="show"
                className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4"
              >
                {randomPicks.map((item, index) => (
                  <motion.li key={`${item.mediaType}-${item.id}`} variants={listItem} custom={index}>
                    <MediaCard item={item} showType />
                  </motion.li>
                ))}
              </motion.ul>
            </section>
          )}
          {!randomMoviesState.error && !randomTvState.error && randomPicks.length === 0 && (
            <EmptyState
              title={copy.search.suggestionsEmptyTitle}
              description={copy.search.suggestionsEmptyHint}
            />
          )}
        </>
      )}

      {!results.loading && !results.error && titles && titles.length > 0 && (
        <section aria-label={copy.search.heading} className="mt-8">
          <motion.ul
            key={`${queryParam}-${page}`}
            variants={listContainer}
            initial="hidden"
            animate="show"
            className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 xl:grid-cols-4"
          >
            {titles.map((item, index) => (
              <motion.li key={`${item.mediaType}-${item.id}`} variants={listItem} custom={index}>
                <MediaCard item={item} showType />
              </motion.li>
            ))}
          </motion.ul>
        </section>
      )}

      {!results.loading && !results.error && people.length > 0 && (
        <section aria-label={copy.search.peopleSection} className="mt-10">
          <h2 className="font-display text-xl font-bold sm:text-2xl">{copy.search.peopleHeading}</h2>
          <motion.ul
            key={`people-${queryParam}-${page}`}
            variants={listContainer}
            initial="hidden"
            animate="show"
            className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
          >
            {people.map((person, index) => (
              <motion.li key={person.id} variants={listItem} custom={index}>
                <MotionLink
                  to={`/person/${person.id}`}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ type: "spring", stiffness: 420, damping: 30 }}
                  className="group block rounded-card"
                >
                  <TmdbImage
                    kind="profile"
                    src={profileUrl(person.profile_path ?? null)}
                    alt={copy.common.photoAlt(person.name ?? "")}
                    className="rounded-card ring-1 ring-paper/10 transition duration-200 group-hover:ring-paper/30"
                  />
                  <p className="mt-2 text-sm font-semibold text-paper">{person.name}</p>
                  {person.known_for_department && (
                    <p className="mt-0.5 text-xs text-mist">
                      {formatDepartment(person.known_for_department)}
                    </p>
                  )}
                </MotionLink>
              </motion.li>
            ))}
          </motion.ul>
        </section>
      )}

      {!results.loading && !results.error && hasQuery && totalPages > 1 && (
        <nav aria-label={copy.search.pagination} className="mt-10 flex items-center justify-center gap-4">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => updatePage(page - 1)}
            className="btn-secondary disabled:cursor-not-allowed disabled:opacity-40"
          >
            {copy.common.previous}
          </button>
          <p className="text-sm tabular-nums text-mist">
            {copy.common.page} <span className="font-semibold text-paper">{page}</span>{" "}
            {copy.common.of} {totalPages}
          </p>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => updatePage(page + 1)}
            className="btn-secondary disabled:cursor-not-allowed disabled:opacity-40"
          >
            {copy.common.next}
          </button>
        </nav>
      )}
    </div>
  );
}

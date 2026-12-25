import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Navigate, useSearchParams } from "react-router-dom";
import { api, type SortOption } from "../api/endpoints";
import { pageToItems } from "../api/transform";
import type { MovieListItem, TmdbPage, TvListItem } from "../api/tmdbTypes";
import { useLanguage } from "../context/Language";
import { useApi } from "../hooks/useApi";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useHeroDetails } from "../hooks/useHeroDetails";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { EASE_OUT, listContainer, listItem } from "../utils/motion";
import type { CuratedTitle, SiteContent } from "../api/siteConfig";
import HeroCarousel from "./HeroCarousel";
import EmptyState from "./EmptyState";
import ErrorState from "./ErrorState";
import MediaCard from "./MediaCard";
import MediaRow from "./MediaRow";
import ContinueWatchingRow from "./ContinueWatchingRow";
import { getWatchProgress, type WatchProgress } from "../utils/watchProgress";
import { GridSkeleton, HeroSkeleton } from "./Skeleton";

interface Props {
  mediaType: "movie" | "tv";
}

const VALID_SORTS = new Set<SortOption>([
  "popularity.desc",
  "vote_average.desc",
  "title.asc",
]);

const MAX_PAGES = 500;

export default function CatalogView({ mediaType }: Props) {
  const [params, setParams] = useSearchParams();
  const { lang, copy } = useLanguage();
  const reducedMotion = usePrefersReducedMotion();
  const [spotlight, setSpotlight] = useState<CuratedTitle[]>([]);
  const [spotlightLoaded, setSpotlightLoaded] = useState(false);
  const [browseRequested, setBrowseRequested] = useState(false);
  const [openControl, setOpenControl] = useState<"genre" | "sort" | null>(null);
  const [watchProgress, setWatchProgress] = useState<WatchProgress[]>([]);
  useEffect(() => {
    let active = true;
    fetch("/api/site-content")
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        if (!active) return;
        const content = result?.content as SiteContent | undefined;
        setSpotlight(mediaType === "movie" ? content?.catalogSpotlight ?? [] : content?.seriesSpotlight ?? []);
        setSpotlightLoaded(true);
      })
      .catch(() => { if (active) setSpotlightLoaded(true); });
    return () => { active = false; };
  }, [mediaType]);
  useEffect(() => {
    const refresh = () => setWatchProgress(getWatchProgress().filter((item) =>
      mediaType === "movie" ? item.type === "movie" : item.type === "series",
    ));
    refresh();
    window.addEventListener("iclix:watch-progress", refresh);
    window.addEventListener("iclix:profile-change", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("iclix:watch-progress", refresh);
      window.removeEventListener("iclix:profile-change", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [mediaType]);
  const spotlightDetails = useHeroDetails(spotlight, lang);
  const isMovie = mediaType === "movie";
  const title = isMovie ? copy.catalog.movieTitle : copy.catalog.tvTitle;
  const singular = isMovie ? copy.catalog.movieSingular : copy.catalog.tvSingular;
  const plural = isMovie ? copy.catalog.moviePlural : copy.catalog.tvPlural;
  useDocumentTitle(title);

  const legacyQuery = params.get("q");
  const genreId = Number(params.get("genre")) || null;
  const sortRaw = (params.get("sort") ?? params.get("urut")) as SortOption | null;
  const sort: SortOption = sortRaw && VALID_SORTS.has(sortRaw) ? sortRaw : "popularity.desc";
  const page = Math.min(MAX_PAGES, Math.max(1, Number(params.get("page")) || 1));
  const browseMode = browseRequested || params.has("genre") || params.has("sort") || params.has("urut") || params.has("page");

  useEffect(() => {
    if (!openControl) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenControl(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [openControl]);

  const genresState = useApi(
    (s) => (isMovie ? api.movieGenres(s) : api.tvGenres(s)),
    [lang, isMovie],
  );
  const trending = useApi<TmdbPage<MovieListItem | TvListItem>>(
    (s) => isMovie ? api.trendingMovies(s) : api.trendingTv(s),
    [lang, isMovie],
  );
  const popular = useApi<TmdbPage<MovieListItem | TvListItem>>(
    (s) => isMovie ? api.popularMovies(s) : api.popularTv(s),
    [lang, isMovie],
    !browseMode,
  );
  const topRated = useApi<TmdbPage<MovieListItem | TvListItem>>(
    (s) => isMovie ? api.topRatedMovies(s) : api.topRatedTv(s),
    [lang, isMovie],
    !browseMode,
  );
  const results = useApi<TmdbPage<MovieListItem | TvListItem>>(
    (s) =>
      isMovie
        ? api.discoverMovies({ page, genreId, sort }, s)
        : api.discoverTv({ page, genreId, sort }, s),
    [lang, page, genreId, sort, isMovie],
    browseMode,
  );

  const items = useMemo(
    () => pageToItems(results.data, mediaType, 60),
    [results.data, mediaType],
  );
  const trendingItems = useMemo(
    () => pageToItems(trending.data, mediaType, 10),
    [trending.data, mediaType],
  );
  const popularItems = useMemo(
    () => pageToItems(popular.data, mediaType),
    [popular.data, mediaType],
  );
  const topRatedItems = useMemo(
    () => pageToItems(topRated.data, mediaType),
    [topRated.data, mediaType],
  );
  const totalPages = Math.min(MAX_PAGES, results.data?.total_pages ?? 0);
  // TMDb id-ID menerjemahkan Crime (80) dan War (10752) sama-sama menjadi
  // "Kejahatan", jadi label ganda disembunyikan agar filter tidak membingungkan.
  const genres = useMemo(() => {
    const seen = new Set<string>();
    return (genresState.data?.genres ?? [])
      .filter((genre) => {
        if (genre.id === 99 || seen.has(genre.name)) return false;
        seen.add(genre.name);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [genresState.data]);

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    // Filter atau urutan baru berarti kembali ke halaman pertama.
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  };

  if (legacyQuery) {
    return <Navigate to={`/search?q=${encodeURIComponent(legacyQuery)}`} replace />;
  }

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: "popularity.desc", label: copy.catalog.sortPopular },
    { value: "vote_average.desc", label: copy.catalog.sortRating },
    {
      value: "title.asc",
      label: isMovie ? copy.catalog.sortTitleMovie : copy.catalog.sortTitleTv,
    },
  ];
  const filterActive = genreId !== null || sort !== "popularity.desc";
  const activeGenre = genres.find((genre) => genre.id === genreId);
  const activeSort = sortOptions.find((option) => option.value === sort) ?? sortOptions[0];
  const selectGenre = (id: number | null) => {
    setBrowseRequested(true);
    update("genre", id === null ? null : String(id));
    setOpenControl(null);
  };
  const selectSort = (value: SortOption) => {
    setBrowseRequested(true);
    update("sort", value === "popularity.desc" ? null : value);
    setOpenControl(null);
  };
  const resetFilters = () => {
    setBrowseRequested(true);
    setParams({}, { replace: true });
    setOpenControl(null);
  };
  const backToTrending = () => {
    setBrowseRequested(false);
    setParams({}, { replace: true });
    setOpenControl(null);
  };
  const updatePage = (nextPage: number) => {
    update("page", nextPage > 1 ? String(nextPage) : null);
    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
  };

  return (
    <>
      {!spotlightLoaded || (spotlight.length > 0 && spotlightDetails.loading)
        ? <HeroSkeleton />
        : spotlightDetails.items.length > 0 && <HeroCarousel items={spotlightDetails.items} />}
      <div className={`pb-8 ${spotlightDetails.items.length > 0 ? "pt-8" : "pt-24 sm:pt-28"}`}>
        <div className="sticky top-[4.25rem] z-40 border-y border-line bg-night/95 px-4 py-2 backdrop-blur sm:px-6 sm:py-3">
          <div className="relative mx-auto max-w-7xl">
            <div className="flex items-center justify-between gap-3">
              <h1 className="min-w-0 truncate font-display text-xl font-extrabold tracking-tight text-paper sm:text-2xl">
                {title}
              </h1>
              <div className="flex shrink-0 items-center gap-2">
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={openControl === "genre"}
                    aria-controls={`catalog-genres-${mediaType}`}
                    aria-label={`${copy.catalog.genreFilter}${activeGenre ? `: ${activeGenre.name}` : ""}`}
                    onClick={() => setOpenControl(openControl === "genre" ? null : "genre")}
                    className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-line bg-dusk px-3 text-xs font-medium text-paper transition hover:border-lineStrong sm:text-sm"
                  >
                    <span className="max-w-[24vw] truncate sm:max-w-40">
                      {activeGenre?.name ?? <><span className="sm:hidden">Genre</span><span className="hidden sm:inline">{copy.catalog.genreFilter}</span></>}
                    </span>
                    <motion.svg
                      viewBox="0 0 20 20"
                      className="h-4 w-4 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      aria-hidden="true"
                      animate={{ rotate: openControl === "genre" ? 180 : 0 }}
                      transition={{ duration: 0.18, ease: EASE_OUT }}
                    >
                      <path d="m5 7.5 5 5 5-5" />
                    </motion.svg>
                  </button>

                </div>
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={openControl === "sort"}
                    aria-controls={`catalog-sort-${mediaType}`}
                    aria-label={`${copy.catalog.sortLabel}: ${activeSort.label}`}
                    onClick={() => setOpenControl(openControl === "sort" ? null : "sort")}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-dusk px-3 text-xs font-medium text-paper transition hover:border-lineStrong sm:text-sm"
                  >
                    <span>{copy.catalog.sortLabel}</span>
                    <span className="hidden max-w-36 truncate lg:inline">{activeSort.label}</span>
                    <motion.svg
                      viewBox="0 0 20 20"
                      className="h-4 w-4 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      aria-hidden="true"
                      animate={{ rotate: openControl === "sort" ? 180 : 0 }}
                      transition={{ duration: 0.18, ease: EASE_OUT }}
                    >
                      <path d="m5 7.5 5 5 5-5" />
                    </motion.svg>
                  </button>

                </div>
              </div>
              <AnimatePresence>
                {openControl === "genre" && (
                  <motion.div
                    key="genre-panel"
                    id={`catalog-genres-${mediaType}`}
                    initial={{ opacity: 0, y: -8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.18, ease: EASE_OUT }}
                    className="absolute right-0 top-full z-50 mt-2 max-h-[70vh] w-[min(24rem,calc(100vw-2rem))] origin-top-right overflow-y-auto rounded-2xl border border-lineStrong bg-night p-2 shadow-2xl"
                    role="group"
                    aria-label={copy.catalog.genreFilter}
                  >
                    {genresState.loading && <p className="px-3 py-4 text-sm text-mist" role="status">Loading genres...</p>}
                    {!genresState.loading && genresState.error && <ErrorState message={genresState.error} code={genresState.code} onRetry={genresState.reload} compact />}
                    {!genresState.loading && !genresState.error && genres.length === 0 && <p className="px-3 py-4 text-sm text-mist" role="status">No genres available.</p>}
                    {!genresState.loading && !genresState.error && genres.length > 0 && (
                      <div className="space-y-1">
                        <button type="button" aria-pressed={genreId === null} onClick={() => selectGenre(null)} className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm font-semibold transition hover:bg-haze/60 ${genreId === null ? "bg-haze text-paper" : "text-mist hover:text-paper"}`}>
                          {copy.catalog.all}
                          {genreId === null && <span aria-hidden="true">✓</span>}
                        </button>
                        {genres.map((genre) => (
                          <button key={genre.id} type="button" aria-pressed={genreId === genre.id} onClick={() => selectGenre(genreId === genre.id ? null : genre.id)} className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm font-semibold transition hover:bg-haze/60 ${genreId === genre.id ? "bg-haze text-paper" : "text-mist hover:text-paper"}`}>
                            {genre.name}
                            {genreId === genre.id && <span aria-hidden="true">✓</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
                {openControl === "sort" && (
                  <motion.div
                    key="sort-panel"
                    id={`catalog-sort-${mediaType}`}
                    initial={{ opacity: 0, y: -8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.18, ease: EASE_OUT }}
                    className="absolute right-0 top-full z-50 mt-2 max-h-[70vh] w-[min(24rem,calc(100vw-2rem))] origin-top-right overflow-y-auto rounded-2xl border border-lineStrong bg-night p-2 shadow-2xl"
                    role="group"
                    aria-label={copy.catalog.sortLabel}
                  >
                    <div className="space-y-1">
                      {sortOptions.map((option) => (
                        <button key={option.value} type="button" aria-pressed={sort === option.value} onClick={() => selectSort(option.value)} className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm font-semibold transition hover:bg-haze/60 ${sort === option.value ? "bg-haze text-paper" : "text-mist hover:text-paper"}`}>
                          {option.label}
                          {sort === option.value && <span aria-hidden="true">✓</span>}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        <ContinueWatchingRow items={watchProgress} />

        {browseMode ? (
          <section aria-label={title} className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm tabular-nums text-mist" aria-live="polite">
                {!results.loading && !results.error && <>{copy.common.page} {page} {copy.common.of} {totalPages || 1}</>}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {(filterActive || params.has("page")) && <button type="button" onClick={resetFilters} className="min-h-11 text-sm font-semibold text-clixText transition hover:text-paper">{copy.common.resetFilters}</button>}
                <button type="button" onClick={backToTrending} className="min-h-11 text-sm font-semibold text-mist transition hover:text-paper">{copy.home.trending}</button>
              </div>
            </div>
            {results.loading && <GridSkeleton />}
            {!results.loading && results.error && (
              <div className="mt-6">
                <ErrorState message={results.error} code={results.code} onRetry={results.reload} />
              </div>
            )}
            {!results.loading && !results.error && items && items.length === 0 && (
              <EmptyState
                title={copy.catalog.emptyTitle(singular)}
                description={copy.catalog.emptyDescription}
                action={<button type="button" onClick={resetFilters} className="btn-primary">{copy.catalog.showAll(plural)}</button>}
              />
            )}
            {!results.loading && !results.error && items && items.length > 0 && (
              <motion.ul
                key={`${mediaType}-${page}-${genreId ?? "all"}-${sort}`}
                variants={listContainer}
                initial="hidden"
                animate="show"
                className="mt-4 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 xl:grid-cols-4"
              >
                {items.map((item, index) => (
                  <motion.li key={item.id} variants={listItem} custom={index}>
                    <MediaCard item={item} />
                  </motion.li>
                ))}
              </motion.ul>
            )}
            {!results.loading && !results.error && totalPages > 1 && (
              <nav aria-label={copy.catalog.pagination} className="mt-10 flex items-center justify-center gap-4">
                <button type="button" disabled={page <= 1} onClick={() => updatePage(page - 1)} className="btn-secondary disabled:cursor-not-allowed disabled:opacity-40">
                  {copy.common.previous}
                </button>
                <p className="text-sm tabular-nums text-mist">
                  {copy.common.page} <span className="font-semibold text-paper">{page}</span> {copy.common.of} {totalPages}
                </p>
                <button type="button" disabled={page >= totalPages} onClick={() => updatePage(page + 1)} className="btn-secondary disabled:cursor-not-allowed disabled:opacity-40">
                  {copy.common.next}
                </button>
              </nav>
            )}
          </section>
        ) : (
          <>
            <MediaRow
              title={isMovie ? copy.home.trending : copy.home.tvTrending}
              items={trendingItems}
              loading={trending.loading}
              error={trending.error}
              errorCode={trending.code}
              onRetry={trending.reload}
              ranked
              showType
            />
            <MediaRow
              title={isMovie ? copy.home.popularMovies : copy.home.tvPopular}
              items={popularItems}
              loading={popular.loading}
              error={popular.error}
              errorCode={popular.code}
              onRetry={popular.reload}
            />
            <MediaRow
              title={isMovie ? copy.home.topRated : copy.home.tvTopRated}
              items={topRatedItems}
              loading={topRated.loading}
              error={topRated.error}
              errorCode={topRated.code}
              onRetry={topRated.reload}
            />
          </>
        )}
      </div>
    </>
  );
}

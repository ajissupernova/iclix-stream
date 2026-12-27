import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import { api } from "../api/endpoints";
import { pageToItems } from "../api/transform";
import type { TmdbPage } from "../api/tmdbTypes";
import { useLanguage } from "../context/Language";
import { useApi, type UseApiState } from "../hooks/useApi";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useHeroDetails } from "../hooks/useHeroDetails";
import { curatedCollectionTitles, DEFAULT_SITE_CONTENT, type SiteContent } from "../api/siteConfig";
import ErrorState from "../components/ErrorState";
import CollectionRail from "../components/CollectionRail";
import GenreStrip from "../components/GenreStrip";
import HeroCarousel from "../components/HeroCarousel";
import MediaRow from "../components/MediaRow";
import { HeroSkeleton, MediaRowSkeleton } from "../components/Skeleton";
import ContinueWatchingRow, { ContinueWatchingSkeleton } from "../components/ContinueWatchingRow";
import { getWatchProgress, saveWatchProgress, type WatchProgress } from "../utils/watchProgress";
import { pickTitleLogo } from "../utils/artwork";
import { EASE_OUT } from "../utils/motion";

function itemsOf<T extends { id: number }>(state: UseApiState<TmdbPage<T>>, mediaType: "movie" | "tv", limit = 15) {
  return pageToItems(state.data, mediaType, limit);
}

export default function Home() {
  const { lang, copy } = useLanguage();
  const [siteContent, setSiteContent] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const [siteContentLoaded, setSiteContentLoaded] = useState(false);
  const [watchProgress, setWatchProgress] = useState<WatchProgress[] | null>(null);
  const [watchProgressLoading, setWatchProgressLoading] = useState(true);
  const artworkRequests = useRef(new Set<string>());
  useEffect(() => {
    const refresh = () => {
      const items = getWatchProgress();
      setWatchProgress(items);
      setWatchProgressLoading(items.some((item) => !item.artworkResolved));
    };
    refresh();
    window.addEventListener("iclix:watch-progress", refresh);
    window.addEventListener("iclix:profile-change", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("iclix:watch-progress", refresh);
      window.removeEventListener("iclix:profile-change", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  useEffect(() => {
    let active = true;
    if (watchProgress === null) return;
    const pending = [...new Map(
      watchProgress
        .filter((item) => !item.artworkResolved && !artworkRequests.current.has(`${item.type}:${item.contentId}`))
        .map((item) => [`${item.type}:${item.contentId}`, item] as const),
    ).values()];
    if (pending.length === 0) {
      setWatchProgressLoading(false);
      return;
    }
    pending.forEach((item) => artworkRequests.current.add(`${item.type}:${item.contentId}`));
    Promise.all(pending.map(async (item) => {
      const result = item.type === "movie"
        ? await api.movieDetail(item.contentId)
        : await api.tvDetail(item.contentId);
      if (!result.ok) return null;
      const logo = pickTitleLogo(result.data.images?.logos);
      return {
        key: `${item.type}:${item.contentId}`,
        backdropPath: result.data.backdrop_path,
        titleLogoPath: logo?.file_path ?? null,
        titleLogoWidth: logo?.width,
        titleLogoHeight: logo?.height,
      };
    })).then((results) => {
      if (!active) return;
      const artwork = new Map(results.filter((result) => result !== null).map((result) => [result.key, result]));
      pending.forEach((item) => {
        const found = artwork.get(`${item.type}:${item.contentId}`);
        if (found) {
          getWatchProgress()
            .filter((entry) => entry.type === item.type && entry.contentId === item.contentId)
            .forEach((entry) => {
              const { key: _key, ...fields } = found;
              saveWatchProgress({ ...entry, ...fields, artworkResolved: true });
            });
        }
      });
    }).catch(() => {}).finally(() => {
      pending.forEach((item) => artworkRequests.current.delete(`${item.type}:${item.contentId}`));
      if (active) setWatchProgressLoading(false);
    });
    return () => {
      active = false;
    };
  }, [watchProgress]);
  useEffect(() => {
    let active = true;
    let requestId = 0;
    let controller: AbortController | null = null;
    let refreshTimer: number | null = null;
    const refresh = () => {
      const currentRequest = ++requestId;
      controller?.abort();
      controller = new AbortController();
      fetch("/api/site-content", { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then((result) => {
          if (!active || currentRequest !== requestId) return;
          if (result?.content) setSiteContent(result.content as SiteContent);
          setSiteContentLoaded(true);
        })
        .catch((error: unknown) => {
          if (active && currentRequest === requestId && !(error instanceof DOMException && error.name === "AbortError")) {
            setSiteContentLoaded(true);
          }
        });
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") scheduleRefresh();
    };
    const scheduleRefresh = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(refresh, 250);
    };
    refresh();
    window.addEventListener("focus", scheduleRefresh);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      controller?.abort();
      window.removeEventListener("focus", scheduleRefresh);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);
  useDocumentTitle("");

  const visibleHomeSections = siteContent.homeSections.filter((section) => section.visible);
  const requiredCatalogs = new Set<string>(
    visibleHomeSections.flatMap((section) =>
      section.kind === "catalog" && section.key ? [section.key] : [],
    ),
  );
  if (siteContent.spotlight.mode === "popular") requiredCatalogs.add("popular-movies");
  if (siteContent.spotlight.mode === "trending" || siteContent.spotlight.mode === "random") requiredCatalogs.add("trending");
  const catalogEnabled = (key: string) =>
    (siteContentLoaded && requiredCatalogs.has(key)) ||
    (!siteContentLoaded && (key === "trending" || key === "popular-movies"));
  const trending = useApi((s) => api.trendingMovies(s), [lang], catalogEnabled("trending"));
  const popular = useApi((s) => api.popularMovies(s), [lang], catalogEnabled("popular-movies"));
  const topRated = useApi((s) => api.topRatedMovies(s), [lang], catalogEnabled("top-rated"));
  const nowPlaying = useApi((s) => api.nowPlayingMovies(s), [lang], catalogEnabled("now-playing"));
  const upcoming = useApi((s) => api.upcomingMovies(s), [lang], catalogEnabled("upcoming"));
  const tvPopular = useApi((s) => api.popularTv(s), [lang], catalogEnabled("popular-tv"));
  const tvTrending = useApi((s) => api.trendingTv(s), [lang], catalogEnabled("trending-tv"));
  const tvTopRated = useApi((s) => api.topRatedTv(s), [lang], catalogEnabled("top-rated-tv"));

  const catalogItems = useMemo(() => ({
    trending: itemsOf(trending, "movie", 10),
    "popular-movies": itemsOf(popular, "movie"),
    "top-rated": itemsOf(topRated, "movie"),
    "now-playing": itemsOf(nowPlaying, "movie"),
    upcoming: itemsOf(upcoming, "movie"),
    "popular-tv": itemsOf(tvPopular, "tv"),
    "trending-tv": itemsOf(tvTrending, "tv", 10),
    "top-rated-tv": itemsOf(tvTopRated, "tv"),
  }), [trending.data, popular.data, topRated.data, nowPlaying.data, upcoming.data, tvPopular.data, tvTrending.data, tvTopRated.data]);

  const heroTitles = useMemo(() => {
    const source = siteContent.spotlight.mode === "manual"
      ? siteContent.spotlight.titleIds
      : siteContent.spotlight.mode === "popular"
        ? (popular.data?.results ?? []).map((item) => ({ id: item.id, type: "movie" as const }))
        : (trending.data?.results ?? []).map((item) => ({ id: item.id, type: "movie" as const }));
    const picked = siteContent.spotlight.mode === "random"
      ? [...source].sort(() => Math.random() - 0.5)
      : source;
    return picked.slice(0, 10);
  }, [siteContent.spotlight, trending.data, popular.data]);
  const hero = useHeroDetails(heroTitles, lang);

  const showHero = hero.items.length > 0;
  const spotlightMode = siteContent.spotlight.mode;
  const spotlightLoading = spotlightMode === "popular"
    ? popular.loading
    : spotlightMode === "manual" ? false : trending.loading;
  const spotlightError = spotlightMode === "manual"
    ? null
    : spotlightMode === "popular" ? popular.error : trending.error;
  const spotlightErrorCode = spotlightMode === "manual"
    ? null
    : spotlightMode === "popular" ? popular.code : trending.code;
  const spotlightReload = spotlightMode === "popular" ? popular.reload : trending.reload;
  const heroLoading = spotlightLoading || (heroTitles.length > 0 && hero.loading);
  const homeContentReady = siteContentLoaded && !heroLoading;
  const heroError = spotlightError ?? (hero.error ? copy.home.heroError : null);
  const heroErrorCode = spotlightError ? spotlightErrorCode : null;
  // Tanpa API key, satu banner sudah cukup; kartu error per baris hanya mengulang pesan.
  const configMissing = spotlightErrorCode === "NO_KEY";
  const rowError = (message: string | null) => (configMissing ? null : message);
  const collectionGroups = siteContent.collectionGroups ?? [];
  const groupedCollectionIds = new Set(collectionGroups.flatMap((group) => group.collectionIds));
  const tileCollections = visibleHomeSections.flatMap((section) => {
    if (section.kind !== "collection") return [];
    const collection = siteContent.collections.find((item) => item.id === section.collectionId);
    return collection?.showOnHome && collection.homeStyle === "tile" && !groupedCollectionIds.has(collection.id) ? [collection] : [];
  });
  let collectionRailRendered = false;

  return (
    <>
      {siteContentLoaded && siteContent.announcement.enabled && siteContent.announcement.text && (
        <motion.aside
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: EASE_OUT }}
          className="glass-strong border-x-0 border-t-0 px-4 py-3 text-center text-sm text-paper"
          role="status"
        >
          {siteContent.announcement.text}
        </motion.aside>
      )}
      {siteContentLoaded && showHero && <HeroCarousel items={hero.items} />}
      {homeContentReady && (watchProgressLoading ? (
        <ContinueWatchingSkeleton />
      ) : (
        <ContinueWatchingRow items={watchProgress ?? []} />
      ))}
      {(!siteContentLoaded || (!showHero && heroLoading)) && <HeroSkeleton />}
      {siteContentLoaded && !showHero && !configMissing && !heroLoading && heroError && (
        <div className="mx-auto max-w-3xl px-4 pt-10">
            <ErrorState message={heroError} code={heroErrorCode} onRetry={spotlightReload} />
        </div>
      )}
      {siteContentLoaded && !showHero && configMissing && (
        <div className="mx-auto max-w-3xl px-4 pt-10">
          <ErrorState
            message={heroError ?? copy.home.noKey}
            code="NO_KEY"
            onRetry={spotlightReload}
          />
        </div>
      )}

      <div>
        {!siteContentLoaded && [0, 1, 2, 3].map((index) => (
          <section key={`loading-row-${index}`} className="py-5 sm:py-8" aria-hidden="true">
            <div className="mx-auto max-w-7xl px-4 sm:px-6">
              <div className="h-7 w-40 animate-pulse rounded bg-haze/40" />
            </div>
            <MediaRowSkeleton />
          </section>
        ))}
        {siteContentLoaded && visibleHomeSections.map((section) => {
          if (section.kind === "genres") return <GenreStrip key={section.id} />;
          if (section.kind === "collection-group") {
            const group = collectionGroups.find((item) => item.id === section.groupId);
            if (!group) return null;
            const members = group.collectionIds.flatMap((id) => {
              const collection = siteContent.collections.find((item) => item.id === id);
              return collection?.showOnHome ? [collection] : [];
            });
            if (members.length === 0) return null;
            return <CollectionRail key={section.id} title={group.title || "Featured collections"} collections={members} />;
          }
          if (section.kind === "collection") {
            const collection = siteContent.collections.find((item) => item.id === section.collectionId);
            if (!collection?.showOnHome || groupedCollectionIds.has(collection.id)) return null;
            if (collection.homeStyle === "tile") {
              if (collectionRailRendered) return null;
              collectionRailRendered = true;
              return <CollectionRail key={`collection-rail-${section.id}`} collections={tileCollections} />;
            }
            return (
              <motion.section
                key={section.id}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, ease: EASE_OUT }}
                className="collection-banner-bleed"
              >
                <Link to={`/collection/${collection.slug}`} className="collection-banner group relative isolate flex items-center bg-dusk">
                  {collection.backdropUrl && <img src={collection.backdropUrl} alt="" width="1600" height="600" loading="lazy" decoding="async" className="collection-banner__backdrop absolute inset-0 h-full w-full object-cover" style={{ objectPosition: `${collection.homeCrop.x}% ${collection.homeCrop.y}%` }} />}
                  <span className="collection-banner__shade absolute inset-0" aria-hidden="true" />
                  <span className="collection-banner__content relative">
                    {collection.logoUrl ? <img src={collection.logoUrl} alt={collection.title} width="500" height="160" loading="lazy" decoding="async" className="collection-banner__logo object-contain object-left" /> : <span className="mb-3 block font-display text-3xl font-bold sm:text-5xl">{collection.title}</span>}
                    <span className="block max-w-xl text-sm leading-relaxed text-paper sm:text-base">{collection.description || `${curatedCollectionTitles(collection).length} curated titles`}</span>
                    <span className="collection-banner__cta mt-5 inline-flex min-h-11 items-center rounded-lg bg-clix px-5 text-sm font-semibold text-paper transition hover:brightness-110 active:scale-[0.98]">Lihat koleksi</span>
                  </span>
                </Link>
              </motion.section>
            );
          }
          const key = section.key;
          if (!key) return null;
          const rowProps = {
            items: catalogItems[key as keyof typeof catalogItems] ?? null,
            loading: key === "trending" ? trending.loading
              : key === "popular-movies" ? popular.loading
                : key === "top-rated" ? topRated.loading
                  : key === "now-playing" ? nowPlaying.loading
                    : key === "upcoming" ? upcoming.loading
                      : key === "popular-tv" ? tvPopular.loading
                        : key === "trending-tv" ? tvTrending.loading
                          : tvTopRated.loading,
            error: rowError(key === "trending" ? trending.error
              : key === "popular-movies" ? popular.error
                : key === "top-rated" ? topRated.error
                  : key === "now-playing" ? nowPlaying.error
                    : key === "upcoming" ? upcoming.error
                      : key === "popular-tv" ? tvPopular.error
                        : key === "trending-tv" ? tvTrending.error
                          : tvTopRated.error),
            errorCode: key === "trending" ? trending.code
              : key === "popular-movies" ? popular.code
                : key === "top-rated" ? topRated.code
                  : key === "now-playing" ? nowPlaying.code
                    : key === "upcoming" ? upcoming.code
                      : key === "popular-tv" ? tvPopular.code
                        : key === "trending-tv" ? tvTrending.code
                          : tvTopRated.code,
            onRetry: key === "trending" ? trending.reload
              : key === "popular-movies" ? popular.reload
                : key === "top-rated" ? topRated.reload
                  : key === "now-playing" ? nowPlaying.reload
                    : key === "upcoming" ? upcoming.reload
                      : key === "popular-tv" ? tvPopular.reload
                        : key === "trending-tv" ? tvTrending.reload
                          : tvTopRated.reload,
          };
          const titles: Record<string, string> = {
            trending: copy.home.trending,
            "popular-movies": copy.home.popularMovies,
            "top-rated": copy.home.topRated,
            "now-playing": copy.home.nowPlaying,
            upcoming: copy.home.upcoming,
            "popular-tv": copy.home.tvPopular,
            "trending-tv": copy.home.tvTrending,
            "top-rated-tv": copy.home.tvTopRated,
          };
          return (
            <MediaRow
              key={section.id}
              title={section.title || titles[key] || key}
              seeAllHref={key === "popular-movies" ? "/catalog" : key === "top-rated" ? "/catalog?sort=vote_average.desc" : key.includes("tv") ? "/series" : undefined}
              ranked={key === "trending" || key === "trending-tv"}
              showType
              {...rowProps}
            />
          );
        })}
      </div>

    </>
  );
}

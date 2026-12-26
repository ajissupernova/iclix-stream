import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { backdropUrl, stillUrl } from "../api/images";
import { api } from "../api/endpoints";
import { isExcludedGenre, isExcludedTitle, pageToItems } from "../api/transform";
import { translateTexts } from "../api/translate";
import { useLanguage } from "../context/Language";
import type { SeasonDetail, TvDetail } from "../api/tmdbTypes";
import { useApi } from "../hooks/useApi";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import CastCard from "../components/CastCard";
import MediaRow from "../components/MediaRow";
import MoviePlayer from "../components/MoviePlayer";
import TitleLogo from "../components/TitleLogo";
import TrailerButton from "../components/TrailerButton";
import TmdbImage from "../components/TmdbImage";
import { DetailSkeleton, SkeletonBox } from "../components/Skeleton";
import WatchlistButton from "../components/WatchlistButton";
import { errorMessage } from "../utils/errors";
import {
  formatCountry,
  formatDate,
  formatDuration,
  formatLanguage,
  formatSeasonName,
  formatStatus,
  formatVotes,
  formatYear,
} from "../utils/format";
import { localizeTextFields, type TextLocaleInfo } from "../utils/localize";
import { EASE_OUT, listContainer, listItem, SPRING_PILL } from "../utils/motion";
import { preferredTitle } from "../utils/title";
import { pickTrailerKey } from "../utils/trailer";
import { pickTitleLogo } from "../utils/artwork";
import { findWatchProgress } from "../utils/watchProgress";

type ShowView = TvDetail & { textLocale?: TextLocaleInfo };

type SeasonView = {
  detail: SeasonDetail;
};

export default function TvDetail() {
  const { id } = useParams<{ id: string }>();
  const { lang, isEn, copy } = useLanguage();
  const reducedMotion = usePrefersReducedMotion();
  const [searchParams] = useSearchParams();
  const initialSeason = searchParams.get("season");
  const initialEpisode = searchParams.get("episode");
  const numericId = Number(id);
  const valid = Number.isInteger(numericId) && numericId > 0;
  const [selectedSeason, setSelectedSeason] = useState<number | null>(() =>
    initialSeason !== null && Number.isInteger(Number(initialSeason)) ? Number(initialSeason) : null,
  );
  const [playbackSeason, setPlaybackSeason] = useState<number | null>(() =>
    initialSeason !== null && Number.isInteger(Number(initialSeason)) ? Number(initialSeason) : null,
  );
  const [playbackEpisode, setPlaybackEpisode] = useState<number>(() =>
    initialEpisode !== null && Number.isInteger(Number(initialEpisode)) && Number(initialEpisode) > 0
      ? Number(initialEpisode)
      : 1,
  );
  // Halaman serial dibuka untuk memilih episode, jadi bagian musim yang tampil lebih dulu.
  const [activeSection, setActiveSection] = useState("musim");

  const state = useApi<ShowView>(
    async (signal) => {
      if (!valid) {
        return {
          ok: false as const,
          status: 404,
          code: "NOT_FOUND",
          message: copy.tv.notFoundBody,
        };
      }
      const primary = await api.tvDetail(numericId, signal);
      if (!primary.ok || isEn) return primary;
      const localized = await localizeTextFields(
        primary.data,
        () => api.tvDetailEn(numericId, signal),
        signal,
      );
      return { ok: true as const, data: { ...localized.data, textLocale: localized.locale } };
    },
    [numericId, lang, isEn, valid, copy],
  );

  const show = state.data;
  const excluded = Boolean(show && isExcludedTitle(show));
  const title = show
    ? preferredTitle(show.name, show.original_name, show.original_language)
    : "";
  useDocumentTitle(title || (state.loading ? copy.tv.loadingTitle : copy.tv.fallbackTitle));

  const defaultSeason =
    show?.seasons.find((s) => s.season_number >= 1)?.season_number ?? show?.seasons[0]?.season_number ?? null;
  const seasonNumber = selectedSeason ?? defaultSeason;
  const seasonState = useApi<SeasonView>(
    async (signal) => {
      if (!show || seasonNumber === null) {
        return {
          ok: false as const,
          status: 404,
          code: "EMPTY",
          message: copy.tv.seasonUnavailable,
        };
      }
      const primary = await api.seasonDetail(show.id, seasonNumber, signal);
      if (!primary.ok) return primary;
      if (isEn) {
        return {
          ok: true as const,
          data: {
            detail: primary.data,
          },
        };
      }

      const genericName = (name: string) => /^Episode \d+$/i.test(name.trim());
      const englishOriginal = show.original_language.toLowerCase().startsWith("en");
      const needsEnglish = primary.data.episodes.some(
        (episode) => englishOriginal || !episode.overview.trim() || genericName(episode.name),
      );
      const english = needsEnglish
        ? await api.seasonDetailEn(show.id, seasonNumber, signal)
        : null;
      const byNumber = new Map(
        english && english.ok
          ? english.data.episodes.map((episode) => [episode.episode_number, episode] as const)
          : [],
      );

      const gaps = primary.data.episodes.map((episode) => {
        const alt = byNumber.get(episode.episode_number);
        return {
          episode,
          englishOverview: englishOriginal
            ? alt?.overview.trim() || episode.overview.trim()
            : !episode.overview.trim() ? alt?.overview.trim() ?? "" : "",
          englishName: genericName(episode.name) ? alt?.name.trim() ?? "" : "",
        };
      });

      const missingOverviews = gaps
        .map((gap) => gap.englishOverview)
        .filter((text) => text.length > 0);
      const translation =
        missingOverviews.length > 0 ? await translateTexts(missingOverviews, signal) : null;
      const translated = new Map<string, string>();
      if (translation?.ok) {
        missingOverviews.forEach((source, index) => {
          translated.set(source, translation.data.texts[index] ?? source);
        });
      }

      const episodes = gaps.map(({ episode, englishOverview, englishName }) => {
        let overview = episode.overview;
        if ((englishOriginal || !overview.trim()) && englishOverview) {
          const result = translated.get(englishOverview);
          if (result) {
            overview = result;
          } else {
            overview = englishOverview;
          }
        }
        return {
          ...episode,
          name: englishName || episode.name,
          overview,
        };
      });

      return {
        ok: true as const,
        data: {
          detail: { ...primary.data, episodes },
        },
      };
    },
    [show?.id, seasonNumber, lang, isEn, copy],
  );

  const similarItems = useMemo(() => pageToItems(show?.similar, "tv", 15), [show?.similar]);
  const recommendedItems = useMemo(
    () => pageToItems(show?.recommendations, "tv", 15),
    [show?.recommendations],
  );

  if (state.loading) return <DetailSkeleton />;

  if (state.error || !show || excluded) {
    const notFound = state.code === "NOT_FOUND" || excluded;
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-extrabold">
          {notFound ? copy.tv.notFoundTitle : copy.tv.errorTitle}
        </h1>
        <p className="mt-3 text-mist">
          {notFound ? copy.tv.notFoundBody : errorMessage(lang, state.code, state.error ?? "")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {notFound ? (
            <Link
              to="/series"
              className="btn-primary"
            >
              {copy.tv.browseCatalog}
            </Link>
          ) : (
            <button
              type="button"
              onClick={state.reload}
              className="btn-primary"
            >
              {copy.common.retry}
            </button>
          )}
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded-full border border-haze px-6 text-sm font-semibold text-paper transition hover:border-mist"
          >
            {copy.common.home}
          </Link>
        </div>
      </div>
    );
  }

  const activePlaybackSeason = playbackSeason ?? defaultSeason;
  const targetId = show.external_ids?.imdb_id || show.id;
  const titleLogo = pickTitleLogo(show.images?.logos);
  const embedUrl =
    targetId && activePlaybackSeason !== null
      ? `https://embedmaster.link/tv/${targetId}/${activePlaybackSeason}/${playbackEpisode}`
      : null;
  const playbackEpisodeData = seasonState.data?.detail.episodes.find(
    (episode) => episode.season_number === activePlaybackSeason && episode.episode_number === playbackEpisode,
  );
  const savedEpisodeProgress = playbackEpisodeData
    ? findWatchProgress("series", show.id, playbackEpisodeData.id)
    : undefined;
  const requestedSeason = Number(searchParams.get("season"));
  const requestedEpisode = Number(searchParams.get("episode"));
  const requestedTime =
    requestedSeason === activePlaybackSeason && requestedEpisode === playbackEpisode
      ? Number(searchParams.get("t")) || 0
      : 0;
  const resumeTime = Math.max(
    0,
    savedEpisodeProgress?.currentTime ?? requestedTime,
  );
  const autoplayOnResume = searchParams.get("autoplay") === "1";

  const crew = show.credits?.crew ?? [];
  const cast = show.credits?.cast ?? [];
  const creators = show.created_by.length > 0
    ? show.created_by
    : Array.from(
        new Map(crew.filter((c) => c.job === "Creator").map((c) => [c.id, c])).values(),
      );
  const trailerKey = pickTrailerKey(show.videos?.results);
  const originalDiffers = show.original_name.trim() !== title.trim();
  const genres = show.genres.filter((g) => !isExcludedGenre(g.id));
  const rating = show.content_ratings?.results.find((r) => r.iso_3166_1 === "US")?.rating
    ?? show.content_ratings?.results[0]?.rating
    ?? "";
  const runtime = formatDuration(show.episode_run_time[0] ?? null);
  const airRange = [formatYear(show.first_air_date), show.last_air_date ? formatYear(show.last_air_date) : ""]
    .filter(Boolean)
    .join(` ${copy.tv.yearRangeSeparator} `);
  const firstAir = formatDate(show.first_air_date);
  const lastAir = formatDate(show.last_air_date);
  const sectionItems = [
    { id: "sinopsis", label: copy.tv.overview },
    { id: "musim", label: copy.tv.seasonsHeading },
    ...(cast.length > 0 ? [{ id: "pemeran", label: copy.tv.mainCast }] : []),
    { id: "produksi", label: copy.tv.productionInfo },
    ...((similarItems?.length ?? 0) > 0 || (recommendedItems?.length ?? 0) > 0
      ? [{ id: "serupa", label: copy.tv.similar }]
      : []),
  ];

  return (
    <>
      <MoviePlayer
        title={title}
        embedUrl={embedUrl}
        backdropSrc={show.backdrop_path ? backdropUrl(show.backdrop_path) : null}
        resumeTime={resumeTime}
        autoplayOnResume={autoplayOnResume}
        progress={playbackEpisodeData ? {
          contentId: show.id,
          title,
          posterPath: show.poster_path,
          backdropPath: show.backdrop_path,
          titleLogoPath: titleLogo?.file_path ?? null,
          titleLogoWidth: titleLogo?.width,
          titleLogoHeight: titleLogo?.height,
          artworkResolved: true,
          type: "series",
          episodeId: playbackEpisodeData.id,
          seasonNumber: activePlaybackSeason ?? undefined,
          episodeNumber: playbackEpisode,
        } : undefined}
      />

      <nav
        aria-label={copy.tv.sectionNav}
        className="border-y border-white/10 bg-[#df1227]/80 backdrop-blur-md max-sm:static sm:sticky sm:top-[4.25rem] sm:z-20"
      >
        <div className="no-scrollbar mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
          {sectionItems.map((item) => (
            <button
              key={item.id}
              id={`tab-${item.id}`}
              type="button"
              aria-pressed={activeSection === item.id}
              onClick={() => setActiveSection(item.id)}
              className={`relative inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-bold text-[#fbdb88] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night ${
                activeSection === item.id ? "" : "hover:bg-night/10"
              }`}
            >
              {activeSection === item.id && (
                <motion.span
                  layoutId="tv-tab-pill"
                  className="absolute inset-0 rounded-full bg-[#0d0b1b]"
                  transition={SPRING_PILL}
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {activeSection === "musim" && <motion.section
        id="panel-musim"
        aria-labelledby="tab-musim"
        tabIndex={0}
        aria-label={copy.tv.seasonsSection}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: EASE_OUT }}
        className="mx-auto mt-10 max-w-7xl scroll-mt-36 px-3 sm:px-6"
      >
        <h2 className="font-display text-xl font-bold tracking-tight sm:text-2xl">
          {copy.tv.seasonsHeading}
        </h2>

        {show.seasons.length === 0 && (
          <p className="mt-3 text-sm text-mist sm:mt-4">{copy.tv.seasonUnavailable}</p>
        )}

        <div
          role="group"
          aria-label={copy.tv.chooseSeason}
          className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1 sm:mt-4"
        >
          {show.seasons.map((season) => (
            <button
              key={season.id}
              type="button"
              onClick={() => setSelectedSeason(season.season_number)}
              aria-pressed={seasonNumber === season.season_number}
              className={`chip ${seasonNumber === season.season_number ? "chip-active" : "chip-idle"}`}
            >
              {formatSeasonName(season.name)}
              <span className="sr-only">, {copy.tv.episodeCount(season.episode_count)}</span>
            </button>
          ))}
        </div>

        {seasonState.loading && (
          <ul className="mt-4 space-y-3 sm:mt-6 sm:space-y-5" aria-label="Loading episodes" aria-busy="true">
            {Array.from({ length: 4 }, (_, index) => (
              <li key={index} className="glass grid grid-cols-[minmax(100px,34%)_minmax(0,1fr)] gap-3 rounded-card p-2.5 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4 sm:p-4">
                <SkeletonBox className="aspect-video w-full rounded-card" />
                <div className="pt-1">
                  <SkeletonBox className="h-3 w-2/3 rounded" />
                  <SkeletonBox className="mt-2 h-5 w-4/5 rounded" />
                  <SkeletonBox className="mt-3 h-3 w-full rounded" />
                  <SkeletonBox className="mt-2 h-3 w-5/6 rounded" />
                </div>
              </li>
            ))}
          </ul>
        )}

        {!seasonState.loading && seasonState.error && seasonState.code !== "EMPTY" && (
          <div className="glass mt-6 rounded-card px-4 py-5 text-center" role="alert">
            <p className="text-sm text-paper">{copy.tv.episodesError}</p>
            <p className="mt-1 text-xs text-mist">
              {errorMessage(lang, seasonState.code, seasonState.error)}
            </p>
            <button
              type="button"
              onClick={seasonState.reload}
              className="btn-primary mt-4"
            >
              {copy.common.retry}
            </button>
          </div>
        )}

        {!seasonState.loading && !seasonState.error && seasonState.data && (
          <>
            <motion.ul
              key={`${show.id}-${seasonNumber}`}
              variants={listContainer}
              initial="hidden"
              animate="show"
              className="mt-4 space-y-3 sm:mt-6 sm:space-y-5"
            >
              {seasonState.data.detail.episodes.map((episode, index) => (
                <motion.li key={episode.id} variants={listItem} custom={index}>
                  <button
                    type="button"
                    aria-pressed={activePlaybackSeason === seasonNumber && playbackEpisode === episode.episode_number}
                    onClick={() => {
                      if (seasonNumber !== null) setPlaybackSeason(seasonNumber);
                      setPlaybackEpisode(episode.episode_number);
                      document.getElementById("movie-player")?.scrollIntoView({
                        behavior: reducedMotion ? "auto" : "smooth",
                      });
                    }}
                    className={`glass grid w-full min-w-0 grid-cols-[minmax(100px,34%)_minmax(0,1fr)] items-start gap-3 rounded-card p-2.5 text-left transition sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4 sm:p-4 ${
                      activePlaybackSeason === seasonNumber && playbackEpisode === episode.episode_number
                        ? "border-clix"
                        : "hover:border-haze"
                    }`}
                  >
                    <TmdbImage
                      kind="still"
                      src={stillUrl(episode.still_path)}
                      alt={copy.common.stillAlt(episode.name)}
                      className="rounded-card ring-1 ring-paper/10"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs text-mist">
                        Episode {episode.episode_number}
                        {episode.runtime ? ` • ${formatDuration(episode.runtime)}` : ""}
                        {episode.air_date ? ` • ${formatDate(episode.air_date)}` : ""}
                        {episode.vote_average > 0 ? ` • ${episode.vote_average.toFixed(1)}` : ""}
                      </span>
                      <span className="mt-0.5 block break-words font-display text-base font-bold leading-snug text-paper sm:mt-1 sm:text-lg">
                        {episode.name}
                      </span>
                      {episode.overview && (
                        <span className="mt-1 block max-h-8 overflow-hidden text-xs leading-snug text-paper/85 sm:mt-1.5 sm:max-h-10 sm:text-sm">
                          {episode.overview}
                        </span>
                      )}
                    </span>
                  </button>
                </motion.li>
              ))}
            </motion.ul>
          </>
        )}
      </motion.section>}

      {activeSection === "sinopsis" && <motion.section
        id="panel-sinopsis"
        aria-labelledby="tab-sinopsis"
        tabIndex={0}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: EASE_OUT }}
        className="relative isolate overflow-hidden"
      >
        <div className="absolute inset-0 -z-10">
          {show.backdrop_path && (
            <TmdbImage kind="backdrop" fill eager src={backdropUrl(show.backdrop_path)} alt="" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-night via-night/90 to-night/55" />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-night to-transparent" />
        </div>

        <div className="mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 md:pt-16">
          <div>
            <h1 className="font-display text-4xl font-extrabold leading-[0.95] tracking-tight sm:text-6xl">
              <TitleLogo
                logos={show.images?.logos}
                title={title}
                className="max-h-24 drop-shadow-[0_2px_14px_rgba(9,8,26,0.9)] sm:max-h-32"
              />
            </h1>
            {originalDiffers && (
              <p className="mt-2 text-sm italic text-mist">
                {copy.tv.originalTitle}: {show.original_name}
              </p>
            )}
            {show.tagline && <p className="mt-3 italic text-lg text-paper/90">{show.tagline}</p>}

            <dl className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-mist">
              {show.vote_average > 0 && (
                <div className="flex items-center gap-1.5">
                  <dt className="sr-only">{copy.common.rating}</dt>
                  <dd className="font-semibold text-gold">
                    {show.vote_average.toFixed(1)} / 10
                    <span className="ml-2 font-normal text-mist">({formatVotes(show.vote_count)})</span>
                  </dd>
                </div>
              )}
              {airRange && (
                <div>
                  <dt className="sr-only">{copy.tv.airPeriod}</dt>
                  <dd>{airRange}</dd>
                </div>
              )}
              {runtime && (
                <div>
                  <dt className="sr-only">{copy.tv.episodeRuntime}</dt>
                  <dd>{runtime} {copy.tv.perEpisode}</dd>
                </div>
              )}
              <div>
                <dt className="sr-only">{copy.tv.seasonCount}</dt>
                <dd>
                  {copy.tv.seasonsEpisodes(show.number_of_seasons, show.number_of_episodes)}
                </dd>
              </div>
              {rating && (
                <div>
                  <dt className="sr-only">{copy.tv.ageRating}</dt>
                  <dd className="rounded border border-mist/50 px-1.5 text-xs">{rating}</dd>
                </div>
              )}
            </dl>

            {genres.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {genres.map((g) => (
                  <li key={g.id}>
                    <Link
                      to={`/series?genre=${g.id}`}
                      className="glass inline-flex min-h-11 items-center rounded-full px-3 py-1 text-xs font-medium text-paper transition hover:border-clix/50 hover:bg-clix/15"
                    >
                      {g.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-6 max-w-2xl leading-relaxed text-paper/90">
              {show.overview || copy.common.overviewEmpty}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <WatchlistButton item={{ id: show.id, mediaType: "tv" }} title={title} />
              {trailerKey && <TrailerButton trailerKey={trailerKey} title={title} />}
            </div>

            {creators.length > 0 && (
              <dl className="mt-8 max-w-2xl">
                <dt className="text-sm text-mist">{copy.tv.creators}</dt>
                <dd className="mt-1 font-medium">
                  {creators.map((p, i) => (
                    <span key={p.id}>
                      {i > 0 && ", "}
                      <Link to={`/person/${p.id}`} className="text-clixText transition hover:text-paper">
                        {p.name}
                      </Link>
                    </span>
                  ))}
                </dd>
              </dl>
            )}
          </div>
        </div>
      </motion.section>}

      {cast.length > 0 && activeSection === "pemeran" && (
        <motion.section
          id="panel-pemeran"
          aria-labelledby="tab-pemeran"
          tabIndex={0}
          aria-label={copy.tv.castSection}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: EASE_OUT }}
          className="mx-auto mt-10 max-w-7xl scroll-mt-36 px-4 sm:px-6"
        >
          <h2 className="font-display text-2xl font-bold tracking-tight">{copy.tv.mainCast}</h2>
          <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {cast.slice(0, 12).map((person, index) => (
              <CastCard key={`${person.id}-${index}`} person={person} index={index} />
            ))}
          </ul>
        </motion.section>
      )}

      {activeSection === "produksi" && <motion.section
        id="panel-produksi"
        aria-labelledby="tab-produksi"
        tabIndex={0}
        aria-label={copy.tv.productionInfo}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: EASE_OUT }}
        className="mx-auto mt-10 max-w-7xl scroll-mt-36 px-4 sm:px-6"
      >
        <h2 className="font-display text-2xl font-bold tracking-tight">{copy.tv.productionInfo}</h2>
        <dl className="glass mt-5 grid max-w-4xl gap-5 rounded-panel p-5 sm:grid-cols-2 lg:grid-cols-3">
          {show.production_companies.length > 0 && (
            <div>
              <dt className="text-sm text-mist">{copy.tv.productionCompanies}</dt>
              <dd className="mt-1 font-medium">{show.production_companies.map((c) => c.name).join(", ")}</dd>
            </div>
          )}
          {show.production_countries.length > 0 && (
            <div>
              <dt className="text-sm text-mist">{copy.tv.productionCountries}</dt>
              <dd className="mt-1 font-medium">
                {show.production_countries
                  .map((c) => formatCountry(c.iso_3166_1, c.name))
                  .join(", ")}
              </dd>
            </div>
          )}
          <div>
            <dt className="text-sm text-mist">{copy.tv.originalLanguage}</dt>
            <dd className="mt-1 font-medium">{formatLanguage(show.original_language)}</dd>
          </div>
          <div>
            <dt className="text-sm text-mist">{copy.tv.status}</dt>
            <dd className="mt-1 font-medium">{formatStatus(show.status)}</dd>
          </div>
          <div>
            <dt className="text-sm text-mist">{copy.tv.firstAir}</dt>
            <dd className="mt-1 font-medium">{firstAir || copy.common.notAvailable}</dd>
          </div>
          {lastAir && (
            <div>
              <dt className="text-sm text-mist">{copy.tv.lastAir}</dt>
              <dd className="mt-1 font-medium">{lastAir}</dd>
            </div>
          )}
        </dl>
      </motion.section>}

      {activeSection === "serupa" && <motion.div
        id="panel-serupa"
        aria-labelledby="tab-serupa"
        tabIndex={0}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: EASE_OUT }}
        className="mt-8 scroll-mt-36"
      >
        <MediaRow title={copy.tv.similar} items={similarItems} loading={state.loading} error={null} />
        <MediaRow title={copy.tv.recommended} items={recommendedItems} loading={state.loading} error={null} />
      </motion.div>}
    </>
  );
}

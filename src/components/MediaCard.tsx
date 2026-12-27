import { memo } from "react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import type { MediaItem } from "../api/transform";
import { backdropUrl, logoUrl, posterSrcSet, posterUrl } from "../api/images";
import { useLanguage } from "../context/Language";
import { formatYear } from "../utils/format";
import WatchlistButton from "./WatchlistButton";
import TmdbImage from "./TmdbImage";
import { useMediaArtwork } from "../hooks/useMediaArtwork";

const MotionLink = motion.create(Link);

export function mediaHref(item: MediaItem): string {
  return item.mediaType === "tv" ? `/series/${item.id}` : `/movie/${item.id}`;
}

interface Props {
  item: MediaItem;
  /** Posisi dalam daftar berperingkat, ditampilkan sebagai angka besar di poster. */
  rank?: number;
  /** Tampilkan label Film/Serial, dipakai pada daftar campuran seperti hasil pencarian. */
  showType?: boolean;
  landscape?: boolean;
}

function MediaCard({ item, rank, showType = false, landscape }: Props) {
  const { copy } = useLanguage();
  const useLandscape = landscape ?? rank === undefined;
  const { targetRef, logo } = useMediaArtwork(item, useLandscape);
  const year = formatYear(item.date);
  const typeLabel = item.mediaType === "tv" ? copy.common.tvLabel : copy.common.movieLabel;
  const rating = item.voteAverage > 0 && (
    <span className="inline-flex items-center gap-1 text-gold">
      <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor" aria-hidden="true">
        <path d="M10 1.8l2.5 5.3 5.8.7-4.3 4 1.1 5.7L10 14.6l-5.1 2.9L6 11.8 1.7 7.8l5.8-.7L10 1.8z" />
      </svg>
      <span className="sr-only">{copy.common.rating} </span>
      {item.voteAverage.toFixed(1)}
    </span>
  );
  const metadata = (
    <p className="mt-0.5 flex items-center gap-2 text-xs tabular-nums text-mist">
      {rating}
      {year && <span>{year}</span>}
    </p>
  );
  const imageClass = "media-poster rounded-card ring-1 ring-paper/10 transition duration-200 group-hover:shadow-raise group-hover:ring-paper/30";

  return (
    <article ref={targetRef} className="group relative">
      <MotionLink
        to={mediaHref(item)}
        whileHover={{ y: -4 }}
        whileTap={{ scale: 0.985 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        className="block rounded-card"
      >
        <div className={`relative ${useLandscape ? "aspect-[2/3] overflow-hidden rounded-card bg-dusk sm:aspect-video" : ""}`}>
          {rank !== undefined && (
            <span
              aria-hidden="true"
              className={`absolute inset-y-0 right-[57%] z-20 flex select-none items-center bg-gradient-to-b bg-clip-text font-display text-[12rem] font-black leading-none tracking-[-0.08em] text-transparent sm:text-[15rem] ${
                rank <= 3 ? "from-clixText via-clix/40 to-transparent" : "from-paper/85 via-paper/25 to-transparent"
              }`}
              style={{ WebkitTextStroke: "1px rgba(246, 243, 255, 0.14)" }}
            >
              {rank}
            </span>
          )}
          <div className={useLandscape ? "absolute inset-0" : `relative ${rank !== undefined ? "z-10 ml-auto w-[58%]" : ""}`}>
            {useLandscape ? (
              <>
                <TmdbImage
                  kind="poster"
                  fill
                  src={posterUrl(item.posterPath)}
                  srcSet={posterSrcSet(item.posterPath)}
                  sizes="(min-width: 1280px) 200px, (min-width: 1024px) 180px, (min-width: 640px) 176px, 45vw"
                  alt={copy.common.posterAlt(item.title)}
                  className={`${imageClass} sm:hidden`}
                />
                <TmdbImage
                  kind="backdrop"
                  fill
                  src={backdropUrl(item.backdropPath) ?? posterUrl(item.posterPath)}
                  alt=""
                  className={`${imageClass} hidden sm:block`}
                />
              </>
            ) : (
              <TmdbImage
                kind="poster"
                src={posterUrl(item.posterPath)}
                srcSet={posterSrcSet(item.posterPath)}
                sizes={rank !== undefined
                  ? "(min-width: 1280px) 176px, (min-width: 640px) 160px, 32vw"
                  : "(min-width: 1280px) 176px, (min-width: 640px) 160px, 45vw"}
                alt={copy.common.posterAlt(item.title)}
                className={imageClass}
              />
            )}
            {showType && (
              <span className={`absolute left-2 top-2 z-20 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-paper/20 ${
                item.mediaType === "tv" ? "bg-gold text-night" : "bg-clix text-paper"
              }`}>
                {typeLabel}
              </span>
            )}
          </div>
          {useLandscape && (
            <div className="absolute inset-x-0 bottom-0 z-10 hidden px-4 pb-4 sm:block">
              {logo ? (
                <img
                  src={logoUrl(logo.file_path) ?? undefined}
                  alt={item.title}
                  width={logo.width}
                  height={logo.height}
                  loading="lazy"
                  decoding="async"
                  className="mb-1 max-h-12 max-w-[82%] object-contain object-left drop-shadow-lg"
                />
              ) : (
                <span className="mb-1 block line-clamp-2 font-display text-sm font-bold text-paper drop-shadow sm:text-base">
                  {item.title}
                </span>
              )}
            </div>
          )}
          {rank !== undefined && <span className="sr-only">{copy.common.rank(rank)}</span>}
        </div>
        <div className="mt-2.5 px-0.5">
          <h3 className={`line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-paper ${useLandscape ? "sm:hidden" : ""}`}>
            {item.title}
          </h3>
          {metadata}
        </div>
      </MotionLink>
      <WatchlistButton
        item={{ id: item.id, mediaType: item.mediaType }}
        title={item.title}
        variant="icon"
        className="absolute right-2 top-2 opacity-100 sm:opacity-0 sm:transition-opacity sm:focus-visible:opacity-100 sm:group-hover:opacity-100"
      />
    </article>
  );
}

export default memo(MediaCard);

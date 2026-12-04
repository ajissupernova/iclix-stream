import { Link } from "react-router-dom";
import { posterUrl } from "../api/images";
import { useLanguage } from "../context/Language";
import type { WatchProgress } from "../utils/watchProgress";
import TmdbImage from "./TmdbImage";

export default function ContinueWatchingRow({ items }: { items: WatchProgress[] }) {
  const { copy } = useLanguage();
  if (!items.length) return null;

  return (
    <section aria-label={copy.home.continueWatching} className="py-5 sm:py-8">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <h2 className="font-display text-xl font-bold tracking-tight sm:text-[1.65rem]">
          {copy.home.continueWatching}
        </h2>
        <ul className="no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:gap-4">
          {items.map((item) => {
            const percent = item.duration > 0
              ? Math.min(100, Math.floor((item.currentTime / item.duration) * 100))
              : 0;
            const href = item.type === "movie"
              ? `/film/${item.contentId}?t=${Math.floor(item.currentTime)}`
              : `/serial/${item.contentId}?season=${item.seasonNumber}&episode=${item.episodeNumber}&t=${Math.floor(item.currentTime)}`;
            return (
              <li key={`${item.type}:${item.contentId}:${item.episodeId ?? ""}`} className="w-32 shrink-0 snap-start sm:w-44 lg:w-48">
                <Link to={href} className="group block rounded-card transition-transform duration-200 ease-out hover:-translate-y-1 focus-visible:-translate-y-1">
                  <TmdbImage
                    kind="poster"
                    src={posterUrl(item.posterPath)}
                    alt={copy.common.posterAlt(item.title)}
                    className="media-poster rounded-card ring-1 ring-paper/10 transition duration-200 group-hover:shadow-raise group-hover:ring-paper/30"
                  />
                  <span className="mt-2 block truncate px-0.5 text-sm font-semibold text-paper">{item.title}</span>
                  {item.type === "series" && (
                    <span className="mt-0.5 block px-0.5 text-xs text-mist">
                      {copy.home.episodeLabel(item.seasonNumber ?? 0, item.episodeNumber ?? 0)}
                    </span>
                  )}
                  <span className="mt-2 flex items-center gap-2 px-0.5">
                    <span
                      className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
                      role="progressbar"
                      aria-label={copy.home.watchProgress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={percent}
                    >
                      <span className="block h-full rounded-full bg-clix" style={{ width: `${percent}%` }} />
                    </span>
                    <span className="text-xs tabular-nums text-mist">{percent}%</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

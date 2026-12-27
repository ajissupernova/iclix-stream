import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router-dom";
import { backdropUrl, logoUrl, posterUrl } from "../api/images";
import { useLanguage } from "../context/Language";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { EASE_OUT, listContainer, listItem } from "../utils/motion";
import { removeWatchProgressTitle, type WatchProgress } from "../utils/watchProgress";
import TmdbImage from "./TmdbImage";

const MotionLink = motion.create(Link);

function groupByTitle(items: WatchProgress[]): WatchProgress[] {
  const latest = new Map<string, WatchProgress>();
  for (const item of items) {
    const key = `${item.type}:${item.contentId}`;
    const current = latest.get(key);
    if (!current || item.updatedAt > current.updatedAt) latest.set(key, item);
  }
  return [...latest.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export default function ContinueWatchingRow({ items }: { items: WatchProgress[] }) {
  const { copy } = useLanguage();
  const reducedMotion = usePrefersReducedMotion();
  const scroller = useRef<HTMLUListElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const entries = groupByTitle(items);

  useEffect(() => {
    const element = scroller.current;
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
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resizeObserver?.observe(element);
    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      element.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [entries.length]);

  useEffect(() => {
    if (!openMenu) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [openMenu]);

  if (!entries.length) return null;
  const scrollBy = (direction: -1 | 1) =>
    scroller.current?.scrollBy({
      left: direction * scroller.current.clientWidth * 0.8,
      behavior: reducedMotion ? "auto" : "smooth",
    });

  return (
    <section aria-label={copy.home.continueWatching} className="cv-continue py-5 sm:py-8">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex items-end justify-between gap-3">
        <h2 className="font-display text-xl font-bold tracking-tight sm:text-[1.65rem]">
          {copy.home.continueWatching}
        </h2>
          <div className="hidden gap-2 sm:flex">
            <button
              type="button"
              onClick={() => scrollBy(-1)}
              disabled={atStart}
              aria-label={copy.mediaRow.scrollLeft(copy.home.continueWatching)}
              className="icon-btn disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button
              type="button"
              onClick={() => scrollBy(1)}
              disabled={atEnd}
              aria-label={copy.mediaRow.scrollRight(copy.home.continueWatching)}
              className="icon-btn disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
        </div>
        <motion.ul
          ref={scroller}
          variants={listContainer}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: "some" }}
          className="no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:gap-4"
        >
          {entries.map((item, index) => {
            const itemKey = `${item.type}:${item.contentId}`;
            const percent = item.duration > 0
              ? Math.min(100, Math.floor((item.currentTime / item.duration) * 100))
              : 0;
            const href = item.type === "movie"
              ? `/movie/${item.contentId}?t=${Math.floor(item.currentTime)}&autoplay=1`
              : `/series/${item.contentId}?season=${item.seasonNumber}&episode=${item.episodeNumber}&t=${Math.floor(item.currentTime)}&autoplay=1`;
            return (
              <motion.li
                key={itemKey}
                variants={listItem}
                custom={index}
                className="relative w-[min(78vw,18rem)] shrink-0 snap-start sm:w-72 lg:w-80"
              >
                <MotionLink
                  to={href}
                  aria-label={`${item.title}${item.type === "series" ? `, ${copy.home.episodeLabel(item.seasonNumber ?? 0, item.episodeNumber ?? 0)}` : ""}, ${percent}%`}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ type: "spring", stiffness: 420, damping: 30 }}
                  className="group block rounded-card"
                >
                  <div className="relative aspect-video overflow-hidden rounded-card bg-dusk ring-1 ring-paper/10 transition group-hover:shadow-raise group-hover:ring-paper/30">
                    <div className="absolute inset-0 transition-transform duration-200 group-hover:scale-[1.03]">
                      <TmdbImage
                        kind="backdrop"
                        fill
                        src={backdropUrl(item.backdropPath) ?? posterUrl(item.posterPath)}
                        alt={copy.common.backdropAlt(item.title)}
                      />
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-night/95 via-night/20 to-transparent" aria-hidden="true" />
                    <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
                      {item.type === "series" && (
                        <span className="mb-1 block text-xs font-medium text-paper/85">
                          {copy.home.episodeLabel(item.seasonNumber ?? 0, item.episodeNumber ?? 0)}
                        </span>
                      )}
                      {item.titleLogoPath ? (
                        <img
                          src={logoUrl(item.titleLogoPath) ?? undefined}
                          alt=""
                          width={item.titleLogoWidth || 500}
                          height={item.titleLogoHeight || 180}
                          loading="lazy"
                          decoding="async"
                          className="max-h-10 max-w-[75%] object-contain object-left sm:max-h-12"
                        />
                      ) : (
                        <span className="block truncate font-display text-base font-bold text-paper drop-shadow sm:text-lg">
                          {item.title}
                        </span>
                      )}
                    </div>
                    <span className="absolute left-3 top-3 rounded bg-night/80 px-2 py-1 text-xs font-semibold tabular-nums text-paper">
                      {percent}%
                    </span>
                  </div>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-label={copy.home.watchProgress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                    <motion.span
                      className="block h-full origin-left rounded-full bg-clix"
                      style={{ width: `${percent}%` }}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: reducedMotion ? 0 : 0.45, ease: EASE_OUT }}
                    />
                  </span>
                </MotionLink>
                <div className="absolute right-2 top-2">
                  <button
                    type="button"
                    aria-label={copy.home.continueWatchingMenu(item.title)}
                    aria-haspopup="true"
                    aria-expanded={openMenu === itemKey}
                    onClick={() => setOpenMenu(openMenu === itemKey ? null : itemKey)}
                    className="glass-strong flex h-11 w-11 items-center justify-center rounded-full text-paper transition hover:brightness-125 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clix"
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
                      <circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" />
                    </svg>
                  </button>
                  <AnimatePresence>
                    {openMenu === itemKey && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.97 }}
                        transition={{ duration: 0.16, ease: EASE_OUT }}
                        className="glass-strong absolute right-0 top-12 z-10 min-w-52 origin-top-right rounded-lg p-1"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            removeWatchProgressTitle(item.type, item.contentId);
                            setOpenMenu(null);
                          }}
                          className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-sm text-red-400 transition hover:bg-red-500/10 hover:text-red-300 active:bg-red-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-clix"
                        >
                          <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                            <circle cx="10" cy="10" r="8" />
                            <path d="m7.5 7.5 5 5m0-5-5 5" strokeLinecap="round" />
                          </svg>
                          {copy.home.removeFromContinueWatching}
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.li>
            );
          })}
        </motion.ul>
      </div>
    </section>
  );
}

export function ContinueWatchingSkeleton() {
  const { copy } = useLanguage();
  return (
    <section
      aria-label={copy.home.continueWatching}
      aria-busy="true"
      className="py-5 sm:py-8"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <h2 className="font-display text-xl font-bold tracking-tight sm:text-[1.65rem]">
          {copy.home.continueWatching}
        </h2>
        <p className="sr-only" role="status">{copy.home.continueWatchingLoading}</p>
        <ul className="no-scrollbar mt-4 flex animate-pulse gap-3 overflow-hidden pb-2 sm:gap-4">
          {[0, 1, 2].map((item) => (
            <li key={item} className="w-[min(78vw,18rem)] shrink-0 sm:w-72 lg:w-80">
              <div className="aspect-video rounded-card bg-haze/40" />
              <div className="mt-2 h-1.5 rounded-full bg-haze/40" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

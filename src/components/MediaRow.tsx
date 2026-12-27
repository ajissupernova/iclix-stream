import { memo, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import type { MediaItem } from "../api/transform";
import { useLanguage } from "../context/Language";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { listContainer, listItem } from "../utils/motion";
import ErrorState from "./ErrorState";
import MediaCard from "./MediaCard";
import { MediaRowSkeleton } from "./Skeleton";

interface Props {
  title: string;
  seeAllHref?: string;
  items: MediaItem[] | null;
  loading: boolean;
  error: string | null;
  errorCode?: string | null;
  onRetry?: () => void;
  headingLevel?: 2 | 3;
  /** Tampilkan nomor urut besar di poster, dipakai untuk baris 10 teratas. */
  ranked?: boolean;
  /** Dipakai saat baris berada di dalam kolom grid yang sudah punya padding sendiri. */
  inset?: boolean;
  showType?: boolean;
}

function MediaRow({
  title,
  seeAllHref,
  items,
  loading,
  error,
  errorCode,
  onRetry,
  headingLevel = 2,
  ranked = false,
  inset = false,
  showType = false,
}: Props) {
  const { copy } = useLanguage();
  const reducedMotion = usePrefersReducedMotion();
  const scroller = useRef<HTMLUListElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const Heading = headingLevel === 3 ? "h3" : "h2";

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    let lastStart = true;
    let lastEnd = false;
    const update = () => {
      frame = 0;
      const start = el.scrollLeft <= 4;
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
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
    el.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resizeObserver?.observe(el);
    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      el.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [items]);

  if (!loading && !error && (items === null || items.length === 0)) return null;

  const scrollBy = (dir: 1 | -1) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reducedMotion ? "auto" : "smooth" });
  };

  const frame = inset ? "" : "mx-auto max-w-7xl px-4 sm:px-6";

  return (
    <section aria-label={title} className={`cv-row ${ranked ? "cv-row-ranked" : ""} py-5 sm:py-8`}>
      <div className={`${frame} flex items-end justify-between gap-3`}>
        <div className="flex items-baseline gap-4">
          <Heading className="text-balance font-display text-xl font-bold tracking-tight sm:text-[1.65rem]">
            {title}
          </Heading>
          {seeAllHref && !loading && !error && (
            <Link
              to={seeAllHref}
              className="min-h-11 text-sm font-medium text-mist underline-offset-4 transition hover:text-paper hover:underline"
            >
              {copy.common.seeAll}
            </Link>
          )}
        </div>
        <div className="hidden gap-2 sm:flex">
          <button
            type="button"
            onClick={() => scrollBy(-1)}
            disabled={atStart}
            aria-label={copy.mediaRow.scrollLeft(title)}
            className="icon-btn disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button
            type="button"
            onClick={() => scrollBy(1)}
            disabled={atEnd}
            aria-label={copy.mediaRow.scrollRight(title)}
            className="icon-btn disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
      </div>

      {loading && <MediaRowSkeleton inset={inset} landscape={!ranked} />}

      {!loading && error && (
        <div className={inset ? "mt-4" : "mx-auto mt-4 max-w-7xl px-4 sm:px-6"}>
          <ErrorState message={error} code={errorCode} onRetry={onRetry} compact />
        </div>
      )}

      {!loading && !error && items && items.length > 0 && (
        <div className="relative mt-4">
          <motion.ul
            ref={scroller}
            variants={listContainer}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: "some" }}
            className={`no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:gap-4 ${
              inset ? "" : "mx-auto max-w-7xl px-4 sm:px-6"
            }`}
          >
            {items.map((item, index) => (
              <motion.li
                key={`${item.mediaType}-${item.id}`}
                variants={listItem}
                custom={index}
                className={`${ranked ? "w-48 sm:w-64 lg:w-80" : "w-32 sm:w-72 lg:w-80"} shrink-0 snap-start`}
              >
                <MediaCard item={item} rank={ranked ? index + 1 : undefined} showType={showType} landscape={!ranked} />
              </motion.li>
            ))}
          </motion.ul>
          {!atEnd && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-night to-transparent sm:w-16"
            />
          )}
        </div>
      )}
    </section>
  );
}

export default memo(MediaRow);

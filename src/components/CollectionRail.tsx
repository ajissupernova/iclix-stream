import { useEffect, useId, useRef, useState } from "react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import type { CuratedCollection } from "../api/siteConfig";
import { listContainer, listItem } from "../utils/motion";

const MotionLink = motion.create(Link);

export default function CollectionRail({ collections, title = "Featured collections" }: { collections: CuratedCollection[]; title?: string }) {
  const track = useRef<HTMLUListElement>(null);
  const headingId = useId();
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const element = track.current;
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
    return () => {
      window.cancelAnimationFrame(frame);
      element.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [collections]);

  const move = (direction: -1 | 1) => {
    const element = track.current;
    if (element) {
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      element.scrollBy({ left: direction * element.clientWidth * 0.8, behavior });
    }
  };

  if (collections.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className="mx-auto w-full max-w-[var(--layout-max-width)] py-7">
      <div className="page-container flex items-end justify-between gap-4">
        <h2 id={headingId} className="font-display text-xl font-bold sm:text-2xl">{title}</h2>
        <div className="hidden gap-2 sm:flex">
          <button type="button" onClick={() => move(-1)} disabled={atStart} aria-label="Scroll collections left" className="icon-btn disabled:cursor-not-allowed disabled:opacity-40">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
          </button>
          <button type="button" onClick={() => move(1)} disabled={atEnd} aria-label="Scroll collections right" className="icon-btn disabled:cursor-not-allowed disabled:opacity-40">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
          </button>
        </div>
      </div>
      <motion.ul
        ref={track}
        tabIndex={0}
        aria-label="Featured collections, scroll horizontally to see all"
        variants={listContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, amount: "some" }}
        className="page-container no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 focus-visible:rounded-panel sm:gap-4"
      >
        {collections.map((collection, index) => (
          <motion.li
            key={collection.id}
            variants={listItem}
            custom={index}
            className="w-[min(78vw,18rem)] shrink-0 snap-start sm:w-72 lg:w-80"
          >
            <MotionLink
              to={`/collection/${collection.slug}`}
              aria-label={`Lihat koleksi ${collection.title}`}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.985 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              className="glass group relative flex aspect-video items-center justify-center overflow-hidden rounded-card p-3 transition-colors hover:border-lineStrong sm:p-4"
            >
              {collection.backdropUrl && <img src={collection.backdropUrl} alt="" width="1280" height="720" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" style={{ objectPosition: `${collection.homeCrop.x}% ${collection.homeCrop.y}%` }} />}
              <span className="absolute inset-0 bg-night/55 transition group-hover:bg-night/40" aria-hidden="true" />
              {collection.logoUrl
                 ? <img src={collection.logoUrl} alt="" width="500" height="160" loading="lazy" decoding="async" className="relative max-h-full max-w-full object-contain" />
                : <span className="relative text-center font-display text-lg font-bold sm:text-xl">{collection.title}</span>}
            </MotionLink>
          </motion.li>
        ))}
      </motion.ul>
    </section>
  );
}

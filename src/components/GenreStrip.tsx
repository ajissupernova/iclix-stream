import { motion } from "motion/react";
import { Link } from "react-router-dom";
import { api } from "../api/endpoints";
import { isExcludedGenre } from "../api/transform";
import { useLanguage } from "../context/Language";
import { useApi } from "../hooks/useApi";
import { listContainer, listItem } from "../utils/motion";

const MotionLink = motion.create(Link);
const MAX_GENRES = 12;

/**
 * Pintasan genre memakai daftar genre resmi TMDb, jadi labelnya ikut bahasa
 * yang sedang aktif dan setiap tautan menuju katalog yang benar-benar ada.
 */
export default function GenreStrip() {
  const { lang, copy } = useLanguage();
  const state = useApi((signal) => api.movieGenres(signal), [lang]);

  if (state.loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 sm:pt-8" aria-hidden="true">
        <div className="h-6 w-40 animate-pulse rounded bg-haze/40" />
        <div className="mt-4 flex flex-wrap gap-2">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="h-11 w-24 animate-pulse rounded-full bg-haze/30" />
          ))}
        </div>
      </div>
    );
  }

  const seen = new Set<string>();
  const genres = (state.data?.genres ?? [])
    .filter((genre) => {
      if (isExcludedGenre(genre.id) || seen.has(genre.name)) return false;
      seen.add(genre.name);
      return true;
    })
    .slice(0, MAX_GENRES);

  if (genres.length === 0) return null;

  return (
    <section aria-labelledby="genre-utama" className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 sm:pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="genre-utama" className="text-balance font-display text-xl font-bold tracking-tight sm:text-2xl">
          {copy.home.genresHeading}
        </h2>
        <Link
          to="/catalog"
          className="min-h-11 text-sm font-medium text-mist underline-offset-4 transition hover:text-paper hover:underline"
        >
          {copy.common.seeAll}
        </Link>
      </div>
      <motion.ul
        variants={listContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, amount: "some" }}
        className="no-scrollbar mt-3 flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:mt-4 sm:flex-wrap sm:overflow-visible sm:pb-0"
      >
        {genres.map((genre, index) => (
          <motion.li key={genre.id} variants={listItem} custom={index}>
            <MotionLink
              to={`/catalog?genre=${genre.id}`}
              whileTap={{ scale: 0.96 }}
              className="chip chip-idle"
            >
              {genre.name}
            </MotionLink>
          </motion.li>
        ))}
      </motion.ul>
    </section>
  );
}

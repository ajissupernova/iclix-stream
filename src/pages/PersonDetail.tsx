import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Link, useParams } from "react-router-dom";
import { posterUrl, profileUrl } from "../api/images";
import { api } from "../api/endpoints";
import { isExcludedTitle } from "../api/transform";
import type { PersonCreditItem } from "../api/tmdbTypes";
import { useLanguage } from "../context/Language";
import { useApi } from "../hooks/useApi";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import Breadcrumbs from "../components/Breadcrumbs";
import TmdbImage from "../components/TmdbImage";
import { DetailSkeleton } from "../components/Skeleton";
import { errorMessage } from "../utils/errors";
import { formatDate, formatDepartment, formatJob, formatYear } from "../utils/format";
import { EASE_OUT, listContainer, listItem } from "../utils/motion";
import { preferredTitle } from "../utils/title";

interface CreditEntry {
  item: PersonCreditItem;
  role: string;
  date: string;
  isJob: boolean;
}

function mergeCredits(cast: PersonCreditItem[], crew: PersonCreditItem[]): CreditEntry[] {
  return [
    ...cast.filter((item) => !isExcludedTitle(item)).map((item) => ({
      item,
      role: item.character || "",
      date: item.release_date || item.first_air_date || "",
      isJob: false,
    })),
    ...crew.filter((item) => !isExcludedTitle(item)).map((item) => ({
      item,
      role: item.job || "",
      date: item.release_date || item.first_air_date || "",
      isJob: true,
    })),
  ];
}

function ageFrom(birthday: string, until?: string | null): number | null {
  const start = new Date(birthday);
  const end = until ? new Date(until) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  let age = end.getFullYear() - start.getFullYear();
  const beforeBirthday =
    end.getMonth() < start.getMonth() ||
    (end.getMonth() === start.getMonth() && end.getDate() < start.getDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

export default function PersonDetail() {
  const { id } = useParams<{ id: string }>();
  const { lang, copy } = useLanguage();
  const numericId = Number(id);
  const valid = Number.isInteger(numericId) && numericId > 0;

  const state = useApi(
    (signal) =>
      valid
        ? api.personDetail(numericId, signal)
        : Promise.resolve({
            ok: false as const,
            status: 404,
            code: "NOT_FOUND",
            message: copy.person.notFoundBody,
          }),
    [numericId, lang, valid, copy],
  );

  const person = state.data;
  useDocumentTitle(
    person?.name ?? (state.loading ? copy.person.loadingTitle : copy.person.fallbackTitle),
  );

  const movieCredits = useMemo(
    () =>
      mergeCredits(person?.movie_credits?.cast ?? [], person?.movie_credits?.crew ?? []).sort((a, b) =>
        (b.date || "").localeCompare(a.date || ""),
      ),
    [person],
  );
  const tvCredits = useMemo(
    () =>
      mergeCredits(person?.tv_credits?.cast ?? [], person?.tv_credits?.crew ?? []).sort((a, b) =>
        (b.date || "").localeCompare(a.date || ""),
      ),
    [person],
  );
  const filmography = useMemo(() => [...movieCredits, ...tvCredits], [movieCredits, tvCredits]);
  const knownFor = useMemo(
    () =>
      [...(person?.movie_credits?.cast ?? []), ...(person?.tv_credits?.cast ?? [])]
        .filter((item) => item.poster_path && !isExcludedTitle(item))
        .sort((a, b) => b.popularity - a.popularity)
        .slice(0, 8),
    [person],
  );

  if (state.loading) return <DetailSkeleton />;

  if (state.error || !person) {
    const notFound = state.code === "NOT_FOUND";
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-extrabold">
          {notFound ? copy.person.notFoundTitle : copy.person.errorTitle}
        </h1>
        <p className="mt-3 text-mist">
          {notFound ? copy.person.notFoundBody : errorMessage(lang, state.code, state.error ?? "")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to="/"
            className="btn-primary"
          >
            {copy.common.home}
          </Link>
          {!notFound && (
            <button
              type="button"
              onClick={state.reload}
              className="btn-secondary"
            >
              {copy.common.retry}
            </button>
          )}
        </div>
      </div>
    );
  }

  const biography = person.biography.trim();
  const age = person.birthday ? ageFrom(person.birthday, person.deathday) : null;

  const creditCount = filmography.length;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 sm:py-8">
      <section className="relative -mx-4 flex min-h-[610px] flex-col justify-end overflow-hidden sm:mx-0 sm:min-h-0 sm:grid sm:grid-cols-[minmax(220px,300px)_minmax(0,1fr)] sm:items-center sm:gap-12 sm:overflow-visible">
        <div className="absolute inset-0 sm:relative sm:col-start-1 sm:row-start-1 sm:h-[420px] sm:self-center sm:rounded-panel">
          <TmdbImage
            kind="profile"
            fill
            eager
            src={profileUrl(person.profile_path)}
            alt={copy.common.photoAlt(person.name)}
            objectPosition="50% 28%"
            className="absolute inset-0 h-full w-full sm:rounded-panel"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-night via-night/35 to-night/5 sm:rounded-panel sm:bg-gradient-to-b sm:from-transparent sm:via-transparent sm:to-night/80" />
        </div>

        <Link
          to="/"
          aria-label={copy.common.home}
          className="glass-strong absolute left-4 top-4 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full text-paper transition hover:brightness-125 sm:hidden"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6M9 12h11" />
          </svg>
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE_OUT }}
          className="relative z-10 px-5 pb-8 text-center sm:col-start-2 sm:row-start-1 sm:px-0 sm:py-4 sm:text-left"
        >
          <div className="hidden sm:block">
            <Breadcrumbs
              items={[
                { label: copy.common.homeLabel, to: "/" },
                { label: person.name },
              ]}
            />
          </div>
          <p className="text-sm font-medium text-paper/80">
            {formatDepartment(person.known_for_department)}
          </p>
          <h1 className="mt-1 font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
            {person.name}
          </h1>

          <dl className="mx-auto mt-6 grid max-w-md grid-cols-3 divide-x divide-paper/20 sm:mx-0 sm:max-w-xl sm:divide-x-0 sm:gap-8">
            <div className="px-2 sm:px-0">
              <dd className="font-display text-xl font-bold tabular-nums sm:text-2xl">{creditCount}</dd>
              <dt className="mt-1 text-xs text-paper/75 sm:text-sm">{copy.person.filmography}</dt>
            </div>
            <div className="px-2 sm:px-0">
              <dd className="font-display text-xl font-bold tabular-nums sm:text-2xl">
                {age === null
                  ? copy.common.notAvailable
                  : `${age}${person.deathday ? ` (${copy.person.deceased})` : ""}`}
              </dd>
              <dt className="mt-1 text-xs text-paper/75 sm:text-sm">{copy.person.ageLabel}</dt>
            </div>
            <div className="px-2 sm:px-0">
              <dd className="font-display text-base font-bold sm:text-lg">{formatDepartment(person.known_for_department)}</dd>
              <dt className="mt-1 text-xs text-paper/75 sm:text-sm">{copy.person.knownFor}</dt>
            </div>
          </dl>
        </motion.div>
      </section>

      <div className="mt-8 grid gap-10 md:grid-cols-[minmax(0,1.2fr)_minmax(260px,0.8fr)] md:gap-12">
        <div className="min-w-0">
          <KnownForRow entries={knownFor} />
          <CreditPosterRow
            title={copy.person.filmography}
            entries={filmography}
            emptyText={copy.person.noMovieCredits}
          />
        </div>

        <aside className="glass rounded-panel p-5 sm:p-6">
          <section aria-label={copy.person.biography}>
            <h2 className="font-display text-2xl font-bold tracking-tight">{copy.person.biography}</h2>
            <Biography text={biography} />
          </section>
          <dl className="mt-6 grid gap-5 border-t border-white/10 pt-5 sm:grid-cols-2 md:grid-cols-1">
            {person.birthday && (
              <div>
                <dt className="text-sm text-mist">{copy.person.born}</dt>
                <dd className="mt-1 font-medium">
                  {formatDate(person.birthday)}
                  {person.deathday
                    ? copy.person.until(formatDate(person.deathday))
                    : age !== null
                      ? copy.person.age(age)
                      : ""}
                </dd>
              </div>
            )}
            {person.place_of_birth && (
              <div>
                <dt className="text-sm text-mist">{copy.person.placeOfBirth}</dt>
                <dd className="mt-1 font-medium">{person.place_of_birth}</dd>
              </div>
            )}
          </dl>
        </aside>
      </div>
    </div>
  );
}

function KnownForRow({ entries }: { entries: PersonCreditItem[] }) {
  const { copy } = useLanguage();
  return (
    <section aria-label={copy.person.knownFor}>
      <h2 className="font-display text-xl font-bold tracking-tight">{copy.person.knownFor}</h2>
      {entries.length === 0 ? (
        <p className="mt-3 text-sm text-mist">{copy.person.noMovieCredits}</p>
      ) : (
        <CreditRail label={copy.person.knownFor}>
          {entries.map((item, index) => {
            const title = preferredTitle(
              item.title || item.name || "",
              item.original_title || item.original_name || "",
              item.original_language,
            );
            const isTv = Boolean(item.first_air_date);
            return (
              <motion.li
                key={`${isTv ? "tv" : "movie"}-${item.id}-${index}`}
                variants={listItem}
                custom={index}
                whileHover={{ y: -3 }}
                transition={{ type: "spring", stiffness: 420, damping: 30 }}
                className="w-24 shrink-0 snap-start sm:w-32"
              >
                <Link
                  to={isTv ? `/series/${item.id}` : `/movie/${item.id}`}
                  className="group block rounded-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <TmdbImage
                    kind="poster"
                    src={posterUrl(item.poster_path)}
                    alt={copy.common.posterAlt(title)}
                    className="rounded-card ring-1 ring-paper/10 transition group-hover:ring-paper/30"
                  />
                  <span className="mt-2 block line-clamp-2 text-xs font-semibold leading-4 text-paper sm:text-sm">
                    {title}
                  </span>
                </Link>
              </motion.li>
            );
          })}
        </CreditRail>
      )}
    </section>
  );
}

function CreditPosterRow({
  title,
  entries,
  emptyText,
}: {
  title: string;
  entries: CreditEntry[];
  emptyText: string;
}) {
  const { copy } = useLanguage();
  const groups = new Map<string, CreditEntry[]>();
  for (const entry of entries) {
    const groupName = entry.isJob
      ? formatJob(entry.role)
      : copy.person.actingFilmography;
    groups.set(groupName, [...(groups.get(groupName) ?? []), entry]);
  }

  return (
    <section aria-label={title} className="mt-12">
      <h2 className="font-display text-2xl font-bold tracking-tight">{title}</h2>
      {entries.length === 0 ? (
        <p className="mt-3 text-sm text-mist">{emptyText}</p>
      ) : (
        <>
          {Array.from(groups, ([groupName, groupEntries]) => (
            <section key={groupName} aria-label={groupName} className="mt-7">
              <h3 className="font-display text-lg font-semibold tracking-tight">{groupName}</h3>
              <CreditRail label={groupName}>
                {groupEntries.map((entry, index) => (
                  <motion.li
                    key={`${entry.item.id}-${entry.role}-${entry.date}-${index}`}
                    variants={listItem}
                    custom={index}
                    whileHover={{ y: -3 }}
                    transition={{ type: "spring", stiffness: 420, damping: 30 }}
                    className="w-36 shrink-0 snap-start sm:w-44"
                  >
                    <Link
                      to={entry.item.first_air_date ? `/series/${entry.item.id}` : `/movie/${entry.item.id}`}
                      className="group block min-h-11 rounded-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                    >
                      <TmdbImage
                        kind="poster"
                        src={posterUrl(entry.item.poster_path)}
                        alt={copy.common.posterAlt(preferredTitle(
                          entry.item.title || entry.item.name || "",
                          entry.item.original_title || entry.item.original_name || "",
                          entry.item.original_language,
                        ))}
                        className="rounded-card ring-1 ring-paper/10 transition group-hover:ring-paper/30"
                      />
                      <span className="mt-2 block line-clamp-2 text-sm font-semibold leading-5 text-paper">
                        {preferredTitle(
                          entry.item.title || entry.item.name || "",
                          entry.item.original_title || entry.item.original_name || "",
                          entry.item.original_language,
                        )}
                      </span>
                      <span className="mt-1 block text-xs text-mist">
                        {[formatYear(entry.date), entry.isJob ? "" : entry.role]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </Link>
                  </motion.li>
                ))}
              </CreditRail>
            </section>
          ))}
        </>
      )}
    </section>
  );
}

function CreditRail({ label, children }: { label: string; children: ReactNode }) {
  const { copy } = useLanguage();
  const reducedMotion = usePrefersReducedMotion();
  const scroller = useRef<HTMLUListElement>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    let frame = 0;
    let lastOverflow = false;
    let lastStart = true;
    let lastEnd = false;
    const update = () => {
      frame = 0;
      const overflow = element.scrollWidth > element.clientWidth + 4;
      const start = element.scrollLeft <= 4;
      const end = element.scrollLeft + element.clientWidth >= element.scrollWidth - 4;
      if (overflow !== lastOverflow) {
        lastOverflow = overflow;
        setHasOverflow(overflow);
      }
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
  }, []);

  const scrollBy = (direction: -1 | 1) => {
    const element = scroller.current;
    if (element) {
      element.scrollBy({
        left: direction * element.clientWidth * 0.8,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    }
  };

  return (
    <div className="relative mt-3">
      <motion.ul
        ref={scroller}
        variants={listContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, amount: "some" }}
        className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 sm:gap-4"
      >
        {children}
      </motion.ul>
      {hasOverflow && (
        <div className="absolute -top-12 right-0 hidden gap-2 sm:flex">
          <button
            type="button"
            onClick={() => scrollBy(-1)}
            disabled={atStart}
            aria-label={copy.mediaRow.scrollLeft(label)}
            className="icon-btn disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button
            type="button"
            onClick={() => scrollBy(1)}
            disabled={atEnd}
            aria-label={copy.mediaRow.scrollRight(label)}
            className="icon-btn disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
      )}
    </div>
  );
}

function Biography({ text }: { text: string }) {
  const { copy } = useLanguage();

  if (text) {
    return <p className="mt-3 whitespace-pre-line leading-relaxed text-paper/90">{text}</p>;
  }
  return (
    <p className="mt-3 leading-relaxed text-paper/90">
      {copy.person.noBio}
    </p>
  );
}

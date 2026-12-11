import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useWatchlist } from "../context/Watchlist";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium transition ${
    isActive ? "bg-haze text-paper" : "text-mist hover:bg-panel hover:text-paper"
  }`;

const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
  `relative flex h-12 flex-1 items-center justify-center rounded-full transition ${
    isActive ? "bg-haze text-paper" : "text-mist active:bg-panel"
  }`;

type IconName = "home" | "movies" | "series" | "search" | "list";

const ICONS: Record<IconName, ReactNode> = {
  home: <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-9.5Z" />,
  movies: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7.5 4v16M16.5 4v16M3 9h4.5M3 15h4.5M16.5 9H21M16.5 15H21" />
    </>
  ),
  series: (
    <>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M9 21h6M12 17v4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </>
  ),
  list: <path d="M6 4h12v16l-6-4-6 4z" />,
};

function NavIcon({ name, className = "h-4 w-4" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

const LINKS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/katalog", label: "Movies", icon: "movies" },
  { to: "/serial", label: "TV Series", icon: "series" },
  { to: "/cari", label: "Search", icon: "search" },
];

export default function Navbar() {
  const { items } = useWatchlist();
  const [scrolled, setScrolled] = useState(false);
  const [pastSpotlight, setPastSpotlight] = useState(false);
  const location = useLocation();
  const isHome = location.pathname === "/";
  const isSpotlightPage = location.pathname === "/katalog" || location.pathname === "/serial";
  const isCollectionPage = location.pathname.startsWith("/koleksi/");
  const hasSpotlightHero = isHome || isSpotlightPage || isCollectionPage;
  const isSearchOrListPage = location.pathname === "/cari" || location.pathname === "/daftar-saya";
  const knownRoute =
    location.pathname === "/" ||
    location.pathname === "/katalog" ||
    location.pathname === "/serial" ||
    location.pathname === "/cari" ||
    location.pathname === "/daftar-saya" ||
    location.pathname === "/panduan" ||
    location.pathname === "/privacy-policy" ||
    location.pathname === "/terms-of-use" ||
    /^\/(film|serial|orang)\/[^/]+\/?$/.test(location.pathname) ||
    /^\/koleksi\/[^/]+\/?$/.test(location.pathname) ||
    /^\/panduan\/[^/]+\/?$/.test(location.pathname);
  const isNotFoundPage = !knownRoute;
  const isMediaDetailPage = /^\/(film|serial)\/[^/]+\/?$/.test(location.pathname);
  const isPersonPage = /^\/orang\/[^/]+\/?$/.test(location.pathname);
  const isSpotlightCarouselPage = isHome || isSpotlightPage;
  const solidHeader = isSpotlightCarouselPage ? pastSpotlight : scrolled;
  const hideMobileHeader =
    isMediaDetailPage || location.pathname === "/cari" || location.pathname === "/panduan" || /^\/panduan\/[^/]+\/?$/.test(location.pathname);
  const hasOverlayHeader = hasSpotlightHero || isSearchOrListPage || isNotFoundPage;
  const transparentAtTop =
    hasOverlayHeader ||
    isMediaDetailPage ||
    isPersonPage ||
    isSearchOrListPage ||
    isNotFoundPage;

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 8);
      const spotlight = document.querySelector<HTMLElement>(".spotlight-hero");
      setPastSpotlight(Boolean(spotlight && spotlight.getBoundingClientRect().bottom <= 0));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location.pathname]);

  const listLink = (
    <NavLink to="/daftar-saya" className={linkClass}>
      <NavIcon name="list" />
      My List
      {items.length > 0 && (
        <span className="ml-1.5 rounded-full bg-clix px-1.5 py-0.5 text-xs font-semibold text-paper">
          {items.length}
        </span>
      )}
    </NavLink>
  );

  return (
    <>
    <header
      className={`holiday-header ${
        isPersonPage
          ? "hidden sm:block sticky top-0 z-30 pt-6"
          : hasOverlayHeader
            ? "fixed inset-x-0 top-0 z-50 pt-5 sm:pt-6"
            : isMediaDetailPage
              ? "max-sm:static sm:sticky sm:top-0 sm:z-30 pt-5 sm:pt-6"
              : "sticky top-0 z-30 pt-5 sm:pt-6"
      } ${hideMobileHeader ? "max-sm:hidden" : ""} border-b transition-colors duration-200 ${
        solidHeader || !transparentAtTop
          ? "border-line bg-night/95 backdrop-blur"
          : "border-transparent bg-transparent"
      }`}
    >
      <nav
        aria-label="Main navigation"
        className="relative mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-1.5 sm:gap-4 sm:px-6 sm:py-2"
      >
        <Link to="/" className="relative z-10 inline-flex min-h-11 shrink-0 items-center gap-2">
          <span className="relative inline-flex shrink-0 items-center">
            <img src="/brand/logoiclix.webp" alt="iClix" className="block h-8 w-auto shrink-0 sm:h-9" />
            <img
              src="/brand/winter-hat-santa-claus-svgrepo-com.svg"
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute left-[8%] top-[-3px] z-10 h-5 w-5 -scale-x-100 object-contain"
            />
            <svg viewBox="0 0 16 16" className="pointer-events-none absolute left-[38%] top-[-4px] z-10 h-2 w-2 text-paper/75" aria-hidden="true">
              <path d="M8 1v14M2 4.5l12 7M2 11.5l12-7M5.5 2.5 8 4l2.5-1.5M5.5 13.5 8 12l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            <svg viewBox="0 0 16 16" className="pointer-events-none absolute right-[5%] top-[2px] z-10 h-1.5 w-1.5 text-paper/60" aria-hidden="true">
              <path d="M8 1v14M2 4.5l12 7M2 11.5l12-7M5.5 2.5 8 4l2.5-1.5M5.5 13.5 8 12l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </span>
          <svg viewBox="0 0 24 30" className="hidden h-6 w-5 shrink-0 sm:block" aria-hidden="true">
            <path fill="#24563e" d="m12 1 6 8h-3l6 8h-4l6 8H1l6-8H3l6-8H6z" />
            <path stroke="#d6b76c" strokeWidth="1.2" d="M12 8v14m-4-8h8m-11 7h14" />
            <circle cx="9" cy="10" r="1" fill="#c82333" />
            <circle cx="15" cy="17" r="1" fill="#f2c66d" />
          </svg>
        </Link>

        <div
          className={`absolute left-1/2 top-1/2 z-10 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-1 transition-all duration-200 lg:flex ${
            pastSpotlight
              ? "rounded-none border border-transparent bg-transparent p-0 shadow-none backdrop-blur-none"
              : "rounded-full border border-white/10 bg-night/65 p-1 shadow-lg shadow-black/15 backdrop-blur-md"
          }`}
        >
          {LINKS.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className={linkClass}>
              <NavIcon name={link.icon} />
              {link.label}
            </NavLink>
          ))}
          {listLink}
        </div>

      </nav>
    </header>

    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[60] mx-auto flex w-[calc(100%-2.5rem)] max-w-[30rem] items-center gap-1 rounded-full border border-white/10 bg-night/85 p-1.5 shadow-lg shadow-black/25 backdrop-blur-md lg:hidden"
    >
      {LINKS.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          aria-label={link.label}
          className={mobileLinkClass}
        >
          <NavIcon name={link.icon} className="h-6 w-6" />
        </NavLink>
      ))}
      <NavLink to="/daftar-saya" aria-label="My List" className={mobileLinkClass}>
        <NavIcon name="list" className="h-6 w-6" />
        {items.length > 0 && (
          <span
            className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-clix"
            aria-hidden="true"
          />
        )}
      </NavLink>
    </nav>
  </>
);
}

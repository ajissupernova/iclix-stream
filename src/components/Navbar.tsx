import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useLanguage } from "../context/Language";
import { readProfiles, type Profile } from "../utils/profiles";
import { SPRING_PILL } from "../utils/motion";
import { DesktopNavSearch, MobileNavSearch } from "./NavSearch";
import ProfileAvatar from "./ProfileAvatar";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `relative inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? "text-paper" : "text-mist hover:bg-white/10 hover:text-paper"
  }`;

const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
  `relative flex h-12 flex-1 items-center justify-center rounded-full transition-colors ${
    isActive ? "text-paper" : "text-mist active:bg-white/10"
  }`;

type IconName = "home" | "movies" | "series" | "search" | "profile" | "sports";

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
  profile: <><circle cx="12" cy="8" r="3.5" /><path d="M4.5 20c.4-4 3-6 7.5-6s7.1 2 7.5 6" /></>,
  sports: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-6.4 2.7 4.1 2.4v4.8l-4.1 2.4M18.4 5.7l-4.1 2.4v4.8l4.1 2.4M9.7 20.6l2.3-4 2.3 4M3.2 10h4.7m9.8 0h4.1" />,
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
  { to: "/catalog", label: "Movies", icon: "movies" },
  { to: "/series", label: "TV Series", icon: "series" },
];

export default function Navbar({ hideOnMobile = false }: { hideOnMobile?: boolean }) {
  const { copy } = useLanguage();
  const [scrolled, setScrolled] = useState(false);
  const [pastSpotlight, setPastSpotlight] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeProfile, setActiveProfile] = useState<Profile | null>(() => {
    const store = readProfiles();
    return store.profiles.find((profile) => profile.id === store.activeId) ?? null;
  });
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const isSportsRoute = location.pathname.startsWith("/sports");
  const isHome = location.pathname === "/";
  const isSpotlightPage = location.pathname === "/catalog" || location.pathname === "/series" || location.pathname === "/sports";
  const isCollectionPage = location.pathname.startsWith("/collection/");
  const hasSpotlightHero = isHome || isSpotlightPage || isCollectionPage;
  const isSearchOrListPage = location.pathname === "/search" || location.pathname === "/my-list" || location.pathname.startsWith("/profiles");
  const knownRoute =
    location.pathname === "/" ||
    location.pathname === "/catalog" ||
    location.pathname === "/series" ||
    location.pathname === "/search" ||
    location.pathname === "/my-list" ||
    location.pathname === "/profiles" ||
    location.pathname === "/profiles/manage" ||
    location.pathname === "/guide" ||
    location.pathname === "/privacy-policy" ||
    location.pathname === "/terms-of-use" ||
    location.pathname === "/sports" ||
    /^\/(movie|series|person)\/[^/]+\/?$/.test(location.pathname) ||
    /^\/sports\/watch\/[^/]+\/?$/.test(location.pathname) ||
    /^\/collection\/[^/]+\/?$/.test(location.pathname) ||
    /^\/guide\/[^/]+\/?$/.test(location.pathname);
  const isNotFoundPage = !knownRoute;
  const isMediaDetailPage = /^\/(movie|series)\/[^/]+\/?$/.test(location.pathname);
  const isPersonPage = /^\/person\/[^/]+\/?$/.test(location.pathname);
  const isGuidePage = location.pathname === "/guide" || /^\/guide\/[^/]+\/?$/.test(location.pathname);
  const isSpotlightCarouselPage = isHome || isSpotlightPage;
  const solidHeader = isSpotlightCarouselPage ? pastSpotlight : scrolled;
  const hideMobileHeader = isMediaDetailPage || isPersonPage || location.pathname === "/search" || isGuidePage || location.pathname.startsWith("/profiles");
  const hasOverlayHeader = hasSpotlightHero || isSearchOrListPage || isNotFoundPage;
  const transparentAtTop =
    hasOverlayHeader ||
    isMediaDetailPage ||
    isPersonPage ||
    isSearchOrListPage ||
    isNotFoundPage;

  const closeDesktopSearch = useCallback((restoreFocus = false) => {
    setSearchOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => searchButtonRef.current?.focus());
    }
  }, []);

  const handleSamePageClick = (to: string) => (event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const current = location.pathname.replace(/\/+$/, "") || "/";
    const target = to.replace(/\/+$/, "") || "/";
    if (current !== target) return;
    event.preventDefault();
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };

  useEffect(() => {
    setSearchOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const sync = () => {
      const store = readProfiles();
      setActiveProfile(store.profiles.find((profile) => profile.id === store.activeId) ?? null);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === "iclix:profiles:v1") sync();
    };
    sync();
    window.addEventListener("iclix:profiles", sync);
    window.addEventListener("iclix:profile-change", sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("iclix:profiles", sync);
      window.removeEventListener("iclix:profile-change", sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    let frame = 0;
    let observer: IntersectionObserver | null = null;
    let spotlight: HTMLElement | null = null;
    const attachSpotlight = () => {
      if (observer) return true;
      if (!spotlight || !spotlight.isConnected) {
        spotlight = document.querySelector<HTMLElement>(".spotlight-hero");
      }
      if (!spotlight) return false;
      if ("IntersectionObserver" in window) {
        observer = new IntersectionObserver((entries) => {
          const entry = entries[entries.length - 1];
          setPastSpotlight(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
        });
        observer.observe(spotlight);
        return true;
      }
      return false;
    };
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 8);
      if (!observer && !attachSpotlight() && spotlight) {
        setPastSpotlight(spotlight.getBoundingClientRect().bottom <= 0);
      }
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [location.pathname]);

  useEffect(() => {
    if (searchOpen) return;
    const onKey = (event: KeyboardEvent) => {
      const searchShortcut = event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey);
      if (!searchShortcut && (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey)) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      if (!window.matchMedia("(min-width: 1024px)").matches) return;
      event.preventDefault();
      setSearchOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen]);

  const profileLink = (
    <NavLink to="/profiles" onClick={handleSamePageClick("/profiles")} className={linkClass}>
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="desktop-nav-pill"
              className="absolute inset-0 rounded-full bg-white/10 ring-1 ring-white/15"
              transition={SPRING_PILL}
              aria-hidden="true"
            />
          )}
          <span className="relative z-10 inline-flex items-center gap-1.5">
            {activeProfile ? <ProfileAvatar profile={activeProfile} size="nav" /> : <NavIcon name="profile" />}
            <span className="max-w-28 truncate">{activeProfile?.name ?? "Profile"}</span>
          </span>
        </>
      )}
    </NavLink>
  );

  return (
    <>
    <header
      className={`${hideOnMobile ? "max-lg:hidden" : ""} ${
        hasOverlayHeader
          ? "fixed inset-x-0 top-0 z-50 pt-5 sm:pt-6"
          : isMediaDetailPage || isPersonPage || isGuidePage
            ? "relative z-30 sm:sticky sm:top-0 pt-5 sm:pt-6"
            : "sticky top-0 z-30 pt-5 sm:pt-6"
      } ${hideMobileHeader ? "max-sm:hidden" : ""} border-b transition-colors duration-200 ${
        solidHeader || !transparentAtTop
          ? "glass-strong border-x-0 border-t-0"
          : "border-transparent bg-transparent"
      }`}
    >
      <nav
        aria-label="Main navigation"
        className="page-container relative flex items-center justify-between gap-2 py-1.5 sm:gap-4 sm:py-2"
      >
        <Link to={isSportsRoute ? "/sports" : "/"} onClick={handleSamePageClick(isSportsRoute ? "/sports" : "/")} className="relative z-10 inline-flex min-h-11 shrink-0 items-center gap-2">
          {isSportsRoute ? (
            <img src="/brand/iClix_Sports_logo.png" alt="iClix Sports" width="1302" height="352" className="block h-8 w-auto max-w-[min(34vw,150px)] shrink-0 object-contain sm:h-9 lg:h-12 lg:max-w-[210px]" />
          ) : (
            <img src="/brand/logoiclix.webp" alt="iClix" className="block h-8 w-auto shrink-0 sm:h-9" />
          )}
        </Link>

        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 hidden -translate-y-1/2 justify-center lg:flex">
          <motion.div
            layout
            transition={{ layout: { type: "spring", bounce: 0.12, duration: 0.42 } }}
            className={`pointer-events-auto relative flex items-center gap-1 ${
              searchOpen ? "w-[34rem]" : ""
            } ${
              pastSpotlight && !searchOpen
                ? "rounded-none border border-transparent bg-transparent p-0 shadow-none backdrop-blur-none"
                : `glass-strong rounded-full p-1 ${
                    searchOpen ? "focus-within:border-mist/60 focus-within:ring-2 focus-within:ring-mist/20" : ""
                  }`
            }`}
          >
            {searchOpen ? (
              <motion.div
                key="search"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.16 }}
                className="w-full"
              >
                <DesktopNavSearch onClose={closeDesktopSearch} />
              </motion.div>
            ) : (
              <motion.div
                key="links"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.16 }}
                className="flex items-center gap-1"
              >
                {LINKS.map((link) => (
                  <NavLink key={link.to} to={link.to} end={link.end} onClick={handleSamePageClick(link.to)} className={linkClass}>
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="desktop-nav-pill"
                            className="absolute inset-0 rounded-full bg-white/10 ring-1 ring-white/15"
                            transition={SPRING_PILL}
                            aria-hidden="true"
                          />
                        )}
                        <span className="relative z-10 inline-flex items-center gap-1.5">
                          <NavIcon name={link.icon} />
                          {link.label}
                        </span>
                      </>
                    )}
                  </NavLink>
                ))}
                <NavLink to="/sports" onClick={handleSamePageClick("/sports")} className={linkClass}>
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId="desktop-nav-pill"
                          className="absolute inset-0 rounded-full bg-white/10 ring-1 ring-white/15"
                          transition={SPRING_PILL}
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1.5">
                        <NavIcon name="sports" />
                        Sports
                      </span>
                    </>
                  )}
                </NavLink>
                <button
                  ref={searchButtonRef}
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-mist transition-colors hover:bg-white/10 hover:text-paper active:bg-white/10 active:text-paper"
                >
                  <NavIcon name="search" />
                  {copy.search.label}
                </button>
                {profileLink}
              </motion.div>
            )}
          </motion.div>
        </div>

        <MobileNavSearch />

      </nav>
    </header>

    <nav
      aria-label="Mobile navigation"
      className={`glass-strong fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[60] mx-auto flex w-[calc(100%-2rem)] max-w-[30rem] items-center gap-1 rounded-full p-1.5 lg:hidden ${hideOnMobile ? "max-lg:hidden" : ""}`}
    >
      {LINKS.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          aria-label={link.label}
          onClick={handleSamePageClick(link.to)}
          className={mobileLinkClass}
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <motion.span
                  layoutId="mobile-nav-pill"
                  className="absolute inset-0 rounded-full bg-white/10 ring-1 ring-white/15"
                  transition={SPRING_PILL}
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 inline-flex">
                <NavIcon name={link.icon} className="h-6 w-6" />
              </span>
            </>
          )}
        </NavLink>
      ))}
      <NavLink to="/sports" aria-label="Sports" onClick={handleSamePageClick("/sports")} className={mobileLinkClass}>
        {({ isActive }) => (
          <>
            {isActive && <motion.span layoutId="mobile-nav-pill" className="absolute inset-0 rounded-full bg-white/10 ring-1 ring-white/15" transition={SPRING_PILL} aria-hidden="true" />}
            <span className="relative z-10 inline-flex"><NavIcon name="sports" className="h-6 w-6" /></span>
          </>
        )}
      </NavLink>
      <NavLink to="/profiles" aria-label="Profile" onClick={handleSamePageClick("/profiles")} className={mobileLinkClass}>
        {({ isActive }) => (
          <>
            {isActive && (
              <motion.span
                layoutId="mobile-nav-pill"
                className="absolute inset-0 rounded-full bg-white/10 ring-1 ring-white/15"
                transition={SPRING_PILL}
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 inline-flex">
              {activeProfile ? <ProfileAvatar profile={activeProfile} size="nav" /> : <NavIcon name="profile" className="h-6 w-6" />}
            </span>
          </>
        )}
      </NavLink>
    </nav>
  </>
);
}

import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { motion } from "motion/react";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { EASE_OUT } from "./utils/motion";
import { preloadConfiguration } from "./api/images";
import Footer from "./components/Footer";
import ImageProtection from "./components/ImageProtection";
import Navbar from "./components/Navbar";
import ScrollTopButton from "./components/ScrollTopButton";
import { DetailSkeleton } from "./components/Skeleton";
import { LanguageProvider, useLanguage } from "./context/Language";
import { ToastProvider } from "./context/Toast";
import { WatchlistProvider } from "./context/Watchlist";
import Catalog from "./pages/Catalog";
import Home from "./pages/Home";
import Search from "./pages/Search";
import TvCatalog from "./pages/TvCatalog";
import Admin from "./pages/Admin";
import CollectionPage from "./pages/Collection";
import Guide from "./pages/Guide";
import LegalPage from "./pages/Legal";
import { ensureDefaultProfile } from "./utils/profiles";

// Halaman detail dan halaman sekunder dimuat saat dibutuhkan agar bundel awal tetap ringan.
const MovieDetail = lazy(() => import("./pages/MovieDetail"));
const MyList = lazy(() => import("./pages/MyList"));
const PersonDetail = lazy(() => import("./pages/PersonDetail"));
const TvDetail = lazy(() => import("./pages/TvDetail"));
const Sports = lazy(() => import("./pages/Sports").then((module) => ({ default: module.SportsPage })));
const SportsLeague = lazy(() => import("./pages/Sports").then((module) => ({ default: module.SportsLeaguePage })));
const SportsWatch = lazy(() => import("./pages/Sports").then((module) => ({ default: module.SportsWatchPage })));
const Profiles = lazy(() => import("./pages/Profiles"));

preloadConfiguration();
if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";

const scrollPositions = new Map<string, number>();
const routeKey = (pathname: string) => pathname.replace(/\/+$/, "") || "/";

function ScrollMemory() {
  const { pathname } = useLocation();
  const key = routeKey(pathname);
  const activeKey = useRef(key);
  const pendingRestore = useRef<{ top: number } | null>(null);
  const cancelRestore = useRef<(() => void) | null>(null);

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (pendingRestore.current || frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (!pendingRestore.current) scrollPositions.set(activeKey.current, window.scrollY);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useLayoutEffect(() => {
    const previousKey = activeKey.current;
    if (previousKey !== key) {
      scrollPositions.set(previousKey, window.scrollY);
      activeKey.current = key;
      cancelRestore.current?.();
    }
    const target = scrollPositions.get(key) ?? 0;
    if (target <= 0) {
      pendingRestore.current = null;
      window.scrollTo(0, 0);
      return;
    }

    pendingRestore.current = { top: target };
    window.scrollTo(0, target);
    if (Math.abs(window.scrollY - target) <= 1) {
      pendingRestore.current = null;
      return;
    }

    let timeout = 0;
    let observer: ResizeObserver | null = null;
    const stop = () => {
      observer?.disconnect();
      observer = null;
      window.clearTimeout(timeout);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
      if (pendingRestore.current) {
        pendingRestore.current = null;
        scrollPositions.set(activeKey.current, window.scrollY);
      }
      cancelRestore.current = null;
    };
    const tryRestore = () => {
      window.scrollTo(0, target);
      if (Math.abs(window.scrollY - target) <= 1) stop();
    };
    cancelRestore.current = stop;
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("pointerdown", stop, { passive: true });
    window.addEventListener("keydown", stop);
    timeout = window.setTimeout(stop, 6000);
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(tryRestore);
      observer.observe(document.body);
    }
    const frame = window.requestAnimationFrame(tryRestore);
    return () => {
      window.cancelAnimationFrame(frame);
      stop();
    };
  }, [key]);

  return null;
}

function NotFound() {
  const { copy } = useLanguage();

  useLayoutEffect(() => {
    document.documentElement.classList.add("not-found-route");
    return () => document.documentElement.classList.remove("not-found-route");
  }, []);

  return (
    <section
      data-image-protected
      className="relative isolate flex min-h-[100svh] items-center justify-center overflow-hidden bg-night px-4 py-20 text-center sm:py-24"
      style={{
        backgroundImage: "url('/brand/pagenotfound.webp')",
        backgroundPosition: "center 42%",
        backgroundSize: "cover",
      }}
    >
      <div className="relative z-10 mx-auto max-w-3xl">
        <h1 className="text-balance font-display text-3xl font-extrabold leading-tight text-paper drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)] sm:text-5xl">
          {copy.notFound.title}
        </h1>
        <Link to="/" className="btn-primary mt-8">
          {copy.notFound.homeAction}
        </Link>
      </div>
    </section>
  );
}

function Shell() {
  const { copy } = useLanguage();
  const { pathname } = useLocation();
  const routePath = pathname.replace(/\/+$/, "") || "/";
  const pageKey = pathname.startsWith("/guide") ? "/guide" : pathname;
  const isSportsLeaguePage = /^\/sports\/league\/[^/]+$/.test(routePath);
  const isNotFoundPage =
    !["/", "/catalog", "/series", "/search", "/my-list", "/guide", "/privacy-policy", "/terms-of-use", "/sports", "/profiles", "/profiles/manage"].includes(routePath) &&
    !/^\/guide\/[^/]+$/.test(routePath) &&
    !/^\/(movie|series|person)\/[^/]+$/.test(routePath) &&
    !/^\/sports\/watch\/[^/]+$/.test(routePath) &&
    !/^\/sports\/league\/[^/]+$/.test(routePath) &&
    !/^\/collection\/[^/]+$/.test(routePath);

  useEffect(() => {
    const root = document.getElementById("root");
    const viewport = window.visualViewport;
    if (!root || !viewport) return;

    const isDetailPage = /^\/(movie|series)\/[^/]+\/?$/.test(pathname);
    const fitZoomedOutViewport = () => {
      if (isDetailPage && viewport.scale < 1) {
        root.style.setProperty("--visual-viewport-width", `${viewport.width}px`);
      } else {
        root.style.removeProperty("--visual-viewport-width");
      }
    };

    fitZoomedOutViewport();
    viewport.addEventListener("resize", fitZoomedOutViewport);
    return () => {
      viewport.removeEventListener("resize", fitZoomedOutViewport);
      root.style.removeProperty("--visual-viewport-width");
    };
  }, [pathname]);

  const profileStore = ensureDefaultProfile();
  if ((!profileStore.profiles.length || !profileStore.activeId) && !routePath.startsWith("/profiles")) {
    return <Navigate to="/profiles" replace state={{ from: `${pathname}${window.location.search}` }} />;
  }

  return (
    <WatchlistProvider>
      <ScrollMemory />
      <a
        href="#konten"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-clix focus:px-4 focus:py-2 focus:text-paper"
      >
        {copy.common.skipToContent}
      </a>
      <Navbar hideOnMobile={isSportsLeaguePage} />
      <main id="konten">
        <motion.div
          key={pageKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.22, ease: EASE_OUT }}
        >
          <Suspense fallback={<DetailSkeleton />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/catalog" element={<Catalog />} />
              <Route path="/movie/:id" element={<MovieDetail />} />
              <Route path="/series" element={<TvCatalog />} />
              <Route path="/series/:id" element={<TvDetail />} />
              <Route path="/search" element={<Search />} />
              <Route path="/person/:id" element={<PersonDetail />} />
              <Route path="/my-list" element={<MyList />} />
              <Route path="/profiles" element={<Profiles />} />
              <Route path="/profiles/manage" element={<Profiles />} />
              <Route path="/collection/:slug" element={<CollectionPage />} />
              <Route path="/guide" element={<Guide />} />
              <Route path="/guide/:section" element={<Guide />} />
              <Route path="/privacy-policy" element={<LegalPage kind="privacy" />} />
              <Route path="/terms-of-use" element={<LegalPage kind="terms" />} />
              <Route path="/sports" element={<Sports />} />
              <Route path="/sports/league/:slug" element={<SportsLeague />} />
              <Route path="/sports/watch/:eventId" element={<SportsWatch />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </motion.div>
      </main>
      {!isNotFoundPage && <Footer />}
      {!isNotFoundPage && <ScrollTopButton />}
    </WatchlistProvider>
  );
}

function AppRoute() {
  const { pathname } = useLocation();
  const routePath = pathname.replace(/\/+$/, "") || "/";
  return (
    <>
      {routePath === "/kelola" ? <Admin /> : <Shell />}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <ToastProvider>
          <ImageProtection />
          <AppRoute />
        </ToastProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}

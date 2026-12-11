import { lazy, Suspense, useEffect, useLayoutEffect } from "react";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router-dom";
import { preloadConfiguration } from "./api/images";
import Footer from "./components/Footer";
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

// Halaman detail dan halaman sekunder dimuat saat dibutuhkan agar bundel awal tetap ringan.
const MovieDetail = lazy(() => import("./pages/MovieDetail"));
const MyList = lazy(() => import("./pages/MyList"));
const PersonDetail = lazy(() => import("./pages/PersonDetail"));
const TvDetail = lazy(() => import("./pages/TvDetail"));

preloadConfiguration();

function ScrollToTop() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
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
  const isNotFoundPage =
    !["/", "/katalog", "/serial", "/cari", "/daftar-saya", "/panduan", "/privacy-policy", "/terms-of-use"].includes(routePath) &&
    !/^\/panduan\/[^/]+$/.test(routePath) &&
    !/^\/(film|serial|orang)\/[^/]+$/.test(routePath) &&
    !/^\/koleksi\/[^/]+$/.test(routePath);

  useEffect(() => {
    const root = document.getElementById("root");
    const viewport = window.visualViewport;
    if (!root || !viewport) return;

    const isDetailPage = /^\/(film|serial)\/[^/]+\/?$/.test(pathname);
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

  return (
    <WatchlistProvider>
      <ScrollToTop />
      <a
        href="#konten"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-clix focus:px-4 focus:py-2 focus:text-paper"
      >
        {copy.common.skipToContent}
      </a>
      <Navbar />
      <main id="konten">
        <Suspense fallback={<DetailSkeleton />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/katalog" element={<Catalog />} />
            <Route path="/film/:id" element={<MovieDetail />} />
            <Route path="/serial" element={<TvCatalog />} />
            <Route path="/serial/:id" element={<TvDetail />} />
            <Route path="/cari" element={<Search />} />
            <Route path="/orang/:id" element={<PersonDetail />} />
            <Route path="/daftar-saya" element={<MyList />} />
            <Route path="/koleksi/:slug" element={<CollectionPage />} />
            <Route path="/panduan" element={<Guide />} />
            <Route path="/panduan/:section" element={<Guide />} />
            <Route path="/privacy-policy" element={<LegalPage kind="privacy" />} />
            <Route path="/terms-of-use" element={<LegalPage kind="terms" />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!isNotFoundPage && <Footer />}
      <ScrollTopButton />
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
          <AppRoute />
        </ToastProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}

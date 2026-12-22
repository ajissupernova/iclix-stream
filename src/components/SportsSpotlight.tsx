import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import type { SportsSpotlightConfig } from "../api/siteConfig";
import type { SportsLeagueSection } from "../api/siteConfig";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import type { SportsEvent } from "../services/sports/sportsTypes";

type RenderedSlide = { item: SportsSpotlightConfig; league?: SportsLeagueSection["leagues"][number]; event?: SportsEvent };
type YouTubePlayer = { mute: () => void; unMute: () => void; destroy: () => void };
type YouTubeApi = { Player: new (element: HTMLElement, options: { events: { onReady: (event: { target: YouTubePlayer }) => void; onStateChange: (event: { data: number }) => void } }) => YouTubePlayer };

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let youtubeApi: Promise<YouTubeApi> | undefined;

function loadYouTubeApi() {
  if (window.YT) return Promise.resolve(window.YT);
  if (!youtubeApi) {
    youtubeApi = new Promise((resolve) => {
      window.onYouTubeIframeAPIReady = () => window.YT && resolve(window.YT);
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        document.head.append(script);
      }
    });
  }
  return youtubeApi;
}

function youtubeEmbedUrl(value: string) {
  try {
    const url = new URL(value);
    const id = url.hostname === "youtu.be"
      ? url.pathname.slice(1)
      : url.searchParams.get("v") ?? url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})$/)?.[1];
    return id && /^[\w-]{11}$/.test(id) && ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com", "www.youtube-nocookie.com"].includes(url.hostname)
      ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&enablejsapi=1`
      : "";
  } catch {
    return "";
  }
}

export default function SportsSpotlight({ events, config, leagueSections }: { events: SportsEvent[]; config: SportsSpotlightConfig[]; leagueSections: SportsLeagueSection[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [trailerPlaying, setTrailerPlaying] = useState(false);
  const [trailerMuted, setTrailerMuted] = useState(true);
  const trailerMutedRef = useRef(true);
  const spotlightRef = useRef<HTMLElement>(null);
  const youtubeHost = useRef<HTMLDivElement>(null);
  const youtubePlayer = useRef<YouTubePlayer | null>(null);
  const touchStartX = useRef<number | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const leagues = leagueSections.flatMap((section) => section.leagues);
  const slides = config.flatMap<RenderedSlide>((item) => {
    if (item.type === "league") {
      const league = leagues.find((entry) => entry.id === item.leagueId);
      return league ? [{ item, league, event: undefined }] : [];
    }
    const event = events.find((entry) => entry.id === item.eventId);
    return event ? [{ item, event, league: undefined }] : [];
  });
  const active = slides[index];

  useEffect(() => setIndex(0), [config, events, leagueSections]);
  useEffect(() => {
    if (paused || trailerPlaying || reducedMotion || slides.length < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % slides.length), 7000);
    return () => window.clearInterval(timer);
  }, [paused, trailerPlaying, reducedMotion, slides.length]);
  useEffect(() => {
    setTrailerPlaying(false);
    setTrailerMuted(true);
    trailerMutedRef.current = true;
  }, [index, config, events, leagueSections]);
  useEffect(() => {
    if (!trailerPlaying || !active?.item.trailerUrl || !youtubeHost.current) return;
    const youtubeUrl = youtubeEmbedUrl(active.item.trailerUrl);
    if (!youtubeUrl) return;
    const trailerTitle = active.league?.title || active.item.title || active.event?.title || "Spotlight";
    let cancelled = false;
    void loadYouTubeApi().then((YT) => {
      if (cancelled || !youtubeHost.current) return;
      const iframe = document.createElement("iframe");
      iframe.src = youtubeUrl;
      iframe.title = `${trailerTitle} trailer`;
      iframe.allow = "autoplay; encrypted-media; picture-in-picture";
      iframe.allowFullscreen = true;
      iframe.width = "1920";
      iframe.height = "1080";
      iframe.className = "h-full w-full border-0";
      youtubeHost.current.replaceChildren(iframe);
      youtubePlayer.current = new YT.Player(iframe, {
        events: {
          onReady: ({ target }) => trailerMutedRef.current ? target.mute() : target.unMute(),
          onStateChange: ({ data }) => {
            if (data === 0) setTrailerPlaying(false);
          },
        },
      });
    });
    return () => {
      cancelled = true;
      youtubePlayer.current?.destroy();
      youtubePlayer.current = null;
    };
  }, [trailerPlaying, index, active?.item.id, active?.item.trailerUrl]);

  if (!active) return null;
  const { item, event, league: leagueCard } = active;
  const isLeague = Boolean(leagueCard);
  const title = leagueCard?.title || item.title.trim() || event?.title || "";
  const logo = leagueCard?.logoUrl;
  const destination = leagueCard ? item.leagueUrl : `/sports/watch/${encodeURIComponent(event!.id)}`;
  const logoImage = <img src={logo} alt="" width="500" height="200" className="h-auto max-h-[6rem] w-auto max-w-[min(88vw,38rem)] object-contain object-left drop-shadow-[0_2px_14px_rgba(9,8,26,0.9)] sm:max-h-28 lg:max-h-32" />;
  const moveSlide = (direction: -1 | 1) => setIndex((current) => (current + direction + slides.length) % slides.length);
  return (
    <section
      ref={spotlightRef}
      aria-label={`Sports spotlight: ${isLeague ? "League" : "Live Events"}`}
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null;
        setPaused(true);
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current;
        const endX = event.changedTouches[0]?.clientX;
        touchStartX.current = null;
        if (startX !== null && endX !== undefined) {
          const distance = endX - startX;
          if (Math.abs(distance) > 48) moveSlide(distance < 0 ? 1 : -1);
        }
        setPaused(false);
      }}
      onTouchCancel={() => {
        touchStartX.current = null;
        setPaused(false);
      }}
      style={{ touchAction: "pan-y" }}
      className="spotlight-hero relative isolate flex items-end overflow-hidden"
    >
      {slides.map(({ item: slide, league, event: slideEvent }, i) => {
        const fallback = league?.backdropUrl || slideEvent?.backdrop || slideEvent?.thumbnail;
        const desktopBackdrop = slide.desktopBackdropUrl || fallback || slide.mobileBackdropUrl;
        const mobileBackdrop = slide.mobileBackdropUrl || desktopBackdrop;
        const youtubeUrl = slide.trailerUrl ? youtubeEmbedUrl(slide.trailerUrl) : "";
        return <motion.div key={slide.id} aria-hidden={i !== index} initial={false} animate={{ opacity: i === index ? 1 : 0 }} transition={{ duration: reducedMotion ? 0 : 0.7 }} className="absolute inset-0 -z-10">
          {i === index && trailerPlaying && youtubeUrl
            ? <div ref={youtubeHost} className="hidden h-full w-full sm:block" />
            : i === index && trailerPlaying && slide.trailerUrl
              ? <video key={slide.trailerUrl} autoPlay muted={trailerMuted} playsInline controls preload="metadata" width="1920" height="1080" aria-label={`${league?.title || slide.title || slideEvent?.title || "Spotlight"} trailer`} onEnded={() => setTrailerPlaying(false)} className="hidden h-full w-full bg-night object-contain sm:block"><source src={slide.trailerUrl} type="video/mp4" /></video>
            : desktopBackdrop && <picture className="block h-full w-full">
            <source media="(max-width: 639px)" srcSet={mobileBackdrop} />
            <img src={desktopBackdrop} alt="" width="1920" height="1080" fetchPriority={i === 0 ? "high" : undefined} loading={i === 0 ? "eager" : "lazy"} className="h-full w-full object-cover" />
          </picture>}
        </motion.div>;
      })}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-[1] bg-gradient-to-t from-night/45 via-night/10 to-transparent" />
      <div className="hero-copy relative z-10 mx-auto w-full max-w-7xl px-[18px] pb-5 pt-28 text-center sm:px-6 sm:pb-16 sm:pt-20 sm:text-left">
        <motion.div key={item.id} initial={{ opacity: 0, y: reducedMotion ? 0 : 8 }} animate={{ opacity: trailerPlaying ? 0.38 : 1, scale: trailerPlaying ? 0.86 : 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : 0.25 }} className="origin-bottom-left">
          {item.eyebrow && <p className="hidden max-w-xl text-sm italic text-paper/90 sm:block sm:text-base">{item.eyebrow}</p>}
          <h1 className="mt-1 flex min-h-[6rem] items-center justify-center sm:mt-4 sm:h-28 sm:min-h-0 sm:justify-start lg:h-32">
            {logo
              ? destination.startsWith("/")
                ? <Link to={destination} aria-label={`View ${title}`} className="inline-flex min-h-11 items-center">{logoImage}</Link>
                : <a href={destination} aria-label={`View ${title}`} className="inline-flex min-h-11 items-center">{logoImage}</a>
              : <span className="line-clamp-2 block max-w-3xl break-words font-display text-[clamp(2rem,9vw,2.5rem)] font-extrabold leading-[0.95] tracking-tight sm:line-clamp-none sm:text-6xl lg:text-7xl">{title}</span>}
          </h1>
          <div className="mt-1 flex min-w-0 items-center justify-center gap-x-2 text-xs sm:mt-4 sm:justify-start sm:flex-wrap sm:gap-x-4 sm:gap-y-1.5 sm:text-sm">
            {item.subtitle && <p className="text-paper/90">{item.subtitle}</p>}
          </div>
          {isLeague && item.description && <p className="hidden max-w-xl text-sm leading-relaxed text-paper sm:mt-4 sm:block sm:text-base">{item.description}</p>}
          <div className="mt-4 flex flex-wrap justify-center gap-2 sm:mt-7 sm:justify-start">
            {destination && (destination.startsWith("/") ? <Link to={destination} className="btn-primary min-h-11 min-w-40 justify-center px-6">{isLeague ? "View competition" : "Watch event"}</Link> : <a href={destination} className="btn-primary min-h-11 min-w-40 justify-center px-6">{isLeague ? "View competition" : "Watch event"}</a>)}
            {item.trailerUrl && <button type="button" onClick={() => { setTrailerMuted(true); trailerMutedRef.current = true; setTrailerPlaying((playing) => !playing); }} className="btn-secondary hidden min-h-11 min-w-40 justify-center px-6 sm:inline-flex">{trailerPlaying ? "Back to spotlight" : "Play trailer"}</button>}
          </div>
        </motion.div>
        {slides.length > 1 && <div className="relative mt-3 flex items-center justify-center gap-2 sm:mt-8 sm:justify-start sm:gap-4">
          <ul className="hidden items-center gap-2 sm:flex">
            {slides.map((slide, i) => <li key={slide.item.id}><motion.button type="button" whileTap={{ scale: 0.94 }} transition={{ duration: 0.12 }} onClick={() => setIndex(i)} aria-label={`Show ${slide.league?.title || slide.item.title || slide.event?.title || "spotlight"}`} aria-current={i === index} className="flex h-11 w-11 items-center justify-center"><span className={`h-2.5 rounded-full transition-[width,background-color] duration-200 ${i === index ? "w-7 bg-clix" : "w-2.5 bg-mist/60 hover:bg-mist"}`} /></motion.button></li>)}
          </ul>
          <ul className="flex items-center justify-center gap-0.5 sm:hidden">
            {slides.map((slide, i) => <li key={slide.item.id}><motion.button type="button" whileTap={{ scale: 0.94 }} transition={{ duration: 0.12 }} onClick={() => setIndex(i)} aria-label={`Show ${slide.league?.title || slide.item.title || slide.event?.title || "spotlight"}`} aria-current={i === index} className="flex h-11 w-6 items-center justify-center"><span className={`h-2 rounded-full transition-[width,background-color] duration-200 ${i === index ? "w-4 bg-clix" : "w-2 bg-paper/60"}`} /></motion.button></li>)}
          </ul>
          <button type="button" className="icon-btn hidden h-11 w-11 sm:flex" aria-label={paused ? "Play spotlight" : "Pause spotlight"} aria-pressed={paused} onClick={() => setPaused((value) => !value)}>{paused ? "▶" : "Ⅱ"}</button>
        </div>}
      </div>
      {trailerPlaying && <button type="button" onClick={() => {
        const muted = !trailerMuted;
        setTrailerMuted(muted);
        trailerMutedRef.current = muted;
        if (muted) youtubePlayer.current?.mute();
        else youtubePlayer.current?.unMute();
        const video = spotlightRef.current?.querySelector<HTMLVideoElement>("video");
        if (video) video.muted = muted;
      }} aria-label={trailerMuted ? "Unmute trailer" : "Mute trailer"} aria-pressed={!trailerMuted} className="icon-btn absolute bottom-5 right-5 z-20 hidden min-h-11 min-w-11 items-center justify-center sm:inline-flex">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 5 6 9H3v6h3l5 4V5Z" />
          {trailerMuted ? <path d="m16 9 5 6m0-6-5 6" /> : <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></>}
        </svg>
      </button>}
    </section>
  );
}

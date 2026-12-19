import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { useLanguage } from "../context/Language";
import TmdbImage from "./TmdbImage";
import { saveWatchProgress } from "../utils/watchProgress";
import { EASE_OUT } from "../utils/motion";

interface Props {
  title: string;
  src?: string | null;
  subtitleSrc?: string | null;
  subtitleLabel?: string;
  backdropSrc?: string | null;
  embedUrl?: string | null;
  progress?: {
    contentId: number;
    title: string;
    posterPath: string | null;
    backdropPath?: string | null;
    titleLogoPath?: string | null;
    titleLogoWidth?: number;
    titleLogoHeight?: number;
    artworkResolved?: boolean;
    type: "movie" | "series";
    episodeId?: number;
    seasonNumber?: number;
    episodeNumber?: number;
  };
  resumeTime?: number;
  autoplayOnResume?: boolean;
}

export default function MoviePlayer({
  title,
  src,
  subtitleSrc,
  subtitleLabel,
  backdropSrc,
  embedUrl,
  progress,
  resumeTime = 0,
  autoplayOnResume = false,
}: Props) {
  const { copy } = useLanguage();
  const iframe = useRef<HTMLIFrameElement>(null);
  const pendingSeek = useRef(resumeTime);
  const lastSaved = useRef(0);
  const duration = useRef(0);
  const currentTime = useRef(0);
  const metadataReady = useRef(false);
  const autoplaySent = useRef(false);
  const seekSent = useRef(false);
  const iframeUrl = embedUrl
    ? new URL(embedUrl)
    : null;

  if (iframeUrl) {
    iframeUrl.searchParams.set("skin", "onyx");
    iframeUrl.searchParams.set("welcome_page", "off");
    iframeUrl.searchParams.set("autoplay", "off");
    if (subtitleSrc) {
      iframeUrl.searchParams.append("sub_url[]", subtitleSrc);
      iframeUrl.searchParams.append("sub_label[]", subtitleLabel || copy.movie.indonesianSubtitles);
    }
  }

  useEffect(() => {
    pendingSeek.current = resumeTime;
    lastSaved.current = 0;
    duration.current = 0;
    currentTime.current = 0;
    metadataReady.current = false;
    autoplaySent.current = false;
    seekSent.current = false;
  }, [embedUrl]);

  useEffect(() => {
    pendingSeek.current = resumeTime;
    if (metadataReady.current && resumeTime > 0 && !seekSent.current) {
      iframe.current?.contentWindow?.postMessage({
        source: "embedmaster_player_command",
        command: "seek",
        value: resumeTime,
      }, "https://embedmaster.link");
      seekSent.current = true;
    }
  }, [resumeTime]);

  useEffect(() => {
    if (!embedUrl) return;
    const startPlayback = () => {
      if (!autoplayOnResume || autoplaySent.current) return;
      iframe.current?.contentWindow?.postMessage({
        source: "embedmaster_player_command",
        command: "play",
      }, "https://embedmaster.link");
      autoplaySent.current = true;
    };
    const seekPending = () => {
      if (pendingSeek.current <= 0 || seekSent.current) return;
      iframe.current?.contentWindow?.postMessage({
        source: "embedmaster_player_command",
        command: "seek",
        value: pendingSeek.current,
      }, "https://embedmaster.link");
      seekSent.current = true;
    };
    if (metadataReady.current) {
      seekPending();
      if (pendingSeek.current <= 0) startPlayback();
    }
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.source !== "embedmaster_player") return;
      const info = data.info ?? data.value;
      const value = typeof info === "number"
        ? info
        : typeof info === "string"
          ? Number(info)
          : info && typeof info === "object"
            ? Number(info.time ?? info.currentTime ?? info.duration)
            : NaN;
      if (data.event === "metadata" || data.event === "duration") {
        if (Number.isFinite(value) && value > 0) duration.current = value;
        metadataReady.current = true;
        seekPending();
        if (pendingSeek.current <= 0) startPlayback();
      }
      if (data.event === "time" && Number.isFinite(value) && value >= 0) {
        currentTime.current = value;
        if (seekSent.current && value >= pendingSeek.current - 2) {
          pendingSeek.current = 0;
          startPlayback();
        }
        if (!progress || Date.now() - lastSaved.current < 10000 || duration.current <= 0) return;
        lastSaved.current = Date.now();
        saveWatchProgress({ ...progress, currentTime: value, duration: duration.current, updatedAt: Date.now() });
      }
      if (data.event === "end" && progress?.type === "movie") {
        saveWatchProgress({ ...progress, currentTime: duration.current, duration: duration.current, updatedAt: Date.now() });
      }
    };
    const flush = () => {
      if (progress && currentTime.current > 0 && duration.current > 0) {
        saveWatchProgress({
          ...progress,
          currentTime: currentTime.current,
          duration: duration.current,
          updatedAt: Date.now(),
        });
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      flush();
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [autoplayOnResume, embedUrl, progress]);

  return (
    <section
      id="movie-player"
      aria-label={copy.movie.playerHeading}
      className="relative isolate max-sm:sticky max-sm:top-0 max-sm:z-20 max-sm:bg-night"
    >
      {backdropSrc && (
        <div className="absolute inset-0 -z-10">
          <TmdbImage kind="backdrop" fill eager src={backdropSrc} alt="" />
          <div className="absolute inset-0 bg-gradient-to-b from-night/75 via-night/80 to-night" />
        </div>
      )}
      <div className="flex justify-center sm:px-6">
        <motion.div
          key={iframeUrl?.toString() ?? src ?? "empty"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.28, ease: EASE_OUT }}
          className="aspect-video w-full max-w-[calc((100svh_-_7rem)*16/9)] overflow-hidden bg-black sm:rounded-panel sm:border sm:border-line"
        >
          {embedUrl ? (
            <iframe
              ref={iframe}
              key={iframeUrl?.toString()}
              src={iframeUrl?.toString()}
              title={copy.movie.playerFor(title)}
              width="100%"
              height="100%"
              allow="autoplay *; fullscreen *; picture-in-picture *; encrypted-media *"
              allowFullScreen
              referrerPolicy="origin"
              className="h-full w-full border-0"
            />
          ) : src ? (
            <video
              key={src}
              controls
              playsInline
              preload="metadata"
              width={1280}
              height={720}
              aria-label={copy.movie.playerFor(title)}
              className="h-full w-full"
            >
              <source src={src} />
              {subtitleSrc && (
                <track
                  kind="subtitles"
                  src={subtitleSrc}
                  srcLang="id"
                  label={copy.movie.indonesianSubtitles}
                  default
                />
              )}
            </video>
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-5 text-center">
              <p className="font-semibold text-paper">{copy.movie.playerUnavailable}</p>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-mist">
                {copy.movie.playerSourceNote}
              </p>
            </div>
          )}
        </motion.div>
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { api } from "../api/endpoints";
import type { MediaItem } from "../api/transform";
import type { ImageAsset } from "../api/tmdbTypes";
import { pickTitleLogo } from "../utils/artwork";

const logoCache = new Map<string, ImageAsset | null>();
const logoRequests = new Map<string, Promise<ImageAsset | null>>();

function rememberLogo(key: string, logo: ImageAsset | null) {
  logoCache.set(key, logo);
  if (logoCache.size > 300) {
    const oldest = logoCache.keys().next().value;
    if (oldest) logoCache.delete(oldest);
  }
}

function fetchTitleLogo(mediaType: MediaItem["mediaType"], id: number): Promise<ImageAsset | null> {
  const key = `${mediaType}:${id}`;
  if (logoCache.has(key)) return Promise.resolve(logoCache.get(key) ?? null);

  const existing = logoRequests.get(key);
  if (existing) return existing;

  const request = (mediaType === "movie" ? api.movieImages(id) : api.tvImages(id))
    .then((result) => {
      if (!result.ok) return null;
      const logo = pickTitleLogo(result.data.logos);
      rememberLogo(key, logo);
      return logo;
    })
    .finally(() => logoRequests.delete(key));
  logoRequests.set(key, request);
  return request;
}

export function useMediaArtwork(item: MediaItem, enabled: boolean) {
  const mediaType = item.mediaType;
  const id = item.id;
  const suppliedLogo = item.titleLogo;
  const titleLogoResolved = item.titleLogoResolved;
  const key = `${mediaType}:${id}`;
  const targetRef = useRef<HTMLElement | null>(null);
  const [logo, setLogo] = useState<ImageAsset | null>(
    () => item.titleLogo ?? logoCache.get(key) ?? null,
  );

  useEffect(() => {
    setLogo(suppliedLogo ?? logoCache.get(key) ?? null);
    if (suppliedLogo) {
      rememberLogo(key, suppliedLogo);
      return;
    }
    if (titleLogoResolved || !enabled) return;

    const target = targetRef.current;
    if (!target) return;

    let active = true;
    let observer: IntersectionObserver | null = null;
    const desktop = window.matchMedia("(min-width: 640px)");
    const loadWhenVisible = () => {
      observer?.disconnect();
      observer = null;
      if (!desktop.matches) return;

      if ("IntersectionObserver" in window) {
        observer = new IntersectionObserver((entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer?.disconnect();
          observer = null;
          void fetchTitleLogo(mediaType, id).then((result) => {
            if (active) setLogo(result);
          });
        }, { rootMargin: "320px" });
        observer.observe(target);
      } else {
        void fetchTitleLogo(mediaType, id).then((result) => {
          if (active) setLogo(result);
        });
      }
    };

    desktop.addEventListener("change", loadWhenVisible);
    loadWhenVisible();
    return () => {
      active = false;
      observer?.disconnect();
      desktop.removeEventListener("change", loadWhenVisible);
    };
  }, [enabled, id, key, mediaType, suppliedLogo?.file_path, titleLogoResolved]);

  return { targetRef, logo };
}

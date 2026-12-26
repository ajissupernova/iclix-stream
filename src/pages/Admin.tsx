import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import "./Admin.css";
import { api } from "../api/endpoints";
import { backdropUrl, logoUrl, posterUrl } from "../api/images";
import type { ImageAsset, MultiSearchItem } from "../api/tmdbTypes";
import { GridSkeleton, SkeletonBox } from "../components/Skeleton";
import { useViewportSize } from "../hooks/useViewportSize";
import { pickBackdropPath } from "../utils/artwork";
import {
  clampCrop,
  collectionBannerAspect,
  collectionPageAspect,
  cropAfterDrag,
  formatAspectRatio,
  spotlightDesktopAspect,
  spotlightMobileAspect,
  type CropPosition,
} from "../utils/cropGeometry";
import {
  DEFAULT_SITE_CONTENT,
  curatedCollectionTitles,
  type CollectionGroup,
  type CollectionSectionKind,
  type CuratedCollection,
  type CuratedTitle,
  type HomeSectionKey,
  type SiteContent,
  type SiteContentEnvelope,
  type SportsLeagueSection,
  type SpotlightMode,
} from "../api/siteConfig";
const ProfileAvatars = lazy(() => import("./admin/ProfileAvatars"));

type AdminTab = "overview" | "home" | "spotlight-home" | "spotlight-movies" | "spotlight-series" | "spotlight-sports" | "sports-leagues" | "collections" | "profile-avatars" | "announcement" | "history";

const CATALOG_SECTIONS: Array<{ key: HomeSectionKey; title: string }> = [
  { key: "trending", title: "Trending" },
  { key: "popular-movies", title: "Popular movies" },
  { key: "top-rated", title: "Top rated" },
  { key: "now-playing", title: "Now playing" },
  { key: "upcoming", title: "Coming soon" },
  { key: "popular-tv", title: "Popular TV series" },
  { key: "trending-tv", title: "Trending TV series" },
  { key: "top-rated-tv", title: "Top rated TV series" },
];

const NAV_ITEMS: Array<{ id: AdminTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "home", label: "Home" },
  { id: "spotlight-home", label: "Home spotlight" },
  { id: "spotlight-movies", label: "Movie spotlight" },
  { id: "spotlight-series", label: "TV spotlight" },
  { id: "spotlight-sports", label: "Sports spotlight" },
  { id: "sports-leagues", label: "Sports leagues" },
  { id: "collections", label: "Collections" },
  { id: "profile-avatars", label: "Profile Avatars" },
  { id: "announcement", label: "Announcement" },
  { id: "history", label: "History" },
];

async function adminRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...init?.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed.");
  return body as T;
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

  /** Older servers may omit collectionGroups, so fill defaults before rendering. */
function withCollectionGroups(content: SiteContent): SiteContent {
  return {
    ...content,
    collectionGroups: content.collectionGroups ?? [],
    catalogSpotlight: content.catalogSpotlight ?? [],
    seriesSpotlight: content.seriesSpotlight ?? [],
    sportsSpotlight: Array.isArray(content.sportsSpotlight) ? content.sportsSpotlight : [],
    sportsLeagueSections: content.sportsLeagueSections ?? [],
  };
}

function titleOf(item: MultiSearchItem) {
  return item.title || item.name || item.original_title || item.original_name || "Untitled";
}

const SECTION_PRESETS: Array<{ kind: CollectionSectionKind; label: string; hint: string }> = [
  { kind: "watch-order", label: "Watch order", hint: "Numbered titles with order notes for a watch guide." },
  { kind: "titles", label: "Title picks", hint: "A poster grid for recommendations." },
  { kind: "text", label: "Editorial note", hint: "A descriptive paragraph without a title list." },
];

const posterCache = new Map<string, string | null>();
const posterRequests = new Map<string, Promise<string | null>>();

/** Fetch a legacy curated poster once when its row is first displayed. */
function useCuratedPoster(title: CuratedTitle): string | null {
  const key = `${title.type}-${title.id}`;
  const [path, setPath] = useState<string | null>(() => title.posterPath ?? posterCache.get(key) ?? null);

  useEffect(() => {
    if (title.posterPath) {
      posterCache.set(key, title.posterPath);
      setPath(title.posterPath);
      return;
    }
    if (posterCache.has(key)) {
      setPath(posterCache.get(key) ?? null);
      return;
    }
    let active = true;
    let request = posterRequests.get(key);
    if (!request) {
      const pending = title.type === "movie" ? api.movieDetail(title.id) : api.tvDetail(title.id);
      request = pending
        .then((result) => (result.ok ? result.data.poster_path ?? null : null))
        .catch(() => null);
      posterRequests.set(key, request);
    }
    void request.then((value) => {
      posterCache.set(key, value);
      posterRequests.delete(key);
      if (active) setPath(value);
    });
    return () => { active = false; };
  }, [key, title.id, title.type, title.posterPath]);

  return posterUrl(path);
}

function CuratedTitlePoster({ title }: { title: CuratedTitle }) {
  const src = useCuratedPoster(title);
  return (
    <span className="relative block h-20 w-14 shrink-0 overflow-hidden rounded-md border border-line bg-dusk">
      {src
        ? <img src={src} alt="" width="342" height="513" loading="lazy" className="h-full w-full object-cover" />
        : <span aria-hidden="true" className="grid h-full w-full place-items-center px-1 text-center text-[10px] font-semibold leading-tight text-mist">{title.type === "movie" ? "Movie" : "TV series"}</span>}
    </span>
  );
}

function CuratedTitleList({
  items,
  onChange,
  showWatchOrder = true,
  emptyLabel = "No titles yet. Search below to add some.",
}: {
  items: CuratedTitle[];
  onChange: (items: CuratedTitle[]) => void;
  showWatchOrder?: boolean;
  emptyLabel?: string;
}) {
  const reorder = (index: number, direction: -1 | 1) => {
    const next = [...items];
    const destination = index + direction;
    if (destination < 0 || destination >= next.length) return;
    [next[index], next[destination]] = [next[destination], next[index]];
    onChange(next);
  };

  if (items.length === 0) return <p className="text-sm text-mist">{emptyLabel}</p>;

  return (
    <ol className="space-y-2">
      {items.map((title, index) => {
        const name = title.label || (title.type === "movie" ? "Movie" : "TV series");
        return (
          <li key={`${title.type}-${title.id}`} className="grid gap-3 rounded-lg border border-line bg-night p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
            <CuratedTitlePoster title={title} />
            <div className="min-w-0">
              <p className="font-medium break-words">{index + 1}. {name} <span className="text-xs text-mist">· TMDb {title.id}</span></p>
              {showWatchOrder && (
                <label className="mt-2 block text-xs text-mist">Order note
                  <input value={title.watchOrder || ""} onChange={(event) => onChange(items.map((item, i) => i === index ? { ...item, watchOrder: event.target.value } : item))} placeholder="Example: After the second movie" className="mt-1 w-full rounded border border-lineStrong bg-dusk px-2 py-2 text-sm text-paper" />
                </label>
              )}
            </div>
            <span className="flex gap-1">
              <button type="button" aria-label={`Move ${name} up`} onClick={() => reorder(index, -1)} disabled={index === 0} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">↑</button>
              <button type="button" aria-label={`Move ${name} down`} onClick={() => reorder(index, 1)} disabled={index === items.length - 1} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">↓</button>
              <button type="button" onClick={() => onChange(items.filter((_, i) => i !== index))} className="btn-quiet text-red-200">Remove</button>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function SpotlightTitleList({
  items,
  onChange,
}: {
  items: CuratedTitle[];
  onChange: (items: CuratedTitle[]) => void;
}) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
  };

  return (
    <ol className="space-y-2">
      {items.map((item, index) => {
        const name = item.label || (item.type === "movie" ? "Movie" : "TV series");
        return (
          <li
            key={item.id}
            draggable
            onDragStart={(event) => {
              setDraggedIndex(index);
              event.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (draggedIndex !== null) move(draggedIndex, index);
              setDraggedIndex(null);
            }}
            onDragEnd={() => setDraggedIndex(null)}
            className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-line bg-night p-3 ${draggedIndex === index ? "opacity-50" : ""}`}
          >
            <CuratedTitlePoster title={item} />
            <span className="min-w-0 flex-1">
              <span className="block font-medium break-words">{index + 1}. {name}</span>
              <span className="text-xs text-mist">{item.type === "movie" ? "Movie" : "TV series"}</span>
            </span>
            <span className="flex shrink-0 gap-1">
              <button type="button" aria-label={`Move ${name} up`} onClick={() => move(index, index - 1)} disabled={index === 0} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">↑</button>
              <button type="button" aria-label={`Move ${name} down`} onClick={() => move(index, index + 1)} disabled={index === items.length - 1} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">↓</button>
              <button type="button" onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))} className="btn-quiet text-red-200">Remove</button>
            </span>
            <SpotlightBackdropPicker
              title={item}
              onChange={(patch) => onChange(items.map((entry, itemIndex) => itemIndex === index ? { ...entry, ...patch } : entry))}
            />
          </li>
        );
      })}
    </ol>
  );
}

function CropCanvas({
  imageUrl,
  position,
  ratio,
  label,
  onChange,
  maxHeight = 220,
  badge,
  placeholder = "No image to preview.",
  className = "",
}: {
  imageUrl?: string;
  position: CropPosition;
  ratio: number;
  label: string;
  onChange: (position: CropPosition) => void;
  maxHeight?: number;
  badge?: string;
  placeholder?: string;
  className?: string;
}) {
  const [measuredRatio, setMeasuredRatio] = useState<{ url?: string; ratio: number }>({ ratio: 16 / 9 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    start: CropPosition;
    width: number;
    height: number;
  } | null>(null);
  const interactive = Boolean(imageUrl);
  const imageRatio = imageUrl && measuredRatio.url === imageUrl ? measuredRatio.ratio : 16 / 9;

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      role="group"
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `${label}. Drag to reposition, or use the arrow keys.` : label}
      aria-disabled={interactive ? undefined : true}
      title={interactive ? "Drag to reposition crop" : undefined}
      onPointerDown={(event) => {
        if (!interactive || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.focus({ preventScroll: true });
        drag.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          start: position,
          width: event.currentTarget.clientWidth,
          height: event.currentTarget.clientHeight,
        };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        const active = drag.current;
        if (!active || active.pointerId !== event.pointerId) return;
        onChange(cropAfterDrag(
          active.start,
          event.clientX - active.startX,
          event.clientY - active.startY,
          active.width,
          active.height,
          imageRatio,
        ));
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={() => {
        drag.current = null;
        setDragging(false);
      }}
      onKeyDown={(event) => {
        if (!interactive) return;
        const step = event.shiftKey ? 10 : 2;
        let x = position.x;
        let y = position.y;
        if (event.key === "ArrowLeft") x -= step;
        else if (event.key === "ArrowRight") x += step;
        else if (event.key === "ArrowUp") y -= step;
        else if (event.key === "ArrowDown") y += step;
        else return;
        event.preventDefault();
        onChange({ x: clampCrop(x), y: clampCrop(y) });
      }}
      style={{ aspectRatio: String(ratio), maxWidth: Math.round(ratio * maxHeight) }}
      className={`relative mx-auto w-full select-none overflow-hidden rounded-lg border border-lineStrong bg-dusk ${
        interactive
          ? `touch-none ${dragging ? "cursor-grabbing" : "cursor-grab"} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clix`
          : ""
      } ${className}`}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          width="1280"
          height="720"
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (imageUrl && naturalWidth > 0 && naturalHeight > 0) {
              setMeasuredRatio({ url: imageUrl, ratio: naturalWidth / naturalHeight });
            }
          }}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: `${position.x}% ${position.y}%` }}
        />
      ) : (
        <p className="absolute inset-0 grid place-items-center px-3 text-center text-xs text-mist">{placeholder}</p>
      )}
      {imageUrl && (
        <>
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/55 shadow-[0_0_0_1px_rgba(0,0,0,0.18)]" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/55 shadow-[0_0_0_1px_rgba(0,0,0,0.18)]" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/55 shadow-[0_0_0_1px_rgba(0,0,0,0.18)]" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/55 shadow-[0_0_0_1px_rgba(0,0,0,0.18)]" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 border border-white/35" />
          {badge && <span className="pointer-events-none absolute left-1.5 top-1.5 rounded bg-night/80 px-1.5 py-0.5 text-[10px] font-semibold text-paper">{badge}</span>}
          <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded bg-night/80 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-paper">{Math.round(position.x)}% · {Math.round(position.y)}%</span>
        </>
      )}
    </div>
  );
}

function CropRangeInputs({
  label,
  position,
  disabled = false,
  onChange,
}: {
  label: string;
  position: CropPosition;
  disabled?: boolean;
  onChange: (position: CropPosition) => void;
}) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-2">
      {(["x", "y"] as const).map((axis) => (
        <label key={axis} className="min-w-0 text-[11px] font-semibold text-mist">
          <span className="flex items-baseline justify-between gap-2">
            <span>{axis === "x" ? "Horizontal" : "Vertical"}</span>
            <span className="font-normal tabular-nums text-paper">{Math.round(position[axis])}%</span>
          </span>
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            value={Math.round(position[axis])}
            disabled={disabled}
            aria-label={`${label} ${axis === "x" ? "horizontal" : "vertical"} crop position`}
            onChange={(event) => onChange({ ...position, [axis]: Number(event.target.value) })}
            className="mt-1 block min-h-11 w-full rounded-sm accent-clix disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clix"
          />
        </label>
      ))}
    </div>
  );
}

function SpotlightBackdropPicker({
  title,
  onChange,
}: {
  title: CuratedTitle;
  onChange: (patch: Partial<CuratedTitle>) => void;
}) {
  const viewport = useViewportSize();
  const [backdrops, setBackdrops] = useState<ImageAsset[]>([]);
  const [fallbackBackdrop, setFallbackBackdrop] = useState<string | undefined>(undefined);
  const [logos, setLogos] = useState<ImageAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const request = title.type === "movie"
      ? api.movieHero(title.id, controller.signal)
      : api.tvHero(title.id, controller.signal);
    void request.then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) {
        setError("Could not load TMDb backdrops. Try again.");
        return;
      }
      setBackdrops(result.data.images?.backdrops ?? []);
      setFallbackBackdrop(result.data.backdrop_path ?? undefined);
      setLogos(result.data.images?.logos ?? []);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load TMDb backdrops. Try again.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [title.id, title.type]);

  const desktopRatio = spotlightDesktopAspect(viewport);
  const mobileRatio = spotlightMobileAspect(viewport);
  const automaticDesktop = pickBackdropPath(backdrops, 1.78) ?? fallbackBackdrop;
  const desktopPath = title.desktopBackdropPath ?? automaticDesktop;
  const automaticMobile = pickBackdropPath(backdrops, 0.82, desktopPath) ?? desktopPath;

  return (
    <div className="col-span-full w-full border-t border-line pt-3">
      <h4 className="text-sm font-semibold">Spotlight backdrop</h4>
      <p className="mt-1 text-xs text-mist">Choose separate images for desktop and mobile. Drag a preview to set the crop, use the arrow keys, or refine with the sliders.</p>
      {loading ? <div className="mt-3 grid gap-3 lg:grid-cols-2" role="status" aria-label="Loading backdrops" aria-busy="true">{[0, 1].map((index) => <SkeletonBox key={index} className="aspect-video w-full rounded-md" />)}</div>
        : error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>
          : <>
            <fieldset className="mt-4">
              <legend className="text-sm font-semibold">Official title logo</legend>
              <p className="mt-1 text-xs text-mist">The selected logo replaces the automatic logo in the spotlight.</p>
              {logos.length === 0
                ? <p className="mt-3 text-sm text-mist">TMDb has no logos for this title.</p>
                : <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  <button type="button" aria-pressed={!title.logoPath} onClick={() => onChange({ logoPath: undefined })} className={`grid min-h-20 place-items-center rounded-md border-2 px-3 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clix ${!title.logoPath ? "border-clix" : "border-line hover:border-lineStrong"}`}>Automatic</button>
                  {logos.map((image) => <button key={image.file_path} type="button" aria-label={`Choose title logo ${image.file_path}`} aria-pressed={title.logoPath === image.file_path} onClick={() => onChange({ logoPath: image.file_path })} className={`grid min-h-20 place-items-center rounded-md border-2 bg-night p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clix ${title.logoPath === image.file_path ? "border-clix" : "border-line hover:border-lineStrong"}`}>
                    <img src={logoUrl(image.file_path) ?? undefined} alt="" width={image.width} height={image.height} loading="lazy" className="max-h-14 max-w-full object-contain" />
                  </button>)}
                </div>}
            </fieldset>
          {backdrops.length === 0 ? <p className="mt-4 text-sm text-mist">TMDb has no backdrops for this title.</p>
            : <div className="mt-3 grid gap-3 lg:grid-cols-2">
              {(["desktopBackdropPath", "mobileBackdropPath"] as const).map((key) => {
                const isDesktop = key === "desktopBackdropPath";
                const label = isDesktop ? "Desktop" : "Mobile";
                const cropKey = isDesktop ? "desktopBackdropCrop" : "mobileBackdropCrop";
                const selected = title[key];
                const crop = title[cropKey] ?? { x: 50, y: 50 };
                const ratio = isDesktop ? desktopRatio : mobileRatio;
                const previewPath = isDesktop ? desktopPath : title.mobileBackdropPath ?? automaticMobile;
                const updateCrop = (next: CropPosition) => onChange({ [cropKey]: next });
                return <fieldset key={key} className="min-w-0 rounded-lg border border-line bg-night p-3">
                  <legend className="px-1 text-sm font-semibold">{label}</legend>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px] text-mist">
                    <span>Preview {formatAspectRatio(ratio)} · {isDesktop ? "desktop" : "mobile"}</span>
                    <span>{selected ? "Manual backdrop" : "Automatic TMDb backdrop"}</span>
                  </div>
                  <div className="mt-2">
                    <CropCanvas
                      imageUrl={backdropUrl(previewPath) ?? undefined}
                      position={crop}
                      ratio={ratio}
                      label={`${label} spotlight backdrop for ${title.label || (title.type === "movie" ? "movie" : "TV series")}`}
                      badge={label}
                      maxHeight={220}
                      placeholder="Choose a backdrop to adjust this crop."
                      onChange={updateCrop}
                    />
                  </div>
                  <CropRangeInputs label={`${label} spotlight`} position={crop} disabled={!previewPath} onChange={updateCrop} />
                  <div className="mt-3 max-h-48 overflow-y-auto pr-1">
                    <div className="grid grid-cols-3 gap-2">
                      {backdrops.map((image) => <button key={image.file_path} type="button" aria-label={`Choose backdrop ${label.toLowerCase()} ${image.file_path}`} aria-pressed={selected === image.file_path} onClick={() => onChange({ [key]: image.file_path, [cropKey]: { x: 50, y: 50 } })} className={`overflow-hidden rounded-md border-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clix ${selected === image.file_path ? "border-clix" : "border-line hover:border-lineStrong"}`}>
                        <img src={backdropUrl(image.file_path, false) ?? undefined} alt="" width={image.width} height={image.height} loading="lazy" className="aspect-video w-full object-cover" />
                      </button>)}
                    </div>
                  </div>
                </fieldset>;
              })}
            </div>}
          </>}
    </div>
  );
}

function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-panel border border-line bg-dusk p-5 sm:p-6 ${className}`}>{children}</section>;
}

function ImageUploadField({
  label,
  value,
  onChange,
  hint,
  previewWide = false,
}: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  hint?: string;
  previewWide?: boolean;
}) {
  const inputId = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG, or WebP file.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError("Images must be 3 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read the file."));
        reader.onerror = () => reject(new Error("Could not read the file."));
        reader.readAsDataURL(file);
      });
      const result = await adminRequest<{ url: string }>("/api/admin/upload", {
        method: "POST",
        body: JSON.stringify({ dataUrl }),
      });
      onChange(result.url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Image upload failed.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-semibold">{label}</label>
      <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={(event) => void upload(event)} disabled={uploading} className="mt-2 block min-h-11 w-full rounded-lg border border-lineStrong bg-night text-sm text-paper file:mr-3 file:min-h-11 file:border-0 file:bg-panel file:px-3 file:font-semibold file:text-paper hover:file:bg-haze disabled:cursor-not-allowed disabled:opacity-60" />
      <p className="mt-1 text-xs text-mist">JPG, PNG, or WebP. 3 MB maximum.</p>
      {hint && <p className="mt-1 text-xs text-mist">{hint}</p>}
      {uploading && <SkeletonBox className="mt-2 h-4 w-40 rounded" />}
      {error && <p role="alert" className="mt-2 text-sm text-red-200">{error}</p>}
      {value && (
        <div className="mt-3 flex items-center gap-3 rounded-lg border border-line bg-night p-2">
          <div className={previewWide ? "aspect-[2.85/1] w-36 shrink-0 overflow-hidden rounded" : "h-[72px] w-28 shrink-0"}>
            <img src={value} alt={`Preview ${label.toLowerCase()}`} width="144" height="50" className={`h-full w-full ${previewWide ? "object-cover" : "rounded object-contain"}`} />
          </div>
          <button type="button" onClick={() => onChange("")} className="btn-quiet text-red-200">Remove image</button>
        </div>
      )}
    </div>
  );
}

function CropPositionEditor({
  label,
  imageUrl,
  position,
  ratio,
  maxHeight = 200,
  onChange,
}: {
  label: string;
  imageUrl: string;
  position: CropPosition;
  ratio: number;
  maxHeight?: number;
  onChange: (position: CropPosition) => void;
}) {
  return (
    <fieldset className="min-w-0 rounded-lg border border-line bg-night p-3">
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px] text-mist">
        <span>Preview {formatAspectRatio(ratio)}</span>
        {imageUrl && <span>Drag preview or use arrow keys</span>}
      </div>
      <div className="mt-2">
        <CropCanvas
          imageUrl={imageUrl || undefined}
          position={position}
          ratio={ratio}
          label={label}
          maxHeight={maxHeight}
          placeholder="Upload a background image to adjust its crop."
          onChange={onChange}
        />
      </div>
      <CropRangeInputs label={label} position={position} disabled={!imageUrl} onChange={onChange} />
    </fieldset>
  );
}

function SearchTitles({
  onAdd,
  exclude = [],
  type = "multi",
}: {
  onAdd: (item: CuratedTitle) => void;
  exclude?: number[];
  type?: "multi" | "movie" | "tv";
}) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MultiSearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setError("");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void api.search(query.trim(), type, 1, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        if (!result.ok) {
          setError(result.message);
          setResults([]);
          return;
        }
        setResults(result.data.results
          .filter((item) => type === "multi" ? item.media_type === "movie" || item.media_type === "tv" : true)
          .map((item) => ({ ...item, media_type: type === "multi" ? item.media_type : type }))
          .slice(0, 8));
      }).catch(() => {
        if (!controller.signal.aborted) setError("Catalog search failed. Try again.");
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, type]);

  return (
    <div className="space-y-3">
      <label className="block text-sm font-semibold" htmlFor={inputId}>Search TMDb titles</label>
      <input id={inputId} value={query} onChange={(event) => setQuery(event.target.value)} className="w-full rounded-lg border border-lineStrong bg-night px-4 py-3 text-paper placeholder:text-mist focus:border-clix" placeholder="Enter a movie or TV series title" />
      {loading && <div role="status" aria-label="Loading search results" aria-busy="true"><GridSkeleton count={4} /></div>}
      {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
      {!loading && query.trim().length >= 2 && !error && results.length === 0 && <p className="text-sm text-mist">No matching titles.</p>}
      {results.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {results.map((item) => {
            const exists = exclude.includes(item.id);
            const poster = posterUrl(item.poster_path);
            return (
              <li key={`${item.media_type}-${item.id}`} className="flex items-center gap-3 p-3">
                <span className="relative block h-20 w-14 shrink-0 overflow-hidden rounded-md border border-line bg-dusk">
                  {poster
                    ? <img src={poster} alt="" width="342" height="513" loading="lazy" className="h-full w-full object-cover" />
                    : <span aria-hidden="true" className="grid h-full w-full place-items-center px-1 text-center text-[10px] font-semibold leading-tight text-mist">No poster</span>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{titleOf(item)}</span>
                  <span className="block text-xs text-mist">{item.media_type === "tv" ? "TV series" : "Movie"} · {item.release_date || item.first_air_date || "Year unavailable"}</span>
                </span>
                <button type="button" disabled={exists} onClick={() => item.media_type !== "person" && onAdd({ id: item.id, type: item.media_type, label: titleOf(item), posterPath: item.poster_path ?? undefined })} className="btn-secondary shrink-0 disabled:cursor-not-allowed disabled:opacity-50">
                  {exists ? "Added" : "Add"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function CollectionEditor({
  collection,
  isInThumbnailGroup,
  onChange,
  onDelete,
}: {
  collection: CuratedCollection;
  isInThumbnailGroup: boolean;
  onChange: (collection: CuratedCollection) => void;
  onDelete: () => void;
}) {
  const viewport = useViewportSize();
  const update = (patch: Partial<CuratedCollection>) => onChange({ ...collection, ...patch });
  const usesThumbnailCrop = isInThumbnailGroup || collection.homeStyle === "tile";
  const homeBannerRatio = usesThumbnailCrop ? 16 / 9 : collectionBannerAspect(viewport);
  const pageBannerRatio = collectionPageAspect(viewport);
  const pageBackdropUrl = collection.pageBackdropUrl ?? collection.backdropUrl;
  const [sectionPreset, setSectionPreset] = useState<CollectionSectionKind | "">("");
  const activePreset = SECTION_PRESETS.find((item) => item.kind === sectionPreset);
  const addSection = () => {
    if (!activePreset) return;
    update({ sections: [...collection.sections, { id: newId(), title: activePreset.label, kind: activePreset.kind, description: "" }] });
  };
  const moveSection = (index: number, direction: -1 | 1) => {
    const destination = index + direction;
    if (destination < 0 || destination >= collection.sections.length) return;
    const sections = [...collection.sections];
    [sections[index], sections[destination]] = [sections[destination], sections[index]];
    update({ sections });
  };
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">Collection name
          <input value={collection.title} onChange={(event) => update({ title: event.target.value })} className="mt-2 w-full rounded-lg border border-lineStrong bg-night px-3 py-3 font-normal" />
        </label>
        <label className="block text-sm font-semibold">Page URL
          <input value={collection.slug} onChange={(event) => update({ slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} className="mt-2 w-full rounded-lg border border-lineStrong bg-night px-3 py-3 font-normal" />
        </label>
      </div>
      <label className="block text-sm font-semibold">Description
        <textarea value={collection.description} onChange={(event) => update({ description: event.target.value })} rows={3} className="mt-2 w-full rounded-lg border border-lineStrong bg-night px-3 py-3 font-normal" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <ImageUploadField label="Collection logo (optional)" value={collection.logoUrl} onChange={(logoUrl) => update({ logoUrl })} />
        <ImageUploadField
          label={usesThumbnailCrop ? "Homepage thumbnail image (optional)" : "Homepage banner image (optional)"}
          value={collection.backdropUrl}
          onChange={(backdropUrl) => update({ backdropUrl })}
          hint={usesThumbnailCrop
            ? "Recommended ratio: 16:9."
            : "Recommended ratio: 16:5 (3.2:1). It will be cropped to fit mobile."}
        />
        <ImageUploadField
          label="Collection page banner image (optional)"
          value={collection.pageBackdropUrl ?? collection.backdropUrl}
          onChange={(pageBackdropUrl) => update({ pageBackdropUrl })}
          hint="Recommended ratio: 12:5 (2.4:1), matching the wide banner on the collection page."
        />
      </div>
      <label className="block max-w-xl text-sm font-semibold">Collection display on home page
        <select value={collection.homeStyle} onChange={(event) => update({ homeStyle: event.target.value as CuratedCollection["homeStyle"] })} className="mt-2 min-h-12 w-full rounded-lg border border-lineStrong bg-night px-3 font-normal">
          <option value="banner">Wide banner</option>
          <option value="tile">Thumbnail in a scrolling row</option>
        </select>
        {isInThumbnailGroup && <span className="mt-1 block text-xs font-normal text-mist">This collection currently appears as a 16:9 card in its home row group. This setting applies when it appears on its own.</span>}
      </label>
      <div className="grid gap-3 xl:grid-cols-2">
        <CropPositionEditor
          label={usesThumbnailCrop ? "Collection row thumbnail crop" : "Home page banner crop"}
          imageUrl={collection.backdropUrl}
          position={collection.homeCrop}
          ratio={homeBannerRatio}
          onChange={(homeCrop) => update({ homeCrop })}
        />
        <CropPositionEditor
          label="Collection page banner crop"
          imageUrl={pageBackdropUrl}
          position={collection.pageCrop}
          ratio={pageBannerRatio}
          onChange={(pageCrop) => update({ pageCrop })}
        />
      </div>
      <section aria-label="Collection page preview" className="overflow-hidden rounded-panel border border-line bg-night">
        <div
          className="relative isolate mx-auto flex w-full items-end overflow-hidden bg-dusk"
          style={{
            aspectRatio: String(pageBannerRatio),
            maxWidth: pageBannerRatio >= 1.2 ? Math.round(pageBannerRatio * 260) : "100%",
          }}
        >
          {pageBackdropUrl && (
            <img
              src={pageBackdropUrl}
              alt=""
              width="1200"
              height="500"
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
              style={{ objectPosition: `${collection.pageCrop.x}% ${collection.pageCrop.y}%` }}
            />
          )}
          <span className="absolute inset-0 bg-gradient-to-t from-night/80 via-night/35 to-night/10" aria-hidden="true" />
          <span className="absolute inset-y-0 left-0 w-full bg-gradient-to-r from-night/25 via-transparent to-transparent" aria-hidden="true" />
          <div className="relative mx-auto w-full max-w-7xl px-4 pb-5 pt-10 sm:px-6 sm:pb-8 sm:pt-14">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-paper/75">Public page preview</p>
            {collection.logoUrl
              ? <img src={collection.logoUrl} alt={collection.title || "Collection logo"} width="500" height="160" loading="lazy" className="max-h-16 w-auto max-w-[min(100%,20rem)] object-contain object-left sm:max-h-24" />
              : <h3 className="font-display text-2xl font-bold sm:text-3xl lg:text-4xl">{collection.title || "Collection name"}</h3>}
            {collection.description && <p className="mt-1.5 line-clamp-2 max-w-xl text-xs leading-relaxed text-paper/90 sm:text-sm">{collection.description}</p>}
            <p className="mt-2 text-[11px] text-paper/80 sm:text-xs">
              {collection.sections.length} sections · {curatedCollectionTitles(collection).length} title picks
            </p>
          </div>
        </div>
      </section>
      {collection.titleIds.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-semibold">Legacy title picks</h3>
          <p className="text-sm text-mist">Legacy titles remain visible as title picks. Add a section to configure its type and content.</p>
          <CuratedTitleList items={collection.titleIds} showWatchOrder={false} onChange={(titleIds) => update({ titleIds })} />
        </div>
      )}
      <div className="space-y-3 border-t border-line pt-5">
        <div>
          <h3 className="font-semibold">Collection sections</h3>
          <p className="text-sm text-mist">Choose a section type to add. New collections have no default sections.</p>
        </div>
        <div className="rounded-lg border border-dashed border-lineStrong p-3 sm:flex sm:items-end sm:gap-3">
          <label className="block flex-1 text-sm font-semibold">Section type
            <select value={sectionPreset} onChange={(event) => setSectionPreset(event.target.value as CollectionSectionKind)} className="mt-1 min-h-11 w-full rounded border border-lineStrong bg-dusk px-3 font-normal">
              <option value="">Choose a section type</option>
              {SECTION_PRESETS.map((preset) => <option key={preset.kind} value={preset.kind}>{preset.label}</option>)}
            </select>
            {activePreset && <span className="mt-1 block text-xs font-normal text-mist">{activePreset.hint}</span>}
          </label>
          <button type="button" onClick={addSection} disabled={!activePreset} className="btn-secondary mt-3 disabled:cursor-not-allowed disabled:opacity-50 sm:mt-0">Add section</button>
        </div>
        {collection.sections.map((section, index) => {
          const sectionName = section.title.trim() || `section ${index + 1}`;
          return (
            <div key={section.id} className="grid gap-3 rounded-lg border border-line bg-night p-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                <label className="text-sm font-semibold">Section title<input value={section.title} onChange={(event) => update({ sections: collection.sections.map((item, i) => i === index ? { ...item, title: event.target.value } : item) })} className="mt-1 w-full rounded border border-lineStrong bg-dusk px-3 py-2 font-normal" /></label>
                <label className="text-sm font-semibold">Type
                  <select value={section.kind} onChange={(event) => {
                    const kind = event.target.value as CollectionSectionKind;
                    const preset = SECTION_PRESETS.find((item) => item.kind === kind);
                    update({ sections: collection.sections.map((item, i) => i === index ? {
                      ...item,
                      kind,
                      title: SECTION_PRESETS.some((entry) => entry.label === item.title) ? preset?.label ?? item.title : item.title,
                    } : item) });
                  }} className="mt-1 min-h-11 w-full rounded border border-lineStrong bg-dusk px-3 font-normal">
                    {SECTION_PRESETS.map((preset) => <option key={preset.kind} value={preset.kind}>{preset.label}</option>)}
                  </select>
                </label>
                <span className="flex flex-wrap items-center gap-1 sm:justify-end">
                  <button type="button" aria-label={`Move section ${sectionName} up`} onClick={() => moveSection(index, -1)} disabled={index === 0} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">↑</button>
                  <button type="button" aria-label={`Move section ${sectionName} down`} onClick={() => moveSection(index, 1)} disabled={index === collection.sections.length - 1} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">↓</button>
                  <button type="button" onClick={() => update({ sections: collection.sections.filter((_, i) => i !== index) })} className="btn-quiet text-red-200">Remove</button>
                </span>
              </div>
              <label className="text-sm font-semibold">Section content<textarea value={section.description || ""} onChange={(event) => update({ sections: collection.sections.map((item, i) => i === index ? { ...item, description: event.target.value } : item) })} rows={2} className="mt-1 w-full rounded border border-lineStrong bg-dusk px-3 py-2 font-normal" /></label>
              {section.kind !== "text" && <div className="space-y-3">
                <p className="text-sm text-mist">Titles in section</p>
                <CuratedTitleList
                  items={section.titleIds ?? []}
                  showWatchOrder={section.kind === "watch-order"}
                  onChange={(titleIds) => update({ sections: collection.sections.map((entry, i) => i === index ? { ...entry, titleIds } : entry) })}
                />
                <SearchTitles exclude={(section.titleIds ?? []).map((item) => item.id)} onAdd={(title) => update({ sections: collection.sections.map((entry, i) => i === index ? { ...entry, titleIds: [...(entry.titleIds ?? []), title] } : entry) })} />
              </div>}
            </div>
          );
        })}
      </div>
      <div className="border-t border-line pt-4">
        <button type="button" onClick={onDelete} className="btn-quiet text-red-200">Delete this collection</button>
      </div>
    </div>
  );
}

function CollectionGroupEditor({
  group,
  groups,
  collections,
  onChange,
  onDelete,
}: {
  group: CollectionGroup;
  groups: CollectionGroup[];
  collections: CuratedCollection[];
  onChange: (group: CollectionGroup) => void;
  onDelete: () => void;
}) {
  const [pick, setPick] = useState("");
  const members = group.collectionIds.flatMap((id) => {
    const collection = collections.find((item) => item.id === id);
    return collection ? [collection] : [];
  });
  const available = collections.filter((item) =>
    !group.collectionIds.includes(item.id) && !groups.some((other) => other.id !== group.id && other.collectionIds.includes(item.id)),
  );
  const reorder = (index: number, direction: -1 | 1) => {
    const next = [...group.collectionIds];
    const destination = index + direction;
    if (destination < 0 || destination >= next.length) return;
    [next[index], next[destination]] = [next[destination], next[index]];
    onChange({ ...group, collectionIds: next });
  };
  const add = () => {
    if (!pick || group.collectionIds.includes(pick)) return;
    onChange({ ...group, collectionIds: [...group.collectionIds, pick] });
    setPick("");
  };

  return (
    <div className="space-y-4 rounded-lg border border-line bg-night p-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="text-sm font-semibold">Group name
          <input value={group.title} onChange={(event) => onChange({ ...group, title: event.target.value })} className="mt-1 w-full rounded border border-lineStrong bg-dusk px-3 py-2 font-normal" />
        </label>
        <button type="button" onClick={onDelete} className="btn-quiet text-red-200">Remove group</button>
        <p className="text-xs text-mist sm:col-span-2">Deleting a group does not delete its collections. Removed collections can be added again using "Add collections to home."</p>
      </div>
      {members.length === 0 ? <p className="text-sm text-mist">No collections in this group yet.</p> : (
        <ul className="space-y-2">
          {members.map((collection, index) => (
            <li key={collection.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-dusk p-2">
              <span className="relative block aspect-video w-24 shrink-0 overflow-hidden rounded border border-line bg-night">
                {collection.backdropUrl
                  ? <img src={collection.backdropUrl} alt="" width="1280" height="720" loading="lazy" className="h-full w-full object-cover" style={{ objectPosition: `${collection.homeCrop.x}% ${collection.homeCrop.y}%` }} />
                  : <span aria-hidden="true" className="grid h-full w-full place-items-center text-[10px] text-mist">No image</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{collection.title || "Untitled"}</span>
                <span className="block text-xs text-mist">{curatedCollectionTitles(collection).length} titles · {collection.homeStyle === "tile" ? "Thumbnail" : "Banner"}</span>
              </span>
              <span className="ml-auto flex shrink-0 gap-1">
                <button type="button" aria-label={`Move ${collection.title || "collection"} left`} onClick={() => reorder(index, -1)} disabled={index === 0} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">←</button>
                <button type="button" aria-label={`Move ${collection.title || "collection"} right`} onClick={() => reorder(index, 1)} disabled={index === members.length - 1} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">→</button>
                <button type="button" onClick={() => onChange({ ...group, collectionIds: group.collectionIds.filter((id) => id !== collection.id) })} className="btn-quiet text-red-200">Remove</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {available.length > 0 ? (
        <div className="flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:items-end">
          <label className="block flex-1 text-sm font-semibold">Add collection
            <select value={pick} onChange={(event) => setPick(event.target.value)} className="mt-1 min-h-11 w-full rounded border border-lineStrong bg-dusk px-3 font-normal">
              <option value="">Choose a collection</option>
              {available.map((collection) => <option key={collection.id} value={collection.id}>{collection.title || "Untitled"}</option>)}
            </select>
          </label>
          <button type="button" disabled={!pick} onClick={add} className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50">Add</button>
        </div>
      ) : <p className="text-sm text-mist">All collections are already in this group.</p>}
    </div>
  );
}

export default function Admin() {
  const [authenticated, setAuthenticated] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [secret, setSecret] = useState("");
  const [content, setContent] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const [publishedContent, setPublishedContent] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const [history, setHistory] = useState<SiteContentEnvelope["history"]>([]);
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [selectedCollection, setSelectedCollection] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);
  const [dropTargetSectionId, setDropTargetSectionId] = useState<string | null>(null);

  const loadContent = useCallback(async () => {
    const result = await adminRequest<SiteContentEnvelope>("/api/admin/content");
    setPublishedContent(withCollectionGroups(result.published));
    setContent(withCollectionGroups(result.draft));
    setHistory(result.history);
    setDirty(false);
  }, []);

  useEffect(() => {
    let active = true;
    adminRequest<{ configured: boolean; authenticated: boolean }>("/api/admin/status")
      .then((status) => {
        if (!active) return;
        setConfigured(status.configured);
        setAuthenticated(status.authenticated);
        if (status.authenticated) void loadContent().catch((reason: Error) => setError(reason.message));
      })
      .catch((reason: Error) => {
        if (active) setError(reason.message);
      });
    return () => { active = false; };
  }, [loadContent]);

  const selected = useMemo(() => content.collections.find((item) => item.id === selectedCollection) ?? content.collections[0], [content.collections, selectedCollection]);

  const unlock = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await adminRequest("/api/admin/unlock", { method: "POST", body: JSON.stringify({ secret }) });
      setAuthenticated(true);
      setSecret("");
      await loadContent();
      setNotice("Admin panel unlocked.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The admin key is incorrect.");
    } finally {
      setBusy(false);
    }
  };

  const save = async (publish: boolean) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await adminRequest<SiteContentEnvelope>("/api/admin/content", {
        method: "PUT",
        body: JSON.stringify({ content, publish }),
      });
      setPublishedContent(withCollectionGroups(result.published));
      setContent(withCollectionGroups(result.draft));
      setHistory(result.history);
      setDirty(false);
      setNotice(publish ? "Changes published to the site." : "Draft saved. Visitors cannot see these changes yet.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  };

  const updateContent = (next: SiteContent) => {
    setContent(next);
    setDirty(true);
    setNotice("");
  };
  const hasUnpublishedChanges = JSON.stringify(content) !== JSON.stringify(publishedContent);
  const groupedCollectionIds = new Set(content.collectionGroups.flatMap((group) => group.collectionIds));
  const standaloneCollectionIds = new Set(content.homeSections.flatMap((section) => section.kind === "collection" && section.collectionId ? [section.collectionId] : []));
  const collectionsWithoutHome = content.collections.filter((item) => !groupedCollectionIds.has(item.id) && !standaloneCollectionIds.has(item.id));

  if (configured === null) {
    return (
      <main className="admin-auth-shell grid min-h-screen place-items-center px-4">
        <Panel className="w-full max-w-md">
          <h1 className="font-display text-2xl font-bold">Checking admin access</h1>
          {error ? (
            <>
              <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>
              <button type="button" onClick={() => window.location.reload()} className="btn-secondary mt-5">Try again</button>
            </>
          ) : (
            <div role="status" aria-label="Loading panel status" aria-busy="true" className="mt-3 space-y-3">
              <SkeletonBox className="h-4 w-full rounded" />
              <SkeletonBox className="h-4 w-2/3 rounded" />
            </div>
          )}
        </Panel>
      </main>
    );
  }

  const moveSection = (index: number, direction: -1 | 1) => {
    const next = [...content.homeSections];
    const destination = index + direction;
    if (destination < 0 || destination >= next.length) return;
    [next[index], next[destination]] = [next[destination], next[index]];
    updateContent({ ...content, homeSections: next });
  };

  const moveSectionTo = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const next = [...content.homeSections];
    const sourceIndex = next.findIndex((item) => item.id === sourceId);
    if (sourceIndex < 0) return;
    const [moved] = next.splice(sourceIndex, 1);
    const targetIndex = next.findIndex((item) => item.id === targetId);
    if (targetIndex < 0) return;
    next.splice(targetIndex, 0, moved);
    updateContent({ ...content, homeSections: next });
  };

  const addCollection = () => {
    const title = "New collection";
    const collection: CuratedCollection = {
      id: newId(), slug: `collection-${newId().slice(0, 6)}`, title, description: "",
      logoUrl: "", backdropUrl: "", homeStyle: "banner",
      homeCrop: { x: 50, y: 50 }, pageCrop: { x: 50, y: 50 },
      showOnHome: true, titleIds: [], sections: [],
    };
    updateContent({ ...content, collections: [...content.collections, collection], homeSections: [...content.homeSections, { id: newId(), kind: "collection", collectionId: collection.id, title, visible: true }] });
    setSelectedCollection(collection.id);
    setActiveTab("collections");
  };

  const addCollectionGroup = () => {
    const group: CollectionGroup = { id: newId(), title: "Featured collections", collectionIds: [] };
    updateContent({
      ...content,
      collectionGroups: [...content.collectionGroups, group],
      homeSections: [...content.homeSections, { id: newId(), kind: "collection-group", groupId: group.id, visible: true }],
    });
  };

  const logout = async () => {
    try { await adminRequest("/api/admin/lock", { method: "POST" }); } catch { /* The server session cookie still expires. */ }
    setAuthenticated(false);
    setNotice("");
  };

  if (configured === false) {
      return <main className="admin-auth-shell grid min-h-screen place-items-center bg-night px-4"><Panel className="w-full max-w-lg"><h1 className="font-display text-2xl font-bold">Admin is not configured</h1><p className="mt-3 text-mist">Set <code className="text-paper">ADMIN_SECRET</code> to a random value of at least 16 characters in the server environment, then restart the app.</p></Panel></main>;
  }
  if (!authenticated) {
    return (
      <main className="admin-auth-shell grid min-h-screen place-items-center bg-night px-4 py-12">
        <Panel className="w-full max-w-md">
          <a href="/" className="inline-flex items-center gap-2"><img src="/brand/logoiclix.webp" alt="iClix" className="h-6 w-auto" /><span className="text-mist">/ studio</span></a>
          <h1 className="mt-8 font-display text-3xl font-bold">Sign in to the studio</h1>
          <p className="mt-2 leading-relaxed text-mist">This panel does not use accounts. Enter the admin key configured on the server.</p>
          <form onSubmit={unlock} className="mt-6 space-y-4">
            <label htmlFor="admin-secret" className="block text-sm font-semibold">Admin key</label>
            <input id="admin-secret" type="password" autoComplete="current-password" value={secret} onChange={(event) => setSecret(event.target.value)} required className="min-h-12 w-full rounded-lg border border-lineStrong bg-night px-4 text-paper" />
            {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            <button disabled={busy} className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Checking..." : "Open panel"}</button>
          </form>
          <a href="/" className="mt-5 inline-flex min-h-11 items-center text-sm text-mist underline-offset-4 hover:text-paper hover:underline">Back to iClix</a>
        </Panel>
      </main>
    );
  }

  const pageTitles: Record<AdminTab, { title: string; detail: string }> = {
    overview: { title: "Studio", detail: "Choose what appears on iClix and when changes are published." },
    home: { title: "Home layout", detail: "Set the order, visibility, and collections shown on the home page." },
    "spotlight-home": { title: "Home spotlight", detail: "Choose the source and titles for the home carousel." },
    "spotlight-movies": { title: "Movie spotlight", detail: "Choose titles for the movie catalog carousel." },
    "spotlight-series": { title: "TV spotlight", detail: "Choose titles for the TV series carousel." },
    "spotlight-sports": { title: "Sports spotlight", detail: "Set the Sports carousel headline, backdrop image, and button destination." },
    "sports-leagues": { title: "Sports leagues", detail: "Manage competition sections and their league cards." },
    collections: { title: "Themed collections", detail: "Build pages for franchises such as the MCU or Star Wars." },
    "profile-avatars": { title: "Profile avatars", detail: "Manage the collections and images viewers can choose for their local profiles." },
    announcement: { title: "Site announcement", detail: "Show a short, relevant message at the top of the home page." },
    history: { title: "Change history", detail: "View saved drafts and restore a version as a draft." },
  };

  return (
    <div className="admin-shell min-h-screen bg-night text-paper">
      <header className="admin-header sticky top-0 z-20 border-b border-line bg-night/95">
        <div className="admin-header-inner mx-auto flex max-w-[1500px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="/" className="inline-flex items-center gap-2"><img src="/brand/logoiclix.webp" alt="iClix" className="h-7 w-auto" /><span className="text-sm font-medium text-mist">studio</span></a>
          <div className="flex items-center gap-2">
            {dirty && <span className="text-xs text-gold sm:text-sm">Unsaved changes</span>}
            <button type="button" disabled={busy || !dirty} onClick={() => void save(false)} className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50">Save draft</button>
            <button type="button" disabled={busy || !hasUnpublishedChanges} onClick={() => void save(true)} className="btn-primary disabled:cursor-not-allowed disabled:opacity-50">Publish</button>
            <button type="button" onClick={() => void logout()} className="btn-quiet">Lock panel</button>
          </div>
        </div>
        <nav aria-label="Admin navigation" className="admin-nav mx-auto flex max-w-[1500px] gap-1 overflow-x-auto px-4 sm:px-6">
          {NAV_ITEMS.map((item) => (
            <button key={item.id} type="button" onClick={() => setActiveTab(item.id)} aria-current={activeTab === item.id ? "page" : undefined} className={`admin-nav-item min-h-11 shrink-0 rounded-lg px-4 text-left text-sm font-semibold transition ${activeTab === item.id ? "bg-haze text-paper" : "text-mist hover:bg-dusk hover:text-paper"}`}>{item.label}</button>
          ))}
        </nav>
      </header>
      <div className="admin-layout mx-auto max-w-[1500px] px-4 py-5 sm:px-6 lg:py-6">
        <main className="admin-content min-w-0">
          <div className="admin-page-heading mb-6">
            <p className="text-sm text-clix">SITE MANAGEMENT</p>
            <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">{pageTitles[activeTab].title}</h1>
            <p className="mt-2 max-w-2xl text-mist">{pageTitles[activeTab].detail}</p>
          </div>
          {error && <p role="alert" className="mb-4 rounded-lg border border-red-300/40 bg-red-950/40 p-3 text-sm text-red-100">{error}</p>}
          {notice && <p role="status" className="mb-4 rounded-lg border border-clix/40 bg-clix/10 p-3 text-sm text-paper">{notice}</p>}

          {activeTab === "overview" && (
            <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
              <Panel>
                <p className="text-sm text-mist">CONTENT STATUS</p>
                <h2 className="mt-2 font-display text-2xl font-bold">{dirty ? "Unsaved changes" : hasUnpublishedChanges ? "Unpublished draft changes" : "All changes saved"}</h2>
                <p className="mt-2 text-sm leading-relaxed text-mist">Save a draft to keep changes hidden from visitors. Publish when the layout is ready.</p>
                <div className="mt-6 flex flex-wrap gap-3"><button type="button" disabled={!dirty || busy} onClick={() => void save(false)} className="btn-secondary disabled:opacity-50">Save draft</button><button type="button" disabled={!hasUnpublishedChanges || busy} onClick={() => void save(true)} className="btn-primary disabled:opacity-50">Publish changes</button></div>
              </Panel>
              <Panel>
                <p className="text-sm text-mist">WHAT YOU CAN MANAGE</p>
                <ul className="mt-3 space-y-2 text-sm"><li>Home sections: {content.homeSections.length}</li><li>Curated collections: {content.collections.length}</li><li>Collection row groups: {content.collectionGroups.length}</li><li>Spotlight mode: {content.spotlight.mode}</li><li>Announcement: {content.announcement.enabled ? "Active" : "Inactive"}</li></ul>
              </Panel>
              <Panel className="xl:col-span-2">
                <h2 className="font-display text-xl font-bold">Management shortcuts</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {NAV_ITEMS.slice(1, 5).map((item) => <button key={item.id} type="button" onClick={() => setActiveTab(item.id)} className="rounded-lg border border-line bg-night p-4 text-left transition hover:border-lineStrong"><span className="block font-semibold">{item.label}</span><span className="mt-1 block text-sm text-mist">{pageTitles[item.id].detail}</span></button>)}
                </div>
              </Panel>
            </div>
          )}

          {activeTab === "home" && (
            <div className="space-y-4">
              <Panel>
                <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-display text-xl font-bold">Section order</h2><p className="mt-1 text-sm text-mist">Drag the handle to reorder. Arrow buttons are also available for keyboard and touch.</p><p className="mt-1 text-xs text-mist">The public site order changes after you publish.</p></div><button type="button" onClick={addCollection} className="btn-secondary">Create collection</button></div>
                <ol className="mt-5 space-y-2">
                  {content.homeSections.map((section, index) => {
                    const collection = content.collections.find((item) => item.id === section.collectionId);
                    const group = section.kind === "collection-group" ? content.collectionGroups.find((item) => item.id === section.groupId) : undefined;
                    const title = section.kind === "collection-group"
                      ? section.title || group?.title || "Collection group"
                      : section.kind === "collection" ? section.title || collection?.title || "Collection"
                        : section.kind === "genres" ? "Browse genres"
                          : section.title || CATALOG_SECTIONS.find((item) => item.key === section.key)?.title || "Catalog section";
                    return <li
                      key={section.id}
                      onDragOver={(event) => {
                        if (!draggedSectionId || draggedSectionId === section.id) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        setDropTargetSectionId(section.id);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const sourceId = event.dataTransfer.getData("text/plain") || draggedSectionId;
                        if (sourceId) moveSectionTo(sourceId, section.id);
                        setDraggedSectionId(null);
                        setDropTargetSectionId(null);
                      }}
                      className={`grid gap-3 rounded-lg border bg-night p-3 transition-colors sm:grid-cols-[auto_1fr_auto_auto] sm:items-center ${dropTargetSectionId === section.id ? "border-clix bg-panel" : "border-line"} ${draggedSectionId === section.id ? "opacity-50" : ""}`}
                    >
                      <span
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", section.id);
                          setDraggedSectionId(section.id);
                        }}
                        onDragEnd={() => {
                          setDraggedSectionId(null);
                          setDropTargetSectionId(null);
                        }}
                        title="Drag to reorder"
                        className="flex min-h-11 w-11 cursor-grab touch-none items-center justify-center rounded-lg text-xl text-mist active:cursor-grabbing"
                      >
                        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden="true"><circle cx="6" cy="4" r="1.5" /><circle cx="14" cy="4" r="1.5" /><circle cx="6" cy="10" r="1.5" /><circle cx="14" cy="10" r="1.5" /><circle cx="6" cy="16" r="1.5" /><circle cx="14" cy="16" r="1.5" /></svg>
                        <span className="sr-only">Drag handle for {title}</span>
                      </span>
                      <span><span className="block font-semibold">{title}</span><span className="text-xs text-mist">{section.kind === "genres" ? "TMDb movie genre shortcuts" : section.kind === "collection" ? collection?.homeStyle === "tile" ? "Collection thumbnails, left to right" : "Collection banner" : section.kind === "collection-group" ? `${group?.collectionIds.length ?? 0} collections, scrolling row` : "TMDb catalog data"}</span></span>
                      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={section.visible && (section.kind !== "collection" || collection?.showOnHome !== false)} onChange={(event) => updateContent({
                        ...content,
                        homeSections: content.homeSections.map((item) => item.id === section.id ? { ...item, visible: event.target.checked } : item),
                        collections: section.kind === "collection" ? content.collections.map((item) => item.id === section.collectionId ? { ...item, showOnHome: event.target.checked } : item) : content.collections,
                      })} className="h-5 w-5 accent-clix" />Show</label>
                      <span className="flex gap-1"><button type="button" aria-label={`Move ${title} up`} disabled={index === 0} onClick={() => moveSection(index, -1)} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">↑</button><button type="button" aria-label={`Move ${title} down`} disabled={index === content.homeSections.length - 1} onClick={() => moveSection(index, 1)} className="icon-btn rounded-lg disabled:cursor-not-allowed disabled:opacity-40">↓</button></span>
                    </li>;
                  })}
                </ol>
                <div className="mt-5 border-t border-line pt-4">
                  <h3 className="font-semibold">Add catalog section</h3>
                  <div className="mt-3 flex flex-wrap gap-2">{CATALOG_SECTIONS.filter((catalog) => !content.homeSections.some((section) => section.key === catalog.key)).map((catalog) => <button key={catalog.key} type="button" onClick={() => updateContent({ ...content, homeSections: [...content.homeSections, { id: newId(), kind: "catalog", key: catalog.key, visible: true }] })} className="btn-secondary">{catalog.title}</button>)}</div>
                </div>
                <div className="mt-5 border-t border-line pt-4">
                  <h3 className="font-semibold">Add collections to home</h3>
                  <p className="mt-1 text-xs text-mist">Collections without their own section or group.</p>
                  {collectionsWithoutHome.length === 0
                    ? <p className="mt-3 text-sm text-mist">All collections are already shown on the home page.</p>
                    : <div className="mt-3 flex flex-wrap gap-2">{collectionsWithoutHome.map((collection) => <button key={collection.id} type="button" onClick={() => updateContent({ ...content, homeSections: [...content.homeSections, { id: newId(), kind: "collection", collectionId: collection.id, title: collection.title, visible: true }] })} className="btn-secondary">{collection.title || "Untitled"}</button>)}</div>}
                </div>
              </Panel>
              <Panel>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold">Collection row groups</h2>
                    <p className="mt-1 text-sm text-mist">Combine thumbnail collections in a scrolling row. Each group appears as one section that can be reordered above.</p>
                    <p className="mt-1 text-xs text-mist">Collections in a group no longer appear as individual sections.</p>
                  </div>
                  <button type="button" onClick={addCollectionGroup} className="btn-secondary">Create group</button>
                </div>
                {content.collectionGroups.length === 0
                  ? <p className="mt-5 rounded-lg border border-dashed border-lineStrong p-5 text-sm text-mist">No groups yet. Ungrouped thumbnail collections appear in a single "Featured collections" row.</p>
                  : <div className="mt-5 space-y-4">
                    {content.collectionGroups.map((group) => (
                      <CollectionGroupEditor
                        key={group.id}
                        group={group}
                        groups={content.collectionGroups}
                        collections={content.collections}
                        onChange={(next) => {
                          const added = next.collectionIds.filter((id) => !group.collectionIds.includes(id));
                          updateContent({
                            ...content,
                            collectionGroups: content.collectionGroups.map((item) => item.id === next.id ? next : item),
                            homeSections: content.homeSections
                              .filter((section) => !(section.kind === "collection" && section.collectionId && added.includes(section.collectionId)))
                              .map((section) => section.kind === "collection-group" && section.groupId === next.id ? { ...section, title: next.title } : section),
                          });
                        }}
                        onDelete={() => updateContent({
                          ...content,
                          collectionGroups: content.collectionGroups.filter((item) => item.id !== group.id),
                          homeSections: content.homeSections.filter((section) => !(section.kind === "collection-group" && section.groupId === group.id)),
                        })}
                      />
                    ))}
                  </div>}
              </Panel>
            </div>
          )}

          {activeTab === "spotlight-home" && (
            <div className="space-y-4">
              <Panel>
                <h2 className="font-display text-xl font-bold">Home spotlight</h2>
                <p className="mt-1 text-sm text-mist">Popular and trending modes use TMDb catalog results. Random mode shuffles trending titles. Manual mode uses your curated list.</p>
                <label className="mt-5 block max-w-md text-sm font-semibold">Spotlight mode
                  <select value={content.spotlight.mode} onChange={(event) => updateContent({ ...content, spotlight: { ...content.spotlight, mode: event.target.value as SpotlightMode } })} className="mt-2 min-h-12 w-full rounded-lg border border-lineStrong bg-night px-3">
                    <option value="trending">Trending</option><option value="popular">Popular</option><option value="random">Random from trending</option><option value="manual">Manual selection</option>
                  </select>
                </label>
                {content.spotlight.mode === "manual" && (
                  <div className="mt-6">
                    <h3 className="mb-3 font-semibold">Movies and TV series for the carousel, up to 10</h3>
                    <p className="mb-3 text-sm text-mist">Drag titles to reorder them, or use the arrow buttons.</p>
                    <div className="mb-4">
                      <SpotlightTitleList
                        items={content.spotlight.titleIds}
                        onChange={(titleIds) => updateContent({ ...content, spotlight: { ...content.spotlight, titleIds } })}
                      />
                    </div>
                    {content.spotlight.titleIds.length < 10
                      ? <SearchTitles type="multi" exclude={content.spotlight.titleIds.map((item) => item.id)} onAdd={(title) => updateContent({ ...content, spotlight: { ...content.spotlight, titleIds: [...content.spotlight.titleIds, title] } })} />
                      : <p className="text-sm text-mist">The spotlight has 10 titles. Remove one to add another.</p>}
                  </div>
                )}
              </Panel>
            </div>
          )}
          {activeTab === "spotlight-sports" && (
            <Panel>
              <h2 className="font-display text-xl font-bold">Sports spotlight</h2>
              <p className="mt-1 text-sm text-mist">Tambahkan sampai 5 slide. League menampilkan kompetisi, Live Events menampilkan pertandingan tertentu.</p>
              <div className="mt-5 space-y-5">
                {content.sportsSpotlight.map((item, index) => {
                  const update = (changes: Partial<typeof item>) => updateContent({
                    ...content,
                    sportsSpotlight: content.sportsSpotlight.map((slide) => slide.id === item.id ? { ...slide, ...changes } : slide),
                  });
                  const move = (direction: -1 | 1) => {
                    const nextIndex = index + direction;
                    if (nextIndex < 0 || nextIndex >= content.sportsSpotlight.length) return;
                    const sportsSpotlight = [...content.sportsSpotlight];
                    [sportsSpotlight[index], sportsSpotlight[nextIndex]] = [sportsSpotlight[nextIndex], sportsSpotlight[index]];
                    updateContent({ ...content, sportsSpotlight });
                  };
                  return <section key={item.id} className="rounded-panel border border-line p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-semibold">Slide {index + 1}</h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className="btn-secondary min-h-11 px-3 disabled:cursor-not-allowed disabled:opacity-50" aria-label={`Move slide ${index + 1} up`} disabled={index === 0} onClick={() => move(-1)}>↑ Move up</button>
                        <button type="button" className="btn-secondary min-h-11 px-3 disabled:cursor-not-allowed disabled:opacity-50" aria-label={`Move slide ${index + 1} down`} disabled={index === content.sportsSpotlight.length - 1} onClick={() => move(1)}>↓ Move down</button>
                        <button type="button" className="btn-quiet min-h-11 text-red-200" onClick={() => updateContent({ ...content, sportsSpotlight: content.sportsSpotlight.filter((slide) => slide.id !== item.id) })}>Remove</button>
                      </div>
                    </div>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <label className="grid gap-1.5 text-sm font-semibold">Kategori
                        <select value={item.type} onChange={(event) => update({ type: event.target.value as typeof item.type })} className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal">
                          <option value="league">League</option><option value="live-event">Live Events</option>
                        </select>
                      </label>
                      {item.type === "league" ? <label className="grid gap-1.5 text-sm font-semibold">League
                        <select value={item.leagueId} onChange={(event) => update({ leagueId: event.target.value })} className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal">
                          <option value="">Choose a league card</option>
                          {content.sportsLeagueSections.flatMap((group) => group.leagues).map((league) => <option key={league.id} value={league.id}>{league.title}</option>)}
                        </select>
                      </label> : <label className="grid gap-1.5 text-sm font-semibold">Judul event
                        <input value={item.title} maxLength={160} onChange={(event) => update({ title: event.target.value })} className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                      </label>}
                      {item.type === "league" && <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">League collection URL
                        <input type="text" required value={item.leagueUrl} onChange={(event) => update({ leagueUrl: event.target.value })} placeholder="/sports/league/premier-league" className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                      </label>}
                      {item.type === "league" && <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">League description
                        <textarea value={item.description} maxLength={1000} onChange={(event) => update({ description: event.target.value })} rows={3} placeholder="Short description shown in the spotlight" className="rounded-lg border border-lineStrong bg-night px-3 py-2 font-normal" />
                      </label>}
                      <label className="grid gap-1.5 text-sm font-semibold">Text above logo
                        <input value={item.eyebrow} maxLength={120} onChange={(event) => update({ eyebrow: event.target.value })} placeholder="Optional heading" className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                      </label>
                      <label className="grid gap-1.5 text-sm font-semibold">Text below logo
                        <input value={item.subtitle} maxLength={240} onChange={(event) => update({ subtitle: event.target.value })} placeholder="Optional subtitle" className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                      </label>
                      {item.type === "live-event" && <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Event ID
                        <input value={item.eventId} onChange={(event) => update({ eventId: event.target.value })} placeholder="ID pertandingan dari provider" className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                      </label>}
                      <ImageUploadField label="Desktop backdrop" value={item.desktopBackdropUrl} hint="Recommended: 1920 × 1080 px (16:9). JPG, PNG, or WebP, max 3 MB." onChange={(desktopBackdropUrl) => update({ desktopBackdropUrl })} />
                      <ImageUploadField label="Mobile backdrop" value={item.mobileBackdropUrl} hint="Recommended: 1080 × 1600 px (portrait 2:3). JPG, PNG, or WebP, max 3 MB." onChange={(mobileBackdropUrl) => update({ mobileBackdropUrl })} />
                      <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Trailer URL (optional)
                        <input type="url" value={item.trailerUrl ?? ""} onChange={(event) => update({ trailerUrl: event.target.value })} placeholder="https://example.com/trailer.mp4 or https://youtu.be/..." className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                        <span className="text-xs font-normal text-mist">Paste an HTTPS MP4, YouTube watch, youtu.be, Shorts, or embed URL. The Play trailer button appears only when this is set.</span>
                      </label>
                    </div>
                  </section>;
                })}
                {content.sportsSpotlight.length < 5 && <button type="button" className="btn-secondary" onClick={() => updateContent({ ...content, sportsSpotlight: [...content.sportsSpotlight, { id: newId(), type: "league", title: "", description: "", eyebrow: "", subtitle: "", leagueId: "", leagueUrl: "", eventId: "", desktopBackdropUrl: "", mobileBackdropUrl: "", trailerUrl: "" }] })}>Add spotlight</button>}
                {content.sportsSpotlight.length === 0 && <p className="text-sm text-mist">Belum ada slide spotlight.</p>}
              </div>
            </Panel>
          )}
          {activeTab === "sports-leagues" && (
            <div className="space-y-4">
              {content.sportsLeagueSections.map((group, sectionIndex) => {
                const updateGroup = (changes: Partial<SportsLeagueSection>) => updateContent({
                  ...content,
                  sportsLeagueSections: content.sportsLeagueSections.map((item) => item.id === group.id ? { ...item, ...changes } : item),
                });
                const moveSection = (direction: -1 | 1) => {
                  const nextIndex = sectionIndex + direction;
                  if (nextIndex < 0 || nextIndex >= content.sportsLeagueSections.length) return;
                  const sportsLeagueSections = [...content.sportsLeagueSections];
                  [sportsLeagueSections[sectionIndex], sportsLeagueSections[nextIndex]] = [sportsLeagueSections[nextIndex], sportsLeagueSections[sectionIndex]];
                  updateContent({ ...content, sportsLeagueSections });
                };
                return <Panel key={group.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <label className="grid flex-1 gap-1.5 text-sm font-semibold">Section name
                      <input value={group.title} onChange={(event) => updateGroup({ title: event.target.value })} className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="btn-secondary min-h-11 px-3 disabled:cursor-not-allowed disabled:opacity-50" aria-label={`Move section ${sectionIndex + 1} up`} disabled={sectionIndex === 0} onClick={() => moveSection(-1)}>↑ Move up</button>
                      <button type="button" className="btn-secondary min-h-11 px-3 disabled:cursor-not-allowed disabled:opacity-50" aria-label={`Move section ${sectionIndex + 1} down`} disabled={sectionIndex === content.sportsLeagueSections.length - 1} onClick={() => moveSection(1)}>↓ Move down</button>
                      <button type="button" className="btn-quiet min-h-11 text-red-200" onClick={() => updateContent({ ...content, sportsLeagueSections: content.sportsLeagueSections.filter((item) => item.id !== group.id), sportsSpotlight: content.sportsSpotlight.filter((slide) => !group.leagues.some((league) => league.id === slide.leagueId)) })}>Remove section</button>
                    </div>
                  </div>
                  <div className="mt-4 space-y-4">
                    {group.leagues.map((league, leagueIndex) => {
                      const updateLeague = (changes: Partial<typeof league>) => updateGroup({ leagues: group.leagues.map((item) => item.id === league.id ? { ...item, ...changes } : item) });
                      const moveLeague = (direction: -1 | 1) => {
                        const nextIndex = leagueIndex + direction;
                        if (nextIndex < 0 || nextIndex >= group.leagues.length) return;
                        const leagues = [...group.leagues];
                        [leagues[leagueIndex], leagues[nextIndex]] = [leagues[nextIndex], leagues[leagueIndex]];
                        updateGroup({ leagues });
                      };
                      return <div key={league.id} className="rounded-lg border border-line p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-semibold">{league.title || "League card"}</h3>
                          <div className="flex flex-wrap items-center gap-2">
                            <button type="button" className="btn-secondary min-h-11 px-3 disabled:cursor-not-allowed disabled:opacity-50" aria-label={`Move ${league.title || "league card"} up`} disabled={leagueIndex === 0} onClick={() => moveLeague(-1)}>↑ Move up</button>
                            <button type="button" className="btn-secondary min-h-11 px-3 disabled:cursor-not-allowed disabled:opacity-50" aria-label={`Move ${league.title || "league card"} down`} disabled={leagueIndex === group.leagues.length - 1} onClick={() => moveLeague(1)}>↓ Move down</button>
                            <button type="button" className="btn-quiet min-h-11 text-red-200" onClick={() => updateContent({ ...content, sportsLeagueSections: content.sportsLeagueSections.map((item) => item.id === group.id ? { ...item, leagues: item.leagues.filter((entry) => entry.id !== league.id) } : item), sportsSpotlight: content.sportsSpotlight.filter((slide) => slide.leagueId !== league.id) })}>Remove league</button>
                          </div>
                        </div>
                        <div className="mt-3 grid gap-4 sm:grid-cols-2">
                          <label className="grid gap-1.5 text-sm font-semibold">Card title
                            <input value={league.title} onChange={(event) => updateLeague({ title: event.target.value })} className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                          </label>
                          <label className="grid gap-1.5 text-sm font-semibold">Competition name in event data
                            <input value={league.competition} onChange={(event) => updateLeague({ competition: event.target.value })} className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                          </label>
                          <label className="grid gap-1.5 text-sm font-semibold">Page URL
                            <input value={league.slug} onChange={(event) => updateLeague({ slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                          </label>
                          <label className="grid gap-1.5 text-sm font-semibold">Region code
                            <input value={league.region} maxLength={16} placeholder="ID" onChange={(event) => updateLeague({ region: event.target.value })} className="min-h-11 rounded-lg border border-lineStrong bg-night px-3 font-normal" />
                          </label>
                          <ImageUploadField label="League page backdrop (2.85:1)" hint="Used behind the matches on the league page." previewWide value={league.backdropUrl} onChange={(backdropUrl) => updateLeague({ backdropUrl })} />
                          <ImageUploadField label="Card thumbnail backdrop (16:9)" hint="Used on the Sports competition card; falls back to the league page backdrop when empty." value={league.cardBackdropUrl} onChange={(cardBackdropUrl) => updateLeague({ cardBackdropUrl })} />
                          <ImageUploadField label="Mobile league backdrop (16:9)" hint="Optional. Used on mobile league pages and card thumbnails." value={league.mobileBackdropUrl} onChange={(mobileBackdropUrl) => updateLeague({ mobileBackdropUrl })} />
                          <ImageUploadField label="League logo" hint="Shown on the Sports competition card and Sports spotlight." value={league.logoUrl} onChange={(logoUrl) => updateLeague({ logoUrl })} />
                        </div>
                      </div>;
                    })}
                    <button type="button" className="btn-secondary" onClick={() => updateGroup({ leagues: [...group.leagues, { id: newId(), slug: `league-${newId().slice(0, 6)}`, title: "New league", competition: "", region: "", description: "", backdropUrl: "", mobileBackdropUrl: "", cardBackdropUrl: "", logoUrl: "" }] })}>Add league card</button>
                  </div>
                </Panel>;
              })}
              <button type="button" className="btn-secondary" onClick={() => updateContent({ ...content, sportsLeagueSections: [...content.sportsLeagueSections, { id: newId(), title: "Football League", leagues: [] }] })}>Add sports section</button>
              {content.sportsLeagueSections.length === 0 && <p className="text-sm text-mist">Belum ada section liga. Tambahkan section, lalu isi kartu liganya.</p>}
            </div>
          )}
          {(activeTab === "spotlight-movies" || activeTab === "spotlight-series") && (() => {
            const isMovieSpotlight = activeTab === "spotlight-movies";
            const key = isMovieSpotlight ? "catalogSpotlight" : "seriesSpotlight";
            const items = content[key] ?? [];
            const type = isMovieSpotlight ? "movie" : "tv";
            return <Panel>
              <h2 className="font-display text-xl font-bold">{pageTitles[activeTab].title}</h2>
              <p className="mt-1 text-sm text-mist">Choose and order up to 10 {isMovieSpotlight ? "movies" : "TV series"}. This list is separate from the other spotlights.</p>
              <div className="mt-5">
                <SpotlightTitleList items={items} onChange={(titleIds) => updateContent({ ...content, [key]: titleIds })} />
              </div>
              {items.length < 10
                ? <SearchTitles type={type} exclude={items.map((item) => item.id)} onAdd={(item) => updateContent({ ...content, [key]: [...items, item] })} />
                : <p className="mt-3 text-sm text-mist">The spotlight has 10 titles. Remove one to add another.</p>}
            </Panel>;
          })()}

          {activeTab === "collections" && (
            <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
              <Panel className="h-fit">
                <div className="flex items-center justify-between gap-2"><h2 className="font-display text-lg font-bold">Collections</h2><button type="button" aria-label="Create new collection" onClick={addCollection} className="icon-btn rounded-lg text-xl">+</button></div>
                {content.collections.length === 0 ? <p className="mt-4 text-sm text-mist">No curated collections yet.</p> : <ul className="mt-3 space-y-1">{content.collections.map((item) => <li key={item.id}><button type="button" onClick={() => setSelectedCollection(item.id)} aria-current={selected?.id === item.id ? "page" : undefined} className={`min-h-11 w-full rounded-lg px-3 text-left text-sm ${selected?.id === item.id ? "bg-haze font-semibold" : "text-mist hover:bg-night hover:text-paper"}`}>{item.title || "Untitled"}</button></li>)}</ul>}
                <button type="button" onClick={addCollection} className="btn-secondary mt-4 w-full">Create collection</button>
                <p className="mt-4 text-xs leading-relaxed text-mist">Thumbnail rows are managed under Home → Collection row groups.</p>
              </Panel>
              <Panel>
                {selected ? <CollectionEditor collection={selected} isInThumbnailGroup={groupedCollectionIds.has(selected.id)} onChange={(next) => updateContent({ ...content, collections: content.collections.map((item) => item.id === next.id ? next : item), homeSections: content.homeSections.map((section) => section.collectionId === next.id ? { ...section, title: next.title } : section) })} onDelete={() => {
                  updateContent({
                    ...content,
                    collections: content.collections.filter((item) => item.id !== selected.id),
                    homeSections: content.homeSections.filter((item) => item.collectionId !== selected.id),
                    collectionGroups: content.collectionGroups.map((group) => ({ ...group, collectionIds: group.collectionIds.filter((id) => id !== selected.id) })),
                  });
                  setSelectedCollection("");
                }} /> : <div className="py-12 text-center"><h2 className="font-display text-xl font-bold">Start your first collection</h2><p className="mt-2 text-sm text-mist">Choose titles, create a watch guide, and add editorial sections.</p><button type="button" onClick={addCollection} className="btn-primary mt-5">Create collection</button></div>}
              </Panel>
            </div>
          )}

          {activeTab === "profile-avatars" && <Suspense fallback={<p role="status" className="rounded-lg border border-line bg-panel p-5">Loading avatar manager…</p>}><ProfileAvatars /></Suspense>}

          {activeTab === "announcement" && <Panel>
            <h2 className="font-display text-xl font-bold">Home page message</h2>
            <p className="mt-1 text-sm text-mist">Use this for brief, relevant information. The message appears only after it is published.</p>
            <label className="mt-5 flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={content.announcement.enabled} onChange={(event) => updateContent({ ...content, announcement: { ...content.announcement, enabled: event.target.checked } })} className="h-5 w-5 accent-clix" />Enable announcement</label>
            <label htmlFor="announcement-text" className="mt-4 block text-sm font-semibold">Announcement text</label>
            <textarea id="announcement-text" value={content.announcement.text} maxLength={240} onChange={(event) => updateContent({ ...content, announcement: { ...content.announcement, text: event.target.value } })} rows={3} className="mt-2 w-full rounded-lg border border-lineStrong bg-night px-4 py-3" />
            <p className="mt-1 text-right text-xs text-mist">{content.announcement.text.length}/240 characters</p>
          </Panel>}

          {activeTab === "history" && <Panel>
            <h2 className="font-display text-xl font-bold">Saved versions</h2>
            <p className="mt-1 text-sm text-mist">Restoring a version replaces the draft. Publish again to make it visible to visitors.</p>
            {history.length === 0 ? <p className="mt-5 rounded-lg border border-dashed border-lineStrong p-5 text-sm text-mist">No saved changes yet.</p> : <ol className="mt-5 space-y-2">{history.map((entry, index) => <li key={`${entry.savedAt}-${index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-night p-3"><span><span className="block font-semibold">{entry.label}</span><time className="text-xs text-mist" dateTime={entry.savedAt}>{new Date(entry.savedAt).toLocaleString("en-US")}</time></span><button type="button" disabled={busy} onClick={() => {
              setBusy(true); setError("");
              void adminRequest<SiteContentEnvelope>("/api/admin/restore", { method: "POST", body: JSON.stringify({ index }) }).then((result) => { setContent(withCollectionGroups(result.draft)); setHistory(result.history); setDirty(false); setNotice("Version restored as a draft."); }).catch((reason: Error) => setError(reason.message)).finally(() => setBusy(false));
            }} className="btn-secondary disabled:opacity-50">Restore as draft</button></li>)}</ol>}
          </Panel>}

          <p className="mt-6 text-xs text-mist">Drafts are stored on the server. Use persistent storage to keep changes across deployments.</p>
        </main>
      </div>
    </div>
  );
}

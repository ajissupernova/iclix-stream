export interface WatchProgress {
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
  currentTime: number;
  duration: number;
  updatedAt: number;
}

const STORAGE_KEY = "iclix:watch-progress";

function read(): WatchProgress[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    const valid = value.filter((item): item is WatchProgress =>
      item && Number.isInteger(item.contentId) &&
      (item.type === "movie" || item.type === "series") &&
      typeof item.title === "string" &&
      (typeof item.posterPath === "string" || item.posterPath === null) &&
      typeof item.currentTime === "number" && Number.isFinite(item.currentTime) && item.currentTime >= 0 &&
      typeof item.duration === "number" && Number.isFinite(item.duration) &&
      item.duration > 0 &&
      typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt) &&
      (item.type === "movie" || (Number.isInteger(item.episodeId) &&
        Number.isInteger(item.seasonNumber) && Number.isInteger(item.episodeNumber))),
    );
    return [...new Map(valid.map((item) => [key(item), item])).values()];
  } catch {
    return [];
  }
}

function key(item: WatchProgress): string {
  return item.type === "movie"
    ? `movie:${item.contentId}`
    : `series:${item.contentId}:${item.episodeId}`;
}

function write(items: WatchProgress[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event("iclix:watch-progress"));
  } catch {
    // localStorage may be disabled or full; playback should continue regardless.
  }
}

export function getWatchProgress(): WatchProgress[] {
  return read().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function findWatchProgress(type: WatchProgress["type"], contentId: number, episodeId?: number) {
  return read().find((item) =>
    item.type === type && item.contentId === contentId &&
    (type === "movie" || item.episodeId === episodeId),
  );
}

export function saveWatchProgress(progress: WatchProgress): void {
  const items = read().filter((item) => key(item) !== key(progress));
  if (progress.type === "movie" && progress.duration > 0 && progress.currentTime / progress.duration >= 0.95) {
    write(items);
    return;
  }
  write([...items, progress]);
}

export function removeWatchProgress(type: WatchProgress["type"], contentId: number, episodeId?: number): void {
  write(read().filter((item) =>
    !(item.type === type && item.contentId === contentId &&
      (type === "movie" || item.episodeId === episodeId)),
  ));
}

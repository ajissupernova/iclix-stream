import { useMemo } from "react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import { api } from "../api/endpoints";
import { toMediaItem } from "../api/transform";
import type { MediaItem } from "../api/transform";
import { useLanguage } from "../context/Language";
import { useWatchlist, type WatchItem } from "../context/Watchlist";
import { useApi } from "../hooks/useApi";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import MediaCard from "../components/MediaCard";
import { GridSkeleton } from "../components/Skeleton";
import { listContainer, listItem } from "../utils/motion";

interface ResolvedEntry {
  watch: WatchItem;
  media: MediaItem | null;
}

interface MyListData {
  entries: ResolvedEntry[];
  missingCount: number;
}

export default function MyList() {
  const { items, toggle } = useWatchlist();
  const { lang } = useLanguage();
  useDocumentTitle("My List");

  const itemsKey = items.map((i) => `${i.mediaType}-${i.id}`).join(",");

  const state = useApi<MyListData>(
    async (signal) => {
      if (items.length === 0) return { ok: true, data: { entries: [], missingCount: 0 } };
      const results = await Promise.all(
        items.map((item) =>
          item.mediaType === "movie" ? api.movieDetail(item.id, signal) : api.tvDetail(item.id, signal),
        ),
      );
      const entries: ResolvedEntry[] = [];
      let failed = 0;
      results.forEach((result, index) => {
        const watch = items[index];
        if (result.ok) {
          entries.push({ watch, media: toMediaItem(result.data, watch.mediaType) });
        } else {
          if (result.code !== "NOT_FOUND") failed += 1;
          entries.push({ watch, media: null });
        }
      });
      if (failed > 0 && entries.every((e) => e.media === null)) {
        const firstError = results.find((r) => !r.ok);
        if (firstError && !firstError.ok) {
          return { ok: false, status: firstError.status, code: firstError.code, message: firstError.message };
        }
      }
      return { ok: true, data: { entries, missingCount: entries.filter((e) => e.media === null).length } };
    },
    [itemsKey, lang],
  );

  const entries = useMemo(() => state.data?.entries ?? [], [state.data]);
  const hasItems = items.length > 0;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-8 pt-[108px] sm:px-6 sm:pt-[132px]">
      <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
        My List
      </h1>

      {!hasItems && (
        <EmptyState
          title="Your list is empty"
          description="Press the add button on any card to keep it here. The list is stored on this device."
          action={
            <Link
              to="/catalog"
              className="btn-primary"
            >
              Browse movies
            </Link>
          }
        />
      )}

      {hasItems && state.loading && (
        <GridSkeleton count={Math.min(12, Math.max(4, items.length))} />
      )}

      {hasItems && !state.loading && state.error && (
        <div className="mt-6">
          <ErrorState
            message={state.error}
            code={state.code}
            onRetry={state.reload}
          />
        </div>
      )}

      {hasItems && !state.loading && !state.error && (
        <>
          <p className="mt-2 text-sm text-mist">
            {items.length} {items.length === 1 ? "title" : "titles"} saved on this device.
          </p>
          <motion.ul
            variants={listContainer}
            initial="hidden"
            animate="show"
            className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 xl:grid-cols-4"
          >
            {entries.map(({ watch, media }, index) => (
              <motion.li key={`${watch.mediaType}-${watch.id}`} variants={listItem} custom={index}>
                {media ? (
                  <MediaCard item={media} />
                ) : (
                  <div className="rounded-card border border-line bg-dusk p-4 text-center">
                    <p className="text-sm font-semibold text-paper">
                      Not available
                    </p>
                    <p className="mt-1 text-xs text-mist">
                      This title was removed or its ID is no longer valid.
                    </p>
                    <button
                      type="button"
                      onClick={() => toggle(watch)}
                      className="mt-3 min-h-11 w-full rounded-full border border-line text-xs font-semibold text-paper transition hover:border-lineStrong hover:bg-panel"
                    >
                      Remove from list
                    </button>
                  </div>
                )}
              </motion.li>
            ))}
          </motion.ul>
        </>
      )}
    </div>
  );
}

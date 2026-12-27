import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { profileStorageKey } from "../utils/profiles";

export interface WatchItem {
  id: number;
  mediaType: "movie" | "tv";
}

interface WatchlistValue {
  items: WatchItem[];
  has: (item: WatchItem) => boolean;
  toggle: (item: WatchItem) => void;
}

interface WatchlistItemActions {
  subscribe: (listener: () => void) => () => void;
  isSaved: (item: WatchItem) => boolean;
  toggle: (item: WatchItem) => void;
}

const WatchlistContext = createContext<WatchlistValue | null>(null);
const WatchlistActionsContext = createContext<WatchlistItemActions | null>(null);

function sameItem(a: WatchItem, b: WatchItem): boolean {
  return a.id === b.id && a.mediaType === b.mediaType;
}

function readStored(): WatchItem[] {
  try {
    const raw = localStorage.getItem(profileStorageKey("list"));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is WatchItem =>
        typeof v === "object" &&
        v !== null &&
        typeof (v as WatchItem).id === "number" &&
        ((v as WatchItem).mediaType === "movie" || (v as WatchItem).mediaType === "tv"),
    );
  } catch {
    return [];
  }
}

export function WatchlistProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<WatchItem[]>(readStored);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const listeners = useRef(new Set<() => void>());

  useEffect(() => {
    const changeProfile = () => setItems(readStored());
    window.addEventListener("iclix:profile-change", changeProfile);
    return () => window.removeEventListener("iclix:profile-change", changeProfile);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(profileStorageKey("list"), JSON.stringify(items));
    } catch {
      // Penyimpanan penuh atau diblokir: daftar tetap berfungsi selama sesi berjalan.
    }
  }, [items]);

  // Beri tahu tombol simpan setelah daftar berubah; hanya tombol yang statusnya
  // benar-benar berbeda yang dirender ulang lewat useSyncExternalStore.
  useEffect(() => {
    listeners.current.forEach((listener) => listener());
  }, [items]);

  const has = useCallback((item: WatchItem) => items.some((i) => sameItem(i, item)), [items]);

  const toggle = useCallback((item: WatchItem) => {
    setItems((prev) =>
      prev.some((i) => sameItem(i, item)) ? prev.filter((i) => !sameItem(i, item)) : [item, ...prev],
    );
  }, []);

  const subscribe = useCallback((listener: () => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const isSaved = useCallback((item: WatchItem) => itemsRef.current.some((i) => sameItem(i, item)), []);

  const value = useMemo(() => ({ items, has, toggle }), [items, has, toggle]);
  const actions = useMemo<WatchlistItemActions>(
    () => ({ subscribe, isSaved, toggle }),
    [subscribe, isSaved, toggle],
  );

  return (
    <WatchlistActionsContext.Provider value={actions}>
      <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>
    </WatchlistActionsContext.Provider>
  );
}

export function useWatchlist(): WatchlistValue {
  const ctx = useContext(WatchlistContext);
  if (!ctx) throw new Error("useWatchlist harus dipakai di dalam WatchlistProvider");
  return ctx;
}

export function useWatchlistItem(item: WatchItem): { saved: boolean; toggle: (item: WatchItem) => void } {
  const actions = useContext(WatchlistActionsContext);
  if (!actions) throw new Error("useWatchlistItem harus dipakai di dalam WatchlistProvider");
  const saved = useSyncExternalStore(actions.subscribe, () => actions.isSaved(item));
  return { saved, toggle: actions.toggle };
}

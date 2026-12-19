import { AnimatePresence, motion } from "motion/react";
import { useLanguage } from "../context/Language";
import { useToast } from "../context/Toast";
import { useWatchlist, type WatchItem } from "../context/Watchlist";
import { EASE_OUT } from "../utils/motion";

interface Props {
  item: WatchItem;
  /** Judul asli dari TMDb, untuk label aksesibel tombol. */
  title: string;
  /** "icon" untuk tombol bulat di kartu, "full" untuk tombol berteks. */
  variant?: "icon" | "full";
  iconStyle?: "plus" | "bookmark";
  className?: string;
}

function WatchlistGlyph({
  saved,
  iconStyle,
  className,
}: {
  saved: boolean;
  iconStyle: "plus" | "bookmark";
  className: string;
}) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.svg
        key={saved ? "saved" : "unsaved"}
        viewBox="0 0 24 24"
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        initial={{ scale: 0.5, opacity: 0, rotate: saved ? -25 : 25 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        exit={{ scale: 0.5, opacity: 0 }}
        transition={{ duration: 0.16, ease: EASE_OUT }}
      >
        {saved ? (
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        ) : iconStyle === "bookmark" ? (
          <path d="M6 4.5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1V21l-6-3.5L6 21z" />
        ) : (
          <path d="M12 5v14M5 12h14" />
        )}
      </motion.svg>
    </AnimatePresence>
  );
}

export default function WatchlistButton({ item, title, variant = "full", iconStyle = "plus", className = "" }: Props) {
  const { copy } = useLanguage();
  const { notify } = useToast();
  const { has, toggle } = useWatchlist();
  const saved = has(item);
  const label = saved ? copy.watchlist.removeLabel(title) : copy.watchlist.addLabel(title);
  const titleText = saved ? copy.watchlist.remove : copy.watchlist.add;

  const onClick = () => {
    notify(saved ? copy.watchlist.removed(title) : copy.watchlist.added(title));
    toggle(item);
  };

  if (variant === "icon") {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        aria-pressed={saved}
        aria-label={label}
        title={titleText}
        whileTap={{ scale: 0.92 }}
        className={`flex h-11 w-11 items-center justify-center rounded-full border transition-colors duration-150 ${
          saved
            ? "border-clix bg-clix text-paper hover:bg-clixDeep"
            : "border-line bg-night/80 text-paper hover:border-lineStrong hover:bg-panel"
        } ${className}`}
      >
        <WatchlistGlyph saved={saved} iconStyle={iconStyle} className="h-5 w-5" />
      </motion.button>
    );
  }

  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      whileTap={{ scale: 0.97 }}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition-colors duration-150 ${
        saved
          ? "border-clix bg-clix/15 text-paper hover:bg-clix/25"
          : "border-line bg-dusk text-paper hover:border-lineStrong hover:bg-panel"
      } ${className}`}
    >
      <WatchlistGlyph saved={saved} iconStyle="plus" className="h-4 w-4" />
      {saved ? copy.watchlist.saved : copy.watchlist.add}
    </motion.button>
  );
}

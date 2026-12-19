import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useLanguage } from "../context/Language";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { EASE_OUT } from "../utils/motion";

/** Muncul setelah pengguna melewati beberapa baris, untuk kembali ke atas dengan cepat. */
export default function ScrollTopButton() {
  const { copy } = useLanguage();
  const reducedMotion = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 700);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" })}
          aria-label={copy.common.scrollTop}
          initial={{ opacity: 0, scale: 0.8, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.8, y: 8 }}
          whileHover={{ y: -2, transition: { duration: 0.15, ease: EASE_OUT } }}
          whileTap={{ scale: 0.92 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="fixed bottom-24 right-5 z-40 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel/95 text-paper shadow-raise transition-colors hover:border-lineStrong hover:bg-dusk lg:bottom-5"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </motion.button>
      )}
    </AnimatePresence>
  );
}

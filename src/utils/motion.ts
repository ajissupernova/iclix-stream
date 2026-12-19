import type { Transition, Variants } from "motion/react";

export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Indikator pilihan aktif yang bergeser antar tab atau tautan navigasi. */
export const SPRING_PILL: Transition = { type: "spring", bounce: 0.15, duration: 0.4 };

export const listContainer: Variants = {
  hidden: {},
  show: {},
};

/** Item masuk berurutan dengan delay yang dibatasi agar daftar panjang tetap cepat. */
export const listItem: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: (index = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.26, ease: EASE_OUT, delay: Math.min(index, 6) * 0.03 },
  }),
};

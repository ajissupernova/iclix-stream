export interface CropPosition {
  x: number;
  y: number;
}

export interface ViewportSize {
  /** Lebar viewport untuk media query dan satuan vw. */
  width: number;
  /** Tinggi viewport untuk satuan svh. */
  height: number;
  /** Lebar area konten tanpa scrollbar, dipakai wadah selebar halaman. */
  contentWidth: number;
}

export function clampCrop(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value * 10) / 10));
}

export function formatAspectRatio(ratio: number): string {
  const format = (value: number) => value.toFixed(2).replace(/\.?0+$/, "");
  return ratio >= 1 ? `${format(ratio)}:1` : `1:${format(1 / ratio)}`;
}

/** Ikuti .spotlight-hero: 100svh dari 640px, dengan konten yang menjaga tinggi minimum 620-636px. */
export function spotlightDesktopAspect(viewport: ViewportSize): number {
  if (viewport.width < 640) return 1440 / 900;
  const contentMin = viewport.width >= 1024 ? 636 : 620;
  return viewport.contentWidth / Math.max(viewport.height, contentMin);
}

/** Ikuti .spotlight-hero di bawah 640px: tinggi minimum 560px; di desktop memakai frame ponsel 390px. */
export function spotlightMobileAspect(viewport: ViewportSize): number {
  const width = viewport.width < 640 ? viewport.contentWidth : 390;
  return width / 560;
}

/** Ikuti clamp min-height .collection-banner di Home. */
export function collectionBannerAspect(viewport: ViewportSize): number {
  const height = viewport.width >= 1024
    ? Math.min(440, Math.max(380, viewport.width * 0.31))
    : viewport.width >= 640
      ? Math.min(380, Math.max(320, viewport.width * 0.4))
      : Math.min(320, Math.max(260, viewport.width * 0.7));
  return viewport.contentWidth / height;
}

/** Ikuti header halaman koleksi: min-height 24rem di ponsel, 1.6:1 di sm, 2.4:1 di lg. */
export function collectionPageAspect(viewport: ViewportSize): number {
  if (viewport.width >= 1024) return 2.4;
  if (viewport.width >= 640) return 1.6;
  return viewport.contentWidth / 384;
}

/**
 * Geser posisi crop seperti menggeser gambar di dalam frame object-fit: cover.
 * Sumbu yang sedang terpotong bergerak 1:1 dengan kursor; sumbu tanpa overflow
 * tetap ikut tersimpan agar posisi siap untuk rasio layar lain.
 */
export function cropAfterDrag(
  start: CropPosition,
  dx: number,
  dy: number,
  frameWidth: number,
  frameHeight: number,
  imageRatio: number,
): CropPosition {
  if (frameWidth <= 0 || frameHeight <= 0 || imageRatio <= 0) return start;
  const frameRatio = frameWidth / frameHeight;
  const overflowX = frameWidth * Math.max(0, imageRatio / frameRatio - 1);
  const overflowY = frameHeight * Math.max(0, frameRatio / imageRatio - 1);
  const spanX = overflowX > frameWidth * 0.05 ? overflowX : frameWidth;
  const spanY = overflowY > frameHeight * 0.05 ? overflowY : frameHeight;
  return {
    x: clampCrop(start.x - (dx / spanX) * 100),
    y: clampCrop(start.y - (dy / spanY) * 100),
  };
}

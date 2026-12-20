import type { ImageAsset } from "../api/tmdbTypes";

/**
 * Logo judul di TMDb tercatat per bahasa. Versi Inggris paling sering tersedia dan
 * paling setia pada artwork rilis, jadi urutannya: Inggris, netral bahasa, lalu sisanya.
 */
export function pickTitleLogo(logos: ImageAsset[] | undefined): ImageAsset | null {
  const usable = (logos ?? []).filter((logo) => /\.(png|webp)$/i.test(logo.file_path));
  if (usable.length === 0) return null;

  const languageRank = (logo: ImageAsset) => (logo.iso_639_1 === "en" ? 0 : logo.iso_639_1 ? 2 : 1);
  return [...usable].sort(
    (a, b) => languageRank(a) - languageRank(b) || b.vote_average - a.vote_average,
  )[0];
}

/** Pilih backdrop yang rasionya paling dekat dengan target, dengan vote sebagai pemecah seri. */
export function pickBackdropPath(
  candidates: ImageAsset[] | undefined,
  targetRatio: number,
  excludedPath?: string | null,
): string | null {
  const available = candidates?.filter((image) => image.file_path !== excludedPath) ?? [];
  return available.reduce<ImageAsset | null>((best, image) => {
    const ratio = image.aspect_ratio || image.width / image.height;
    const score = Math.abs(Math.log(ratio / targetRatio)) - Math.min(image.vote_average, 10) * 0.002;
    if (!best) return image;
    const bestRatio = best.aspect_ratio || best.width / best.height;
    const bestScore = Math.abs(Math.log(bestRatio / targetRatio)) - Math.min(best.vote_average, 10) * 0.002;
    return score < bestScore ? image : best;
  }, null)?.file_path ?? null;
}

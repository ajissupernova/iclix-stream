/** Prefer TMDb's original title when its English translation differs. */
export function preferredTitle(
  display: string | null | undefined,
  original: string | null | undefined,
  originalLanguage: string | null | undefined,
): string {
  const current = (display ?? "").trim();
  const source = (original ?? "").trim();
  if (!current) return source;
  if (!source || source === current) return current;
  if ((originalLanguage ?? "").toLowerCase().startsWith("en")) return source;
  return current;
}

import type { ApiResult } from "../api/client";

export type TextLocale = "original" | "translated" | "english" | "empty";

export interface TextLocaleInfo {
  overview: TextLocale;
}

interface TextFields {
  overview: string;
  tagline: string;
  original_language?: string;
}

export interface LocalizedTextFields<T extends TextFields> {
  data: T;
  locale: TextLocaleInfo;
}

export async function localizeTextFields<T extends TextFields>(
  primary: T,
  english: () => Promise<ApiResult<T>>,
  _signal: AbortSignal,
): Promise<LocalizedTextFields<T>> {
  const fallback = !primary.overview.trim() || !primary.tagline.trim()
    ? await english()
    : null;
  const fallbackData = fallback?.ok ? fallback.data : null;
  const overview = primary.overview.trim() || fallbackData?.overview.trim() || "";
  const tagline = primary.tagline.trim() || fallbackData?.tagline.trim() || "";

  return {
    data: { ...primary, overview, tagline },
    locale: { overview: overview ? "english" : "empty" },
  };
}

export function formatDuration(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function formatYear(date: string | null | undefined): string {
  if (!date) return "";
  return date.slice(0, 4);
}

export function formatDate(date: string | null | undefined): string {
  if (!date) return "";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" });
}

export function formatVotes(count: number): string {
  return `${formatNumber(count)} ${count === 1 ? "vote" : "votes"}`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatMoney(value: number): string | null {
  if (!value || value <= 0) return null;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDepartment(value: string): string {
  return value;
}

export function formatJob(value: string): string {
  return value;
}

export function formatStatus(value: string): string {
  return value;
}

function displayNames(locale: string, type: "region" | "language"): Intl.DisplayNames | null {
  try {
    return new Intl.DisplayNames([locale], { type });
  } catch {
    return null;
  }
}

const REGIONS_EN = displayNames("en", "region");
const LANGUAGES_EN = displayNames("en", "language");

/** Nama negara dari kode ISO supaya tidak tertinggal dalam bahasa Inggris. */
export function formatCountry(isoCode: string, fallback: string): string {
  try {
    return REGIONS_EN?.of(isoCode) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Returns the English display name for an ISO language code. */
export function formatLanguage(isoCode: string): string {
  const code = isoCode.trim();
  if (!code) return "";
  try {
    return LANGUAGES_EN?.of(code) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

export function formatSeasonName(name: string): string {
  return name;
}

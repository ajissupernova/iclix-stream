interface Env {
  TMDB_API_KEY?: string;
  TMDB_READ_ACCESS_TOKEN?: string;
  GOOGLE_TRANSLATE_API_KEY?: string;
  ADMIN_SECRET?: string;
  CONTENT_STORE: KVNamespace;
  DB: D1Database;
}

interface Context {
  request: Request;
  env: Env;
  next(): Promise<Response>;
}

type Content = Record<string, any>;
type Store = { published: Content; draft: Content; history: Array<{ savedAt: string; label: string; content: Content }> };

const DEFAULT_CONTENT = {
  spotlight: { mode: "trending", titleIds: [] },
  sportsSpotlight: [],
  sportsLeagueSections: [],
  catalogSpotlight: [],
  seriesSpotlight: [],
  homeSections: [
    { id: "genres", kind: "genres", visible: true },
    ...["trending", "popular-movies", "top-rated", "now-playing", "upcoming", "popular-tv", "trending-tv", "top-rated-tv"]
      .map((key) => ({ id: key, kind: "catalog", key, visible: true })),
  ],
  collections: [],
  collectionGroups: [],
  announcement: { enabled: false, text: "" },
  updatedAt: null,
};
const SESSION_COOKIE = "iclix_admin";
const SESSION_MS = 12 * 60 * 60 * 1000;
const MAX_BODY = 4_400_000;
const MAX_UPLOAD = 3 * 1024 * 1024;
const TMDB_BASE = "https://api.themoviedb.org/3";
const ALLOWED_PATHS = [
  /^\/configuration$/,
  /^\/genre\/(movie|tv)\/list$/,
  /^\/trending\/(movie|tv|person|multi)\/(day|week)$/,
  /^\/(movie|tv)\/(popular|top_rated|upcoming|now_playing|airing_today|on_the_air)$/,
  /^\/(movie|tv)\/\d{1,10}$/,
  /^\/(movie|tv)\/\d{1,10}\/(credits|videos|similar|recommendations|keywords|release_dates|content_ratings|images)$/,
  /^\/tv\/\d{1,10}\/season\/\d{1,3}$/,
  /^\/person\/\d{1,10}$/,
  /^\/person\/\d{1,10}\/(movie_credits|tv_credits|combined_credits)$/,
  /^\/discover\/(movie|tv)$/,
  /^\/search\/(multi|movie|tv|person)$/,
];
const ALLOWED_PARAMS = new Set([
  "page", "query", "sort_by", "with_genres", "with_keywords", "without_original_language", "language",
  "append_to_response", "include_video", "vote_count.gte", "time_window", "year", "first_air_date_year",
  "include_video_language", "include_image_language",
]);
const ALLOWED_APPEND = new Set([
  "credits", "videos", "similar", "recommendations", "keywords", "release_dates", "content_ratings",
  "images", "movie_credits", "tv_credits", "external_ids",
]);
const LANGUAGE = new Set(["id-ID", "en-US"]);
const AVATAR_LIBRARY_KEY = "iclix/profile-avatars:v1";

function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers } });
}

async function readJson(request: Request, limit = MAX_BODY): Promise<unknown> {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > limit) throw new Error("BODY_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("BAD_BODY");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error("BODY_TOO_LARGE");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}
async function equal(left: string, right: string): Promise<boolean> {
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", encoder.encode(left)), crypto.subtle.digest("SHA-256", encoder.encode(right))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  return x.reduce((diff, byte, index) => diff | (byte ^ y[index]), 0) === 0;
}
async function clientKey(request: Request): Promise<string> {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(ip)));
}
async function isRateLimited(env: Env, request: Request, scope: string, limit: number, window: number): Promise<boolean> {
  const bucket = await clientKey(request);
  const now = Date.now();
  const [counter] = await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO rate_limits (id, count, reset_at) VALUES (?, 1, ?) " +
      "ON CONFLICT(id) DO UPDATE SET count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END, " +
      "reset_at = CASE WHEN reset_at <= ? THEN excluded.reset_at ELSE reset_at END RETURNING count",
    ).bind(`${scope}:${bucket}`, now + window, now, now),
    env.DB.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").bind(now),
  ]);
  return ((counter.results[0] as { count: number } | undefined)?.count ?? 0) > limit;
}

async function readStore(env: Env): Promise<{ store: Store; etag: string | null }> {
  const object = await env.CONTENT_STORE.getWithMetadata<{ revision: string }>("iclix/site-content.json");
  if (object.value === null) {
    const content = structuredClone(DEFAULT_CONTENT);
    return { store: { published: content, draft: structuredClone(content), history: [] }, etag: null };
  }
  const value = JSON.parse(object.value) as Partial<Store>;
  const published = normalize(value.published ?? structuredClone(DEFAULT_CONTENT));
  return {
    etag: object.metadata?.revision ?? null,
    store: {
      published,
      draft: normalize(value.draft ?? structuredClone(published)),
      history: Array.isArray(value.history) ? value.history.slice(0, 20).map((entry) => ({ ...entry, content: normalize(entry.content) })) : [],
    },
  };
}

function normalize(content: Content): Content {
  const homeSections = Array.isArray(content.homeSections) ? [...content.homeSections] : [];
  if (!homeSections.some((section: any) => section.kind === "genres")) homeSections.unshift({ id: "genres", kind: "genres", visible: true });
  return {
    ...content,
    sportsSpotlight: Array.isArray(content.sportsSpotlight) ? content.sportsSpotlight.slice(0, 5).map((slide: any) => ({
      id: typeof slide.id === "string" ? slide.id : crypto.randomUUID(),
      type: slide.type === "live-event" ? "live-event" : "league",
      title: typeof slide.title === "string" ? slide.title : "",
      description: typeof slide.description === "string" ? slide.description : "",
      eyebrow: typeof slide.eyebrow === "string" ? slide.eyebrow : "",
      subtitle: typeof slide.subtitle === "string" ? slide.subtitle : "",
      leagueId: typeof slide.leagueId === "string" ? slide.leagueId : "",
      leagueUrl: typeof slide.leagueUrl === "string" ? slide.leagueUrl : "",
      eventId: typeof slide.eventId === "string" ? slide.eventId : "",
      desktopBackdropUrl: typeof slide.desktopBackdropUrl === "string" ? slide.desktopBackdropUrl : typeof slide.backdropUrl === "string" ? slide.backdropUrl : "",
      mobileBackdropUrl: typeof slide.mobileBackdropUrl === "string" ? slide.mobileBackdropUrl : "",
      trailerUrl: typeof slide.trailerUrl === "string" ? slide.trailerUrl : "",
    })) : [],
    sportsLeagueSections: Array.isArray(content.sportsLeagueSections) ? content.sportsLeagueSections.map((section: any) => ({
      ...section,
      leagues: Array.isArray(section.leagues) ? section.leagues.map((league: any) => ({
        ...league,
        description: typeof league.description === "string" ? league.description : "",
        mobileBackdropUrl: typeof league.mobileBackdropUrl === "string" ? league.mobileBackdropUrl : "",
        cardBackdropUrl: typeof league.cardBackdropUrl === "string" ? league.cardBackdropUrl : "",
      })) : [],
    })) : [],
    catalogSpotlight: content.catalogSpotlight ?? [],
    seriesSpotlight: content.seriesSpotlight ?? [],
    homeSections,
    collectionGroups: (content.collectionGroups ?? []).map((group: any) => ({ ...group, collectionIds: Array.isArray(group.collectionIds) ? group.collectionIds : [] })),
    collections: (content.collections ?? []).map((entry: any) => ({
      ...entry,
      homeStyle: entry.homeStyle === "tile" ? "tile" : "banner",
      homeCrop: { x: Number.isFinite(entry.homeCrop?.x) ? Number(entry.homeCrop.x) : 50, y: Number.isFinite(entry.homeCrop?.y) ? Number(entry.homeCrop.y) : 50 },
      pageCrop: { x: Number.isFinite(entry.pageCrop?.x) ? Number(entry.pageCrop.x) : 50, y: Number.isFinite(entry.pageCrop?.y) ? Number(entry.pageCrop.y) : 50 },
    })),
  };
}

async function writeStore(env: Env, store: Store, etag: string | null): Promise<boolean> {
  const key = "iclix/site-content.json";
  const current = await env.CONTENT_STORE.getWithMetadata<{ revision: string }>(key);
  if ((current.metadata?.revision ?? null) !== etag) return false;
  await env.CONTENT_STORE.put(key, JSON.stringify(store), {
    metadata: { revision: crypto.randomUUID() },
  });
  return true;
}

function sessionValue(request: Request): string | null {
  const cookie = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  try { return cookie ? decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1)) : null; } catch { return null; }
}
async function hasSession(request: Request, secret: string): Promise<boolean> {
  const parts = sessionValue(request)?.split(".");
  if (!parts || parts.length !== 3 || !parts[0]) return false;
  const expires = Number(parts[1]);
  return Number.isSafeInteger(expires) && expires > Date.now() && equal(parts[2], await hmac(secret, `${parts[0]}.${expires}`));
}
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  try { return !origin || new URL(origin).host === new URL(request.url).host; } catch { return false; }
}
function cookie(request: Request, value: string): string {
  const secure = new URL(request.url).protocol === "https:";
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${secure ? "; Secure" : ""}`;
}

async function siteContent(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/api/profile-avatars" && ["GET", "HEAD"].includes(request.method)) {
    try {
      const collections = await env.CONTENT_STORE.get<AvatarCollection[]>(AVATAR_LIBRARY_KEY, "json") ?? [];
      const visible = collections.filter((item) => item.enabled).map((item) => ({
        ...item,
        avatars: item.avatars.filter((avatar) => avatar.enabled),
      }));
      const response = json({ collections: visible }, 200, { "cache-control": "public, max-age=60, s-maxage=60, stale-while-revalidate=120" });
      return request.method === "HEAD" ? new Response(null, response) : response;
    } catch {
      return json({ error: "Profile avatars are unavailable." }, 500);
    }
  }
  if (url.pathname === "/api/site-content" && ["GET", "HEAD"].includes(request.method)) {
    const { store } = await readStore(env);
    const response = json({ content: store.published }, 200, { "cache-control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" });
    return request.method === "HEAD" ? new Response(null, response) : response;
  }
  const image = url.pathname.match(/^\/media\/([a-f0-9]{32}\.(?:jpg|png|webp))$/);
  if (image && ["GET", "HEAD"].includes(request.method)) {
    const cache = caches.default;
    const hit = request.method === "GET" ? await cache.match(request) : null;
    if (hit) return hit;
    const object = await env.CONTENT_STORE.getWithMetadata<{ contentType?: string }>(`iclix/uploads/${image[1]}`, "arrayBuffer");
    if (!object.value) return new Response("Image not found.", { status: 404 });
    const headers = new Headers({
      "content-type": object.metadata?.contentType || (image[1].endsWith(".jpg") ? "image/jpeg" : `image/${image[1].split(".").pop()}`),
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    });
    const response = new Response(request.method === "HEAD" ? null : object.value, { headers });
    if (request.method === "GET") await cache.put(request, response.clone());
    return response;
  }
  if (!url.pathname.startsWith("/api/admin")) return new Response(null, { status: 404 });

  const secret = env.ADMIN_SECRET?.trim() || "";
  if (url.pathname === "/api/admin/status" && request.method === "GET") {
    return json({ configured: secret.length >= 16, authenticated: secret.length >= 16 && await hasSession(request, secret) });
  }
  if (secret.length < 16) return json({ error: "Admin is not configured. Set an ADMIN_SECRET with at least 16 characters." }, 503);
  if (!sameOrigin(request)) return json({ error: "Request origin is not allowed." }, 403);
  if (url.pathname === "/api/admin/unlock" && request.method === "POST") {
    if (await isRateLimited(env, request, "admin", 10, 15 * 60_000)) return json({ error: "Too many login attempts. Try again later." }, 429);
    let body: any;
    try { body = await readJson(request, 16 * 1024); } catch { return json({ error: "Invalid request." }, 400); }
    if (!await equal(String(body?.secret ?? ""), secret)) return json({ error: "The admin key is incorrect." }, 401);
    const session = `${crypto.randomUUID().replaceAll("-", "")}.${Date.now() + SESSION_MS}`;
    return json({ authenticated: true }, 200, { "set-cookie": cookie(request, `${session}.${await hmac(secret, session)}`) });
  }
  if (url.pathname === "/api/admin/lock" && request.method === "POST") {
    const secure = new URL(request.url).protocol === "https:";
    return json({ locked: true }, 200, { "set-cookie": `${SESSION_COOKIE}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}` });
  }
  if (!await hasSession(request, secret)) return json({ error: "The admin session is inactive." }, 401);

  if (url.pathname === "/api/admin/upload" && request.method === "POST") {
    try {
      const body = await readJson(request, MAX_UPLOAD * 4 / 3 + 2048) as { dataUrl?: unknown };
      const match = String(body?.dataUrl ?? "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
      if (!match) return json({ error: "Choose a JPG, PNG, or WebP image." }, 400);
      let bytes: Uint8Array;
      try { bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0)); } catch { return json({ error: "The image data is invalid." }, 400); }
      if (!bytes.length || bytes.length > MAX_UPLOAD) return json({ error: "Images must be 3 MB or smaller." }, 413);
      const valid = match[1] === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : match[1] === "image/png" ? [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)
          : new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
      if (!valid) return json({ error: "The file contents do not match an image format." }, 400);
      const extension = match[1] === "image/jpeg" ? "jpg" : match[1].slice(6);
      const name = `${crypto.randomUUID().replaceAll("-", "")}.${extension}`;
       await env.CONTENT_STORE.put(`iclix/uploads/${name}`, bytes, {
         metadata: { contentType: match[1] },
       });
      return json({ url: `/media/${name}` }, 201);
    } catch (error) {
      return json({ error: error instanceof Error && error.message === "BODY_TOO_LARGE" ? "Images must be 3 MB or smaller." : "Image upload failed. Check the CONTENT_STORE KV binding." }, error instanceof Error && error.message === "BODY_TOO_LARGE" ? 413 : 500);
    }
  }
  if (url.pathname === "/api/admin/profile-avatars" && request.method === "GET") {
    const collections = await env.CONTENT_STORE.get<AvatarCollection[]>(AVATAR_LIBRARY_KEY, "json") ?? [];
    return json({ collections });
  }
  if (url.pathname === "/api/admin/profile-avatars" && request.method === "PUT") {
    try {
      const body = await readJson(request, 1_000_000) as { collections?: unknown };
      if (!validAvatarCollections(body?.collections)) return json({ error: "Invalid profile avatar data." }, 400);
      await env.CONTENT_STORE.put(AVATAR_LIBRARY_KEY, JSON.stringify(body.collections));
      return json({ collections: body.collections });
    } catch (error) {
      return json({ error: error instanceof Error && error.message === "BODY_TOO_LARGE" ? "Avatar library is too large to save." : "Could not save the avatar library." }, error instanceof Error && error.message === "BODY_TOO_LARGE" ? 413 : 500);
    }
  }
  if (url.pathname === "/api/admin/content" && request.method === "GET") {
    const { store } = await readStore(env);
    return json({ ...store, history: store.history.map(({ savedAt, label }) => ({ savedAt, label })), configured: true });
  }
  if (url.pathname === "/api/admin/content" && request.method === "PUT") {
    try {
      const body = await readJson(request) as { content?: Content; publish?: boolean };
      if (!validContent(body?.content)) return json({ error: "Invalid content structure." }, 400);
      const { store, etag } = await readStore(env);
      const content = body.content;
      content.updatedAt = new Date().toISOString();
      store.draft = content;
      store.history.unshift({ savedAt: content.updatedAt, label: body.publish ? "Perubahan diterbitkan" : "Draft disimpan", content: structuredClone(content) });
      store.history = store.history.slice(0, 20);
      if (body.publish) store.published = structuredClone(content);
      if (!await writeStore(env, store, etag)) return json({ error: "Content changed in another session. Reload before saving again." }, 409);
      return json({ ...store, history: store.history.map(({ savedAt, label }) => ({ savedAt, label })) });
    } catch (error) {
      return json({ error: error instanceof Error && error.message === "BODY_TOO_LARGE" ? "The data is too large to save." : "Could not save changes." }, error instanceof Error && error.message === "BODY_TOO_LARGE" ? 413 : 500);
    }
  }
  if (url.pathname === "/api/admin/restore" && request.method === "POST") {
    try {
      const body = await readJson(request, 16 * 1024) as { index?: unknown };
      const { store, etag } = await readStore(env);
      const entry = store.history[Number(body?.index)];
      if (!entry) return json({ error: "That version was not found." }, 404);
      store.draft = structuredClone(entry.content);
      store.draft.updatedAt = new Date().toISOString();
      store.history.unshift({ savedAt: store.draft.updatedAt, label: `Draft dipulihkan: ${entry.label}`, content: structuredClone(store.draft) });
      store.history = store.history.slice(0, 20);
      if (!await writeStore(env, store, etag)) return json({ error: "Content changed in another session. Reload before restoring again." }, 409);
      return json({ ...store, history: store.history.map(({ savedAt, label }) => ({ savedAt, label })) });
    } catch {
      return json({ error: "Could not restore that version." }, 500);
    }
  }
  return json({ error: "Admin endpoint not found." }, 404);
}

interface AvatarCollection {
  id: string;
  name: string;
  description: string;
  logoUrl: string;
  enabled: boolean;
  order: number;
  avatars: Array<{ id: string; name: string; imageUrl: string; enabled: boolean; order: number }>;
}

function validAvatarCollections(value: unknown): value is AvatarCollection[] {
  const validAsset = (url: unknown) => typeof url === "string" && (url === "" || /^\/media\/[a-f0-9]{32}\.(?:jpg|png|webp)$/.test(url));
  return Array.isArray(value) && value.length <= 100 && value.every((candidate: unknown) => {
    if (!candidate || typeof candidate !== "object") return false;
    const collection = candidate as Record<string, unknown>;
    const avatars = collection.avatars;
    return typeof collection.id === "string" && /^[\w-]{1,80}$/.test(collection.id) &&
      typeof collection.name === "string" && collection.name.trim().length > 0 && collection.name.length <= 80 &&
      typeof collection.description === "string" && collection.description.length <= 300 &&
      validAsset(collection.logoUrl) && typeof collection.enabled === "boolean" &&
      Number.isInteger(collection.order) && Array.isArray(avatars) && avatars.length <= 500 &&
      avatars.every((candidateAvatar: unknown) => {
        if (!candidateAvatar || typeof candidateAvatar !== "object") return false;
        const avatar = candidateAvatar as Record<string, unknown>;
        return typeof avatar.id === "string" && /^[\w-]{1,80}$/.test(avatar.id) &&
          typeof avatar.name === "string" && avatar.name.trim().length > 0 && avatar.name.length <= 80 &&
          validAsset(avatar.imageUrl) && avatar.imageUrl !== "" &&
          typeof avatar.enabled === "boolean" && Number.isInteger(avatar.order);
      });
  });
}

function validContent(value: unknown): value is Content {
  if (!value || typeof value !== "object") return false;
  const content = value as any;
  const validCrop = (crop: any) => crop === undefined ||
    (Number.isFinite(crop?.x) && crop.x >= 0 && crop.x <= 100 && Number.isFinite(crop?.y) && crop.y >= 0 && crop.y <= 100);
  const validTitle = (item: any) => item && typeof item === "object" &&
    Number.isSafeInteger(item.id) && item.id > 0 && ["movie", "tv"].includes(item.type) &&
    (item.watchOrder === undefined || typeof item.watchOrder === "string" && item.watchOrder.length <= 160) &&
    (item.label === undefined || typeof item.label === "string" && item.label.length <= 160) &&
    ["posterPath", "logoPath", "desktopBackdropPath", "mobileBackdropPath"].every((key) =>
      item[key] === undefined || typeof item[key] === "string" && item[key].length <= 200 && item[key].startsWith("/")) &&
    validCrop(item.desktopBackdropCrop) && validCrop(item.mobileBackdropCrop);
  const validTitles = (items: unknown, max: number) => Array.isArray(items) && items.length <= max && items.every(validTitle);
  const validUrl = (candidate: unknown) => {
    if (candidate === "") return true;
    if (typeof candidate !== "string" || candidate.length > 2048) return false;
    if (/^\/media\/[a-f0-9]{32}\.(?:jpg|png|webp)$/.test(candidate)) return true;
    try { return new URL(candidate).protocol === "https:"; } catch { return false; }
  };
  const validTrailerUrl = (candidate: unknown) => {
    if (candidate === "") return true;
    if (typeof candidate !== "string" || candidate.length > 2048) return false;
    try {
      const url = new URL(candidate);
      if (url.protocol !== "https:") return false;
      if (url.pathname.toLowerCase().endsWith(".mp4")) return true;
      if (url.hostname === "youtu.be") return /^[\w-]{11}$/.test(url.pathname.slice(1));
      if (!["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"].includes(url.hostname)) return false;
      const id = url.searchParams.get("v") ?? url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})$/)?.[1];
      return Boolean(id && /^[\w-]{11}$/.test(id));
    } catch {
      return false;
    }
  };
  const validDestination = (candidate: string) => {
    if (candidate === "" || /[\u0000-\u001f]/.test(candidate)) return candidate === "";
    if (candidate.startsWith("/") && !candidate.startsWith("//")) return true;
    try { return new URL(candidate).protocol === "https:"; } catch { return false; }
  };
  const catalogKeys = new Set(["trending", "popular-movies", "top-rated", "now-playing", "upcoming", "popular-tv", "trending-tv", "top-rated-tv"]);
  const collectionIds = new Set<string>();
  const slugs = new Set<string>();
  const validCollections = Array.isArray(content.collections) && content.collections.length <= 50 &&
    content.collections.every((item: any) => {
      if (!item || typeof item !== "object" || typeof item.id !== "string" || item.id.length > 100 || collectionIds.has(item.id) ||
        typeof item.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug) || slugs.has(item.slug) ||
        typeof item.title !== "string" || !item.title.trim() || item.title.length > 120 ||
      typeof item.description !== "string" || item.description.length > 2000 ||
        !["banner", "tile"].includes(item.homeStyle) || !item.homeCrop || !validCrop(item.homeCrop) ||
        !item.pageCrop || !validCrop(item.pageCrop) ||
        typeof item.showOnHome !== "boolean" || !validUrl(item.logoUrl) || !validUrl(item.backdropUrl) ||
        (item.pageBackdropUrl !== undefined && !validUrl(item.pageBackdropUrl)) ||
        !validTitles(item.titleIds, 500) || !Array.isArray(item.sections) || item.sections.length > 30) return false;
      collectionIds.add(item.id);
      slugs.add(item.slug);
      return item.sections.every((section: any) => section && typeof section.id === "string" && section.id.length <= 100 &&
        typeof section.title === "string" && section.title.length <= 120 &&
        ["text", "titles", "watch-order"].includes(section.kind) &&
        (section.description === undefined || typeof section.description === "string" && section.description.length <= 2000) &&
        (section.titleIds === undefined || validTitles(section.titleIds, 500)));
    });
  const groups = content.collectionGroups ?? [];
  const groupIds = new Set<string>();
  const validGroups = Array.isArray(groups) && groups.length <= 20 && groups.every((group: any) => {
    if (!group || typeof group.id !== "string" || group.id.length > 100 || groupIds.has(group.id) ||
      typeof group.title !== "string" || !group.title.trim() || group.title.length > 120 ||
      !Array.isArray(group.collectionIds) || group.collectionIds.length > 50 ||
      !group.collectionIds.every((id: unknown) => typeof id === "string" && collectionIds.has(id))) return false;
    groupIds.add(group.id);
    return true;
  });
  return Boolean(content.spotlight && ["popular", "trending", "random", "manual"].includes(content.spotlight.mode) &&
    Array.isArray(content.sportsSpotlight) && content.sportsSpotlight.length <= 5 && content.sportsSpotlight.every((slide: any) =>
      slide && typeof slide.id === "string" && slide.id.length <= 100 &&
      ["league", "live-event"].includes(slide.type) &&
      typeof slide.title === "string" && slide.title.length <= 160 &&
      typeof slide.description === "string" && slide.description.length <= 1000 &&
      typeof slide.eyebrow === "string" && slide.eyebrow.length <= 120 &&
      typeof slide.subtitle === "string" && slide.subtitle.length <= 240 &&
      typeof slide.leagueId === "string" && slide.leagueId.length <= 100 &&
      typeof slide.leagueUrl === "string" && slide.leagueUrl.length <= 2048 &&
      validDestination(slide.leagueUrl) &&
      typeof slide.eventId === "string" && slide.eventId.length <= 200 &&
       validUrl(slide.desktopBackdropUrl) && validUrl(slide.mobileBackdropUrl) && validTrailerUrl(slide.trailerUrl)) &&
    Array.isArray(content.sportsLeagueSections) && content.sportsLeagueSections.length <= 30 &&
    content.sportsLeagueSections.every((section: any) => section && typeof section.id === "string" && section.id.length <= 100 &&
      typeof section.title === "string" && section.title.trim() && section.title.length <= 120 &&
      Array.isArray(section.leagues) && section.leagues.length <= 100 &&
      section.leagues.every((league: any) => league && typeof league.id === "string" && league.id.length <= 100 &&
        typeof league.slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(league.slug) &&
        typeof league.title === "string" && league.title.trim() && league.title.length <= 120 &&
        typeof league.competition === "string" && league.competition.length <= 160 &&
        typeof league.description === "string" && league.description.length <= 1000 &&
        validUrl(league.logoUrl) && validUrl(league.backdropUrl) && validUrl(league.mobileBackdropUrl) && validUrl(league.cardBackdropUrl))) &&
    validTitles(content.spotlight.titleIds, 10) && validTitles(content.catalogSpotlight ?? [], 10) &&
    validTitles(content.seriesSpotlight ?? [], 10) && Array.isArray(content.homeSections) && content.homeSections.length <= 40 &&
    content.homeSections.every((section: any) => section && typeof section.id === "string" && section.id.length <= 100 &&
      (section.kind === "genres" || section.kind === "catalog" && catalogKeys.has(section.key) ||
        section.kind === "collection" && typeof section.collectionId === "string" ||
        section.kind === "collection-group" && typeof section.groupId === "string") &&
      typeof section.visible === "boolean" && (section.title === undefined || typeof section.title === "string" && section.title.length <= 120)) &&
    validCollections && validGroups && content.announcement && typeof content.announcement.enabled === "boolean" &&
    typeof content.announcement.text === "string" && content.announcement.text.length <= 240);
}

function hasNotPremiered(value: any, today = new Date().toISOString().slice(0, 10)): boolean {
  return ["coming soon", "upcoming", "planned"].includes(String(value.status || "").toLowerCase()) ||
    [value.release_date, value.first_air_date].some((date) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date > today);
}
function isIndonesianTitle(value: any): boolean {
  return value.original_language === "id" || Array.isArray(value.production_countries) &&
    value.production_countries.some((country: any) => country?.iso_3166_1 === "ID");
}
function isIndonesianPerson(value: any): boolean {
  return typeof value.place_of_birth === "string" && /\bIndonesia\b/i.test(value.place_of_birth);
}
function isTitle(value: any): boolean {
  return value.media_type === "movie" || value.media_type === "tv" ||
    "title" in value && "original_title" in value || "name" in value && "original_name" in value;
}
function hasForeignContribution(value: any): boolean {
  const groups = [value.known_for];
  for (const key of ["movie_credits", "tv_credits"]) {
    const credit = value[key];
    if (credit && typeof credit === "object") {
      if (Array.isArray(credit.cast)) groups.push(credit.cast);
      if (Array.isArray(credit.crew)) groups.push(credit.crew);
    }
  }
  return groups.some((group) => Array.isArray(group) && group.some((item) =>
    item && typeof item === "object" && isTitle(item) && !isIndonesianTitle(item)));
}
function withoutIndonesian(value: any): any {
  if (Array.isArray(value)) {
    return value.filter((item) => {
      if (!item || typeof item !== "object") return true;
      if (isTitle(item)) return !isIndonesianTitle(item);
      if (item.media_type === "person" && Array.isArray(item.known_for) && item.known_for.length &&
        item.known_for.every((credit: any) => credit && typeof credit === "object" && isTitle(credit) && isIndonesianTitle(credit))) return false;
      return !isIndonesianPerson(item) || hasForeignContribution(item);
    }).map(withoutIndonesian);
  }
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutIndonesian(item)]));
}
function withoutUnreleased(value: any): any {
  if (Array.isArray(value)) return value.filter((item) => !item || typeof item !== "object" || !hasNotPremiered(item)).map(withoutUnreleased);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutUnreleased(item)]));
}
function cacheTtl(path: string): number {
  if (path === "/configuration" || path.startsWith("/genre/")) return 86400;
  if (/^\/(search|discover|trending)\//.test(path) || /\/(popular|top_rated|upcoming|now_playing|airing_today|on_the_air)$/.test(path)) return 300;
  return 21600;
}
async function tmdb(request: Request, env: Env, waitUntil: (promise: Promise<unknown>) => void): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ ok: false, status: 405, code: "METHOD", message: "Use GET." }, 405);
  const url = new URL(request.url);
  const path = url.pathname.slice("/api/tmdb".length) || "/";
  if (!ALLOWED_PATHS.some((rule) => rule.test(path))) return json({ ok: false, status: 404, code: "NOT_ALLOWED", message: "This endpoint is not allowed." }, 404, { "cache-control": "no-store" });
  const params: Record<string, string> = {};
  for (const [key, raw] of url.searchParams) {
    if (!ALLOWED_PARAMS.has(key) || raw.length > 120 || (key === "query" ? /[\u0000-\u001f\u007f]/.test(raw) : !/^[a-zA-Z0-9_,.\-|]*$/.test(raw))) {
      return json({ ok: false, status: 400, code: "BAD_PARAM", message: `Parameter ${key} tidak valid.` }, 400, { "cache-control": "no-store" });
    }
    params[key] = raw;
  }
  if ((params.language && !LANGUAGE.has(params.language)) ||
    (params.page && (!/^\d{1,3}$/.test(params.page) || Number(params.page) < 1 || Number(params.page) > 500))) {
    return json({ ok: false, status: 400, code: "BAD_PARAM", message: "The request parameters are not valid." }, 400, { "cache-control": "no-store" });
  }
  if (params.append_to_response) params.append_to_response = params.append_to_response.split(",").filter((part) => ALLOWED_APPEND.has(part)).join(",");
  const apiKey = env.TMDB_API_KEY?.trim();
  const token = env.TMDB_READ_ACCESS_TOKEN?.trim();
  if (!apiKey && !token) return json({ ok: false, status: 503, code: "NO_KEY", message: "TMDb credentials are not configured." }, 503, { "cache-control": "no-store" });
  const ttl = cacheTtl(path);
  const cache = caches.default;
  const cacheKey = new Request(`https://iclix-cache.invalid${url.pathname}?${new URLSearchParams(params)}`);
  const cached = await cache.match(cacheKey);
  if (cached) {
    const isFresh = Date.now() < Number(cached.headers.get("x-iclix-fresh-until") || 0);
    if (!isFresh) waitUntil(refreshTmdbCache(cache, cacheKey, path, params, env, ttl));
    const headers = new Headers(cached.headers);
    headers.delete("x-iclix-fresh-until");
    headers.set("cache-control", isFresh
      ? `public, max-age=${Math.min(ttl, 300)}, stale-while-revalidate=600`
      : "public, max-age=60, stale-while-revalidate=600");
    return new Response(request.method === "HEAD" ? null : cached.body, { status: cached.status, headers });
  }
  return fetchTmdb(cache, cacheKey, path, params, env, ttl, request.method === "HEAD");
}

async function refreshTmdbCache(cache: Cache, cacheKey: Request, path: string, params: Record<string, string>, env: Env, ttl: number): Promise<void> {
  await fetchTmdb(cache, cacheKey, path, params, env, ttl, false);
}

async function fetchTmdb(cache: Cache, cacheKey: Request, path: string, params: Record<string, string>, env: Env, ttl: number, head: boolean): Promise<Response> {
  const apiKey = env.TMDB_API_KEY?.trim();
  const token = env.TMDB_READ_ACCESS_TOKEN?.trim();
  const target = new URL(TMDB_BASE + path);
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  target.searchParams.set("include_adult", "false");
  if (!target.searchParams.has("language")) target.searchParams.set("language", "id-ID");
  if (apiKey && !token) target.searchParams.set("api_key", apiKey);
  try {
    let response: Response | undefined;
    let data: any;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      response = await fetch(target, {
        headers: token ? { accept: "application/json", authorization: `Bearer ${token}` } : { accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      data = await response.json().catch(() => null);
      if (response.ok || response.status < 500 && response.status !== 429 || attempt === 1) break;
      if (response.status === 429) {
        const seconds = Math.min(Number(response.headers.get("retry-after")) || 1, 2);
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      }
    }
    if (!response) throw new Error("TMDb did not respond.");
    if (!response.ok) {
      const status = response.status === 401 ? 502 : response.status;
      return json({ ok: false, status: response.status, code: response.status === 401 ? "UNAUTHORIZED" : response.status === 429 ? "RATE_LIMIT" : `UPSTREAM_${response.status}`, message: data?.status_message || "The TMDb request failed." }, status, { "cache-control": "no-store" });
    }
    if (/^\/(movie|tv)\/\d{1,10}$/.test(path) && hasNotPremiered(data)) return json({ ok: false, status: 404, code: "NOT_FOUND", message: "The title has not been released." }, 404, { "cache-control": "no-store" });
    if (/^\/(movie|tv)\/\d{1,10}$/.test(path) && isIndonesianTitle(data)) return json({ ok: false, status: 404, code: "NOT_FOUND", message: "Movie not found." }, 404, { "cache-control": "no-store" });
    if (/^\/person\/\d{1,10}$/.test(path) && isIndonesianPerson(data) && !hasForeignContribution(data)) return json({ ok: false, status: 404, code: "NOT_FOUND", message: "Person not found." }, 404, { "cache-control": "no-store" });
    const cachedHeaders = {
      "cache-control": `public, max-age=${ttl + 7 * 86400}`,
      "x-iclix-fresh-until": String(Date.now() + ttl * 1000),
    };
    const cachedResponse = json({ ok: true, data: withoutUnreleased(withoutIndonesian(data)) }, 200, cachedHeaders);
    await cache.put(cacheKey, cachedResponse.clone());
    const responseHeaders = new Headers(cachedResponse.headers);
    responseHeaders.delete("x-iclix-fresh-until");
    responseHeaders.set("cache-control", `public, max-age=${Math.min(ttl, 300)}, stale-while-revalidate=600`);
    return new Response(head ? null : cachedResponse.body, { status: 200, headers: responseHeaders });
  } catch {
    return json({ ok: false, status: 503, code: "TIMEOUT", message: "The request failed or timed out." }, 503, { "cache-control": "no-store" });
  }
}

async function translate(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return json({ ok: false, code: "METHOD", message: "Use POST." }, 405);
  if (await isRateLimited(env, request, "translate", 60, 60_000)) return json({ ok: false, code: "RATE_LIMIT", message: "Too many translation requests." }, 429);
  let body: any;
  try { body = await readJson(request, 64 * 1024); } catch { return json({ ok: false, code: "BAD_BODY", message: "The request body is invalid." }, 400); }
  if (!Array.isArray(body?.texts) || !body.texts.length || body.texts.length > 20 ||
    !body.texts.every((text: unknown) => typeof text === "string" && text.trim().length > 0 && text.length <= 4000) ||
    body.texts.reduce((sum: number, text: string) => sum + text.length, 0) > 60_000) {
    return json({ ok: false, code: "BAD_BODY", message: "The text list is invalid." }, 400);
  }
  const unique = [...new Set(body.texts.map((text: string) => text.trim()))] as string[];
  const outputs = new Map<string, string>();
  let cursor = 0;
  const worker = async () => {
    while (cursor < unique.length) {
      const text = unique[cursor++];
      outputs.set(text, await translateOne(text, env));
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, unique.length) }, worker));
  const texts = body.texts.map((text: string) => outputs.get(text.trim()) ?? text);
  return json({ ok: true, data: { texts, translated: texts.map((text: string, index: number) => text !== body.texts[index].trim()) } }, 200, { "cache-control": "public, max-age=86400" });
}

async function translateOne(text: string, env: Env): Promise<string> {
    const key = `translation:${hex(await crypto.subtle.digest("SHA-256", encoder.encode(text)))}`;
    const hit = await env.CONTENT_STORE.getWithMetadata<{ savedAt: string }>(key);
    if (hit.value && Date.now() - Number(hit.metadata?.savedAt || 0) < 30 * 86400_000) return hit.value;
    const googleKey = env.GOOGLE_TRANSLATE_API_KEY?.trim();
    try {
      const target = new URL(googleKey ? "https://translation.googleapis.com/language/translate/v2" : "https://api.mymemory.translated.net/get");
      if (googleKey) {
        target.searchParams.set("key", googleKey);
        const response = await fetch(target, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: text, source: "en", target: "id", format: "text" }), signal: AbortSignal.timeout(8000) });
        const data: any = await response.json();
        const value = data.data?.translations?.[0]?.translatedText;
        if (!response.ok || typeof value !== "string" || !value.trim()) return hit.value ?? text;
        await env.CONTENT_STORE.put(key, value.trim(), { metadata: { savedAt: String(Date.now()) } });
        return value.trim();
      }
      const chunks: string[] = [];
      for (let start = 0; start < text.length;) {
        let end = Math.min(start + 450, text.length);
        const boundary = text.lastIndexOf(" ", end);
        if (end < text.length && boundary > start) end = boundary;
        chunks.push(text.slice(start, end).trim());
        start = end;
      }
      const translated = await Promise.all(chunks.map(async (chunk) => {
        const target = new URL("https://api.mymemory.translated.net/get");
        target.searchParams.set("q", chunk);
        target.searchParams.set("langpair", "en|id");
        const result = await fetch(target, { signal: AbortSignal.timeout(8000) });
        const value: any = await result.json();
        return value.responseStatus === 200 ? value.responseData?.translatedText : null;
      }));
      const value = translated.every((part) => typeof part === "string") ? translated.join(" ").trim() : "";
      if (!value || value === text) return hit.value ?? text;
      await env.CONTENT_STORE.put(key, value, { metadata: { savedAt: String(Date.now()) } });
      return value;
    } catch { return hit.value ?? text; }
}

async function sportsThumbnail(request: Request): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const path = new URL(request.url).searchParams.get("path") || "";
  if (!/^\/thumbnails\/[a-zA-Z0-9_-]{1,200}$/.test(path)) return new Response(null, { status: 400 });

  const cache = caches.default;
  const cacheKey = new Request(`https://iclix-cache.invalid${path}`);
  const cached = await cache.match(cacheKey);
  if (cached) return new Response(request.method === "HEAD" ? null : cached.body, cached);

  const response = await fetch(`https://streamfree.top${path}`, { signal: AbortSignal.timeout(8000) });
  const contentType = response.headers.get("content-type") || "";
  if (!response.ok || !/^image\/(?:jpeg|png|webp|gif)(?:;|$)/i.test(contentType)) {
    return new Response(null, { status: 502, headers: { "cache-control": "no-store" } });
  }
  const headers = new Headers({ "content-type": contentType, "cache-control": "public, max-age=3600" });
  const length = response.headers.get("content-length");
  if (length) headers.set("content-length", length);
  const result = new Response(request.method === "HEAD" ? null : response.body, { headers });
  if (request.method === "GET") await cache.put(cacheKey, result.clone());
  return result;
}

async function envResponse(request: Request, env: Env, waitUntil: (promise: Promise<unknown>) => void): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname.startsWith("/api/admin") || pathname === "/api/site-content" || pathname === "/api/profile-avatars" || pathname.startsWith("/media/")) return siteContent(request, env);
  if (pathname === "/api/sports-thumbnail") return sportsThumbnail(request);
  if (pathname === "/api/translate") return translate(request, env);
  if (pathname === "/api/tmdb" || pathname.startsWith("/api/tmdb/")) return tmdb(request, env, waitUntil);
  return new Response(null, { status: 404 });
}

export const onRequest = async ({ request, env, next, waitUntil }: Context & { waitUntil(promise: Promise<unknown>): void }): Promise<Response> => {
  const { pathname } = new URL(request.url);
  if (pathname.startsWith("/assets/") && /\.(?:js|css)$/.test(pathname)) {
    const response = await next();
    if (response.headers.get("content-type")?.includes("text/html")) {
      return new Response("Asset not found.", {
        status: 404,
        headers: {
          "cache-control": "no-store",
          "content-type": "text/plain; charset=utf-8",
          "x-content-type-options": "nosniff",
        },
      });
    }
    return response;
  }
  if (!pathname.startsWith("/api/") && !pathname.startsWith("/media/")) return next();
  try {
    const response = await envResponse(request, env, waitUntil);
    return response.status === 404 && !pathname.startsWith("/api/") && !pathname.startsWith("/media/") ? next() : response;
  } catch {
    return json({ error: "Internal server error." }, 500, { "cache-control": "no-store" });
  }
};

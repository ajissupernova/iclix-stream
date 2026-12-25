export interface Profile {
  id: string;
  name: string;
  avatarId: string;
  avatarUrl: string;
  background: string;
  createdAt: number;
  updatedAt: number;
}

export interface Avatar {
  id: string;
  name: string;
  imageUrl: string;
  enabled: boolean;
  order: number;
}

export interface AvatarCollection {
  id: string;
  name: string;
  description: string;
  logoUrl: string;
  enabled: boolean;
  order: number;
  avatars: Avatar[];
}

interface ProfileStore {
  version: 1;
  profiles: Profile[];
  activeId: string | null;
  migratedLegacy: boolean;
  defaultCreated: boolean;
}

const STORE_KEY = "iclix:profiles:v1";
const LEGACY_LIST_KEY = "iclix:daftar-saya:v2";
const LEGACY_PROGRESS_KEY = "iclix:watch-progress";
export const PROFILE_LIMIT = 5;

function emptyStore(): ProfileStore {
  return { version: 1, profiles: [], activeId: null, migratedLegacy: false, defaultCreated: false };
}

function persistStore(store: ProfileStore, notify = true): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(store));
  if (notify) window.dispatchEvent(new Event("iclix:profiles"));
}

export function readProfiles(): ProfileStore {
  try {
    const value = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as Partial<ProfileStore> | null;
    if (value?.version !== 1 || !Array.isArray(value.profiles)) return emptyStore();
    const profiles = value.profiles.filter((profile): profile is Profile =>
      profile && typeof profile.id === "string" && typeof profile.name === "string" &&
      typeof profile.avatarId === "string" && typeof profile.avatarUrl === "string" &&
      typeof profile.background === "string" && Number.isFinite(profile.createdAt) && Number.isFinite(profile.updatedAt),
    );
    return {
      version: 1,
      profiles,
      activeId: profiles.some((item) => item.id === value.activeId) ? value.activeId! : null,
      migratedLegacy: value.migratedLegacy === true,
      defaultCreated: value.defaultCreated === true,
    };
  } catch {
    return emptyStore();
  }
}

export function ensureDefaultProfile(): ProfileStore {
  const store = readProfiles();
  if (store.profiles.length > 0) {
    if (!store.defaultCreated) {
      const next = { ...store, defaultCreated: true };
      try { persistStore(next, false); } catch { /* storage may be unavailable; the current session still uses the existing profiles */ }
      return next;
    }
    return store;
  }
  if (store.defaultCreated) return store;
  const now = Date.now();
  const profile: Profile = {
    id: crypto.randomUUID(),
    name: "Profile 1",
    avatarId: "",
    avatarUrl: "",
    background: "#c82333",
    createdAt: now,
    updatedAt: now,
  };
  if (!store.migratedLegacy) migrateLegacyData(profile.id);
  const next: ProfileStore = { ...store, profiles: [profile], activeId: profile.id, migratedLegacy: true, defaultCreated: true };
  try { persistStore(next, false); } catch { /* storage may be unavailable; the default profile still works for this session */ }
  return next;
}

export function writeProfiles(store: ProfileStore): void {
  persistStore(store);
}

export function activeProfileId(): string | null {
  return readProfiles().activeId;
}

export function profileStorageKey(kind: "list" | "progress", id = activeProfileId()): string {
  return id ? `iclix:profile:${id}:${kind}:v1` : kind === "list" ? LEGACY_LIST_KEY : LEGACY_PROGRESS_KEY;
}

function migrateLegacyData(id: string): void {
  for (const [oldKey, kind] of [[LEGACY_LIST_KEY, "list"], [LEGACY_PROGRESS_KEY, "progress"]] as const) {
    const destination = profileStorageKey(kind, id);
    if (localStorage.getItem(destination) === null) {
      const legacy = localStorage.getItem(oldKey);
      if (legacy !== null) localStorage.setItem(destination, legacy);
    }
  }
}

export function createProfile(name: string, avatar?: Avatar, background = "#c82333"): Profile {
  const cleanName = name.trim();
  const store = readProfiles();
  if (!cleanName) throw new Error("Enter a profile name.");
  if (cleanName.length > 24) throw new Error("Profile names can be up to 24 characters.");
  if (store.profiles.length >= PROFILE_LIMIT) throw new Error(`You can have up to ${PROFILE_LIMIT} profiles.`);
  if (store.profiles.some((profile) => profile.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
    throw new Error("A profile with that name already exists.");
  }
  const now = Date.now();
  const profile: Profile = {
    id: crypto.randomUUID(),
    name: cleanName,
    avatarId: avatar?.id ?? "",
    avatarUrl: avatar?.imageUrl ?? "",
    background,
    createdAt: now,
    updatedAt: now,
  };
  if (!store.migratedLegacy) migrateLegacyData(profile.id);
  writeProfiles({ ...store, profiles: [...store.profiles, profile], activeId: store.activeId ?? profile.id, migratedLegacy: true, defaultCreated: true });
  return profile;
}

export function saveProfile(profile: Profile): void {
  const store = readProfiles();
  const name = profile.name.trim();
  if (!name || name.length > 24) throw new Error("Profile names must contain 1 to 24 characters.");
  if (store.profiles.some((item) => item.id !== profile.id && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new Error("A profile with that name already exists.");
  }
  writeProfiles({ ...store, profiles: store.profiles.map((item) => item.id === profile.id ? { ...profile, name, updatedAt: Date.now() } : item) });
}

export function activateProfile(id: string): void {
  const store = readProfiles();
  if (!store.profiles.some((profile) => profile.id === id)) throw new Error("That profile no longer exists.");
  writeProfiles({ ...store, activeId: id });
  window.dispatchEvent(new Event("iclix:profile-change"));
}

export function deleteProfile(id: string): void {
  const store = readProfiles();
  const profiles = store.profiles.filter((profile) => profile.id !== id);
  const activeId = store.activeId === id ? profiles[0]?.id ?? null : store.activeId;
  localStorage.removeItem(profileStorageKey("list", id));
  localStorage.removeItem(profileStorageKey("progress", id));
  // shortcut: keep uploaded avatar bytes after deletion so existing profile snapshots stay valid; add reference-counted cleanup when profiles move server-side.
  writeProfiles({ ...store, profiles, activeId });
  window.dispatchEvent(new Event("iclix:profile-change"));
}

export async function fetchAvatarLibrary(): Promise<AvatarCollection[]> {
  const response = await fetch("/api/profile-avatars");
  if (!response.ok) throw new Error("Could not load profile avatars.");
  const result = await response.json() as { collections?: AvatarCollection[] };
  return (result.collections ?? []).filter((collection) => collection.enabled)
    .map((collection) => ({ ...collection, avatars: collection.avatars.filter((avatar) => avatar.enabled).sort((a, b) => a.order - b.order) }))
    .filter((collection) => collection.avatars.length > 0)
    .sort((a, b) => a.order - b.order);
}

import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import MyListContent from "../components/MyListContent";
import ProfileAvatar from "../components/ProfileAvatar";
import {
  activateProfile,
  createProfile,
  deleteProfile,
  ensureDefaultProfile,
  fetchAvatarLibrary,
  PROFILE_LIMIT,
  readProfiles,
  saveProfile,
  type Avatar,
  type AvatarCollection,
  type Profile,
} from "../utils/profiles";

const backgrounds = [
  { name: "iClix red", value: "#c82333" },
  { name: "Forest", value: "linear-gradient(135deg, #24563e, #102d23)" },
  { name: "Sunset", value: "linear-gradient(135deg, #c82333, #f2a65a)" },
  { name: "Ocean", value: "linear-gradient(135deg, #176b87, #16324f)" },
  { name: "Plum", value: "linear-gradient(135deg, #7a315f, #351b3f)" },
  { name: "Gold", value: "linear-gradient(135deg, #b48628, #6d4516)" },
  { name: "Slate", value: "#404653" },
];

const DEFAULT_BACKGROUND = backgrounds[0].value;

interface CustomBackground {
  mode: "solid" | "gradient";
  from: string;
  to: string;
  angle: number;
}

function parseBackground(value: string): CustomBackground {
  const gradient = /^linear-gradient\((\d+)deg,\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)$/i.exec(value);
  if (gradient) return { mode: "gradient", angle: Number(gradient[1]), from: gradient[2], to: gradient[3] };
  if (/^#[0-9a-f]{6}$/i.test(value)) return { mode: "solid", from: value, to: "#351b3f", angle: 135 };
  return { mode: "solid", from: DEFAULT_BACKGROUND, to: "#351b3f", angle: 135 };
}

function backgroundCss(custom: CustomBackground): string {
  return custom.mode === "solid" ? custom.from : `linear-gradient(${custom.angle}deg, ${custom.from}, ${custom.to})`;
}

function CollectionLogo({ collection, size, alt = "" }: { collection: Pick<AvatarCollection, "name" | "logoUrl">; size: "nav" | "heading"; alt?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [collection.logoUrl]);
  if (!collection.logoUrl || failed) return null;
  const heading = size === "heading";
  return <img
    src={collection.logoUrl}
    alt={alt}
    width={heading ? 128 : 80}
    height={heading ? 64 : 40}
    loading="lazy"
    className={`${heading ? "h-8 max-w-36" : "h-5 max-w-24"} glass-soft w-auto shrink-0 rounded-md object-contain`}
    onError={() => setFailed(true)}
  />;
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

export default function Profiles() {
  const navigate = useNavigate();
  const location = useLocation();
  const managing = location.pathname === "/profiles/manage";
  const [store, setStore] = useState(ensureDefaultProfile);
  const [collections, setCollections] = useState<AvatarCollection[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState("");
  const [editing, setEditing] = useState<Profile | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [selectedAvatar, setSelectedAvatar] = useState<Avatar | undefined>();
  const [background, setBackground] = useState(DEFAULT_BACKGROUND);
  const [customBackground, setCustomBackground] = useState<CustomBackground>(() => parseBackground(DEFAULT_BACKGROUND));
  const [error, setError] = useState("");
  const isFirstRun = store.profiles.length === 0;
  const editorOpen = editing !== null || creating;
  useDocumentTitle(managing ? "Manage Profiles" : "Profiles");

  useEffect(() => {
    const sync = () => setStore(readProfiles());
    window.addEventListener("iclix:profiles", sync);
    void fetchAvatarLibrary().then(setCollections).catch((reason: Error) => setLibraryError(reason.message)).finally(() => setLibraryLoading(false));
    return () => window.removeEventListener("iclix:profiles", sync);
  }, []);

  const avatars = useMemo(() => collections.flatMap((collection) => collection.avatars), [collections]);
  const selected = store.profiles.find((profile) => profile.id === editing?.id);
  const activeProfile = store.profiles.find((profile) => profile.id === store.activeId);

  const selectBackground = (value: string) => {
    setBackground(value);
    setCustomBackground(parseBackground(value));
  };
  const updateCustomBackground = (next: CustomBackground) => {
    setCustomBackground(next);
    setBackground(backgroundCss(next));
  };
  const openEditor = (profile?: Profile) => {
    const current = profile ?? null;
    const initialBackground = current?.background ?? DEFAULT_BACKGROUND;
    setEditing(current);
    setCreating(!profile);
    setName(current?.name ?? "");
    setSelectedAvatar(avatars.find((avatar) => avatar.id === current?.avatarId));
    setBackground(initialBackground);
    setCustomBackground(parseBackground(initialBackground));
    setError("");
  };
  const closeEditor = () => {
    setEditing(null);
    setCreating(false);
    setError("");
  };
  const save = () => {
    setError("");
    try {
      if (editing) {
        saveProfile({ ...editing, name, avatarId: selectedAvatar?.id ?? editing.avatarId, avatarUrl: selectedAvatar?.imageUrl ?? editing.avatarUrl, background });
      } else {
        createProfile(name, selectedAvatar, background);
      }
      setStore(readProfiles());
      closeEditor();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this profile.");
    }
  };
  const chooseProfile = (profile: Profile) => {
    activateProfile(profile.id);
    const destination = (location.state as { from?: string } | null)?.from;
    navigate(destination && !destination.startsWith("/profiles") ? destination : "/", { replace: true });
  };
  const remove = () => {
    if (!editing || !window.confirm(`Delete the profile “${editing.name}”? Its My List and Continue Watching data will be removed from this browser.`)) return;
    deleteProfile(editing.id);
    setStore(readProfiles());
    closeEditor();
  };
  if (isFirstRun && !managing && !editorOpen) {
    return <section className="mx-auto max-w-5xl touch-manipulation px-4 pb-24 pt-10 text-center sm:px-6 sm:pt-32">
      <h1 className="font-display text-3xl font-bold sm:text-4xl">Who's Watching?</h1>
      <p className="mt-2 text-mist">Create a profile to start your iClix experience.</p>
      <button type="button" onClick={() => openEditor()} className="glass mt-8 grid min-h-44 w-44 place-items-center rounded-xl text-5xl text-paper transition hover:border-lineStrong hover:brightness-110" aria-label="Create your first profile">+</button>
      {libraryError && <p role="alert" className="mx-auto mt-5 max-w-xl text-red-200">{libraryError}</p>}
    </section>;
  }

  return (
    <section className="mx-auto max-w-6xl touch-manipulation px-4 pb-28 pt-10 sm:px-6 sm:pt-32">
      <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:text-left">
        <div>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">{managing ? "Manage Profiles" : "Who's Watching?"}</h1>
          <p className="mt-2 text-mist">{managing ? "Profiles and viewing data stay on this browser." : "Choose your profile to continue."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={managing ? "/profiles" : "/profiles/manage"} className="btn-secondary">{managing ? "Done" : "Manage profiles"}</Link>
        </div>
      </div>
      {managing && !editorOpen ? <div className="mt-8 flex flex-wrap justify-center gap-4">
        {store.profiles.map((profile) => <article key={profile.id} className={`glass w-[calc(50%-0.5rem)] rounded-xl p-4 sm:w-52 ${store.activeId === profile.id ? "!border-clix" : ""}`}>
          <div className="flex items-start justify-between gap-2">
            <ProfileAvatar profile={profile} size="small" />
            <button type="button" onClick={() => openEditor(profile)} aria-label={`Edit ${profile.name}`} title={`Edit ${profile.name}`} className="icon-btn h-11 w-11 shrink-0">
              <PencilIcon />
            </button>
          </div>
          <p className="mt-3 truncate font-semibold">{profile.name}</p>
          {store.activeId === profile.id && <p className="mt-1 text-xs text-mist">Active profile</p>}
          <button type="button" onClick={() => chooseProfile(profile)} className="btn-quiet mt-3 w-full">Switch to profile</button>
        </article>)}
        {store.profiles.length < PROFILE_LIMIT && <button type="button" onClick={() => openEditor()} className="glass grid min-h-48 w-[calc(50%-0.5rem)] place-items-center rounded-xl border-dashed border-lineStrong text-center transition hover:brightness-110 sm:w-52"><span><span className="block text-3xl" aria-hidden="true">+</span><span className="mt-2 block text-sm font-semibold">Add profile</span></span></button>}
      </div> : editorOpen ? (
        <div className="mt-8 space-y-7">
          <section aria-labelledby="profile-preview-heading" className="glass rounded-xl p-5">
            <h2 id="profile-preview-heading" className="font-display text-lg font-bold">Preview</h2>
            <div className="mt-4 grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
              <div className="flex justify-center">
                <ProfileAvatar profile={{ name: name || "?", avatarUrl: selectedAvatar?.imageUrl ?? editing?.avatarUrl ?? "", background }} />
              </div>
              <div className="min-w-0">
                <label className="block text-sm font-semibold">Profile name
                  <input autoFocus maxLength={24} value={name} onChange={(event) => setName(event.target.value)} className="glass-input mt-2 min-h-12 w-full rounded-lg border-lineStrong px-3 text-base text-paper" />
                </label>
                {error && <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={save} className="btn-primary">Save changes</button>
                  <button type="button" onClick={closeEditor} className="btn-secondary">Cancel</button>
                  {editing && <button type="button" onClick={remove} className="btn-quiet text-red-200">Delete profile</button>}
                </div>
                {!selected && <p className="mt-3 text-xs text-mist">Profiles and saved titles are stored on this browser only.</p>}
              </div>
            </div>
          </section>
          <section aria-labelledby="profile-avatar-heading">
            <h2 id="profile-avatar-heading" className="font-display text-lg font-bold">Avatar</h2>
            <div className="mt-3">
              {libraryLoading ? <p role="status" className="glass rounded-lg p-4">Loading avatar collections…</p> :
                libraryError ? <p role="alert" className="rounded-lg border border-red-300/40 bg-red-950/40 p-4 text-red-100">{libraryError}</p> :
                !collections.length ? <p className="glass rounded-lg p-4 text-mist">No avatar collections are available yet. A profile initial will be used until an avatar is added.</p> :
                <div className="space-y-6">
                  <nav aria-label="Avatar collections" className="flex gap-2 overflow-x-auto pb-1">
                    {collections.map((collection) => <a key={collection.id} href={`#collection-${collection.id}`} aria-label={collection.name} className="glass inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg px-3 text-mist hover:brightness-110 hover:text-paper">
                      <CollectionLogo collection={collection} size="nav" />
                    </a>)}
                  </nav>
                  {collections.map((collection) => <section key={collection.id} aria-labelledby={`collection-${collection.id}`} className="relative overflow-hidden rounded-xl border border-white/10 p-4" style={{ background }}>
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-night/75" />
                    <div className="relative">
                      <h3 id={`collection-${collection.id}`} className="flex items-center font-display text-lg font-bold">
                        <CollectionLogo collection={collection} size="heading" alt={collection.name} />
                      </h3>
                      {collection.description && <p className="mt-1 text-sm text-paper">{collection.description}</p>}
                      <div className="mt-3 flex gap-3 overflow-x-auto pb-3" aria-label={`${collection.name} avatars`}>
                        {collection.avatars.map((avatar) => <button key={avatar.id} type="button" onClick={() => setSelectedAvatar(avatar)} aria-pressed={selectedAvatar?.id === avatar.id} className={`glass group min-h-28 w-24 shrink-0 rounded-lg p-1 text-left transition ${selectedAvatar?.id === avatar.id ? "!border-clix" : "hover:border-lineStrong"}`}>
                          <img src={avatar.imageUrl} alt="" width="96" height="96" loading="lazy" className="aspect-square w-full rounded-md object-cover" />
                          <span className="mt-1 block truncate px-1 text-xs">{avatar.name}</span>
                        </button>)}
                      </div>
                    </div>
                  </section>)}
                </div>}
            </div>
          </section>
          <section aria-labelledby="profile-background-heading">
            <h2 id="profile-background-heading" className="font-display text-lg font-bold">Avatar background</h2>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {backgrounds.map((option) => <button key={option.name} type="button" aria-label={option.name} aria-pressed={background === option.value} onClick={() => selectBackground(option.value)} className={`h-12 w-12 rounded-lg border-2 transition ${background === option.value ? "border-paper" : "border-transparent hover:border-lineStrong"}`} style={{ background: option.value }} />)}
              <button type="button" onClick={() => selectBackground(DEFAULT_BACKGROUND)} className="btn-secondary">Reset</button>
            </div>
            <div className="mt-4 glass rounded-lg p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold">Custom</p>
                <div className="flex gap-2">
                  {(["solid", "gradient"] as const).map((mode) => <button key={mode} type="button" aria-pressed={customBackground.mode === mode} onClick={() => updateCustomBackground({ ...customBackground, mode })} className={`chip ${customBackground.mode === mode ? "chip-active" : "chip-idle"}`}>{mode === "solid" ? "Solid" : "Gradient"}</button>)}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-4">
                <label className="text-sm font-semibold">
                  {customBackground.mode === "solid" ? "Color" : "Start color"}
                  <input type="color" value={customBackground.from} onChange={(event) => updateCustomBackground({ ...customBackground, from: event.target.value })} className="glass-input mt-2 block h-11 w-16 cursor-pointer rounded-lg border-lineStrong p-1" />
                </label>
                {customBackground.mode === "gradient" && <>
                  <label className="text-sm font-semibold">
                    End color
                    <input type="color" value={customBackground.to} onChange={(event) => updateCustomBackground({ ...customBackground, to: event.target.value })} className="glass-input mt-2 block h-11 w-16 cursor-pointer rounded-lg border-lineStrong p-1" />
                  </label>
                  <label className="min-w-44 flex-1 text-sm font-semibold">
                    Angle
                    <span className="mt-2 flex items-center gap-3">
                      <input type="range" min={0} max={360} value={customBackground.angle} onChange={(event) => updateCustomBackground({ ...customBackground, angle: Number(event.target.value) })} className="min-h-11 flex-1 accent-clix" />
                      <span className="w-10 text-right tabular-nums text-mist">{customBackground.angle}°</span>
                    </span>
                  </label>
                </>}
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="mt-10 flex flex-wrap justify-center gap-x-4 gap-y-8">
          {store.profiles.map((profile) => <div key={profile.id} className="group relative w-[calc(50%-0.5rem)] max-w-48 text-center">
            <button type="button" onClick={() => chooseProfile(profile)} className="glass-soft mx-auto grid min-h-44 w-full place-items-center rounded-xl border-transparent p-2 transition hover:border-lineStrong hover:brightness-110 focus-visible:border-paper" aria-label={`Watch as ${profile.name}`}>
              <ProfileAvatar profile={profile} />
              <span className="mt-3 max-w-full truncate font-semibold text-mist group-hover:text-paper">{profile.name}</span>
            </button>
            <button type="button" onClick={() => openEditor(profile)} aria-label={`Edit ${profile.name}`} title={`Edit ${profile.name}`} className="glass absolute right-1 top-1 grid h-11 w-11 place-items-center rounded-lg text-paper hover:brightness-110">
              <PencilIcon />
            </button>
          </div>)}
        </div>
      )}
      {store.profiles.length >= PROFILE_LIMIT && !editorOpen && <p className="mt-5 text-sm text-mist">You’ve reached the profile limit of {PROFILE_LIMIT}.</p>}
      {!managing && !editorOpen && activeProfile && (
        <section aria-labelledby="profile-my-list-heading" className="mt-14 border-t border-line pt-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="profile-my-list-heading" className="font-display text-2xl font-bold">My List</h2>
              <p className="mt-1 text-sm text-mist">Titles saved by {activeProfile.name}.</p>
            </div>
            <Link to="/my-list" className="btn-secondary">Open full page</Link>
          </div>
          <MyListContent />
        </section>
      )}
    </section>
  );
}

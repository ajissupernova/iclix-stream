import { useEffect, useRef, useState } from "react";

interface Avatar {
  id: string;
  name: string;
  imageUrl: string;
  enabled: boolean;
  order: number;
}
interface Collection {
  id: string;
  name: string;
  description: string;
  logoUrl: string;
  enabled: boolean;
  order: number;
  avatars: Avatar[];
}

const id = () => crypto.randomUUID();
const field = "mt-1 min-h-11 w-full rounded-lg border border-lineStrong bg-night px-3 text-paper";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin", headers: { "content-type": "application/json", ...init?.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed.");
  return body as T;
}

function ImageCropper({ file, onCancel, onSave }: { file: File; onCancel: () => void; onSave: (data: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const next = new Image();
    next.onload = () => setImage(next);
    next.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (!image || !canvas.current) return;
    const ctx = canvas.current.getContext("2d");
    if (!ctx) return;
    const size = 320;
    const scale = Math.max(size / image.width, size / image.height) * zoom;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(image, (size - image.width * scale) / 2 + offset.x, (size - image.height * scale) / 2 + offset.y, image.width * scale, image.height * scale);
  }, [image, zoom, offset]);

  const save = () => {
    if (canvas.current) onSave(canvas.current.toDataURL("image/webp", 0.88));
  };

  return (
    <dialog ref={dialog} aria-labelledby="crop-title" onCancel={(event) => { event.preventDefault(); onCancel(); }} className="fixed inset-0 z-[80] m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-lg border-0 bg-transparent p-0 backdrop:bg-black/80">
      <section className="w-full max-w-lg rounded-xl border border-line bg-panel p-5">
        <h2 id="crop-title" className="font-display text-xl font-bold">Crop avatar</h2>
        <p className="mt-1 text-sm text-mist">Drag the image to position it. The square preview is what gets saved.</p>
        <canvas ref={canvas} width={320} height={320} aria-label="Square avatar crop preview" className="mx-auto mt-4 aspect-square w-full max-w-80 touch-none rounded-lg bg-night"
          onPointerDown={(event) => { drag.current = { x: event.clientX - offset.x, y: event.clientY - offset.y }; event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={(event) => { if (drag.current) setOffset({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y }); }}
          onPointerUp={() => { drag.current = null; }} />
        <label className="mt-4 block text-sm font-semibold">Zoom
          <input aria-label="Avatar crop zoom" type="range" min="1" max="3" step="0.01" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} className="mt-2 block min-h-11 w-full" />
        </label>
        <div className="mt-4 flex justify-end gap-3">
          <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
          <button type="button" disabled={!image} onClick={save} className="btn-primary disabled:opacity-50">Use crop</button>
        </div>
      </section>
    </dialog>
  );
}

export default function ProfileAvatars() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropTarget, setCropTarget] = useState<string | null>(null);
  const selectedCollection = collections.find((item) => item.id === selected) ?? collections[0];

  const refresh = async () => {
    const data = await request<{ collections: Collection[] }>("/api/admin/profile-avatars");
    setCollections(data.collections);
    setSelected((current) => data.collections.some((item) => item.id === current) ? current : data.collections[0]?.id ?? "");
  };
  useEffect(() => {
    void refresh().catch((reason: Error) => setError(reason.message)).finally(() => setLoading(false));
  }, []);

  const save = async (next: Collection[]) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await request<{ collections: Collection[] }>("/api/admin/profile-avatars", { method: "PUT", body: JSON.stringify({ collections: next }) });
      setCollections(data.collections);
      setNotice("Profile avatar library saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save avatar library.");
    } finally {
      setBusy(false);
    }
  };
  const updateSelected = (next: Collection) => void save(collections.map((item) => item.id === next.id ? next : item));
  const upload = async (dataUrl: string, name: string, targetId: string | null = null) => {
    setBusy(true); setError("");
    try {
      const uploaded = await request<{ url: string }>("/api/admin/upload", { method: "POST", body: JSON.stringify({ dataUrl }) });
      if (!selectedCollection) return;
      const avatars = targetId
        ? selectedCollection.avatars.map((avatar) => avatar.id === targetId ? { ...avatar, imageUrl: uploaded.url } : avatar)
        : [...selectedCollection.avatars, { id: id(), name, imageUrl: uploaded.url, enabled: true, order: selectedCollection.avatars.length }];
      await save(collections.map((item) => item.id === selectedCollection.id ? { ...item, avatars } : item));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Avatar upload failed.");
    } finally {
      setBusy(false);
    }
  };
  const uploadLogo = async (file: File) => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read image."));
      reader.readAsDataURL(file);
    });
    const result = await request<{ url: string }>("/api/admin/upload", { method: "POST", body: JSON.stringify({ dataUrl }) });
    if (selectedCollection) updateSelected({ ...selectedCollection, logoUrl: result.url });
  };
  const addCollection = async () => {
    const name = window.prompt("Collection name")?.trim();
    if (!name) return;
    const collection: Collection = { id: id(), name, description: "", logoUrl: "", enabled: true, order: collections.length, avatars: [] };
    await save([...collections, collection]);
    setSelected(collection.id);
  };
  const deleteCollection = () => {
    if (!selectedCollection || !window.confirm(`Delete “${selectedCollection.name}” and its avatar entries? Existing profiles keep their selected image.`)) return;
    void save(collections.filter((item) => item.id !== selectedCollection.id));
  };
  const visibleAvatars = (selectedCollection?.avatars ?? []).filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));

  if (loading) return <p role="status" className="rounded-lg border border-line bg-panel p-5">Loading avatar collections…</p>;
  return (
    <section className="space-y-4" aria-label="Profile avatar collection manager">
      {error && <p role="alert" className="rounded-lg border border-red-300/40 bg-red-950/40 p-3 text-red-100">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-clix/40 bg-clix/10 p-3">{notice}</p>}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-4">
        <label className="min-w-52 flex-1 text-sm font-semibold">Collection
          <select className={field} value={selectedCollection?.id ?? ""} onChange={(event) => setSelected(event.target.value)}>
            {collections.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.avatars.length})</option>)}
          </select>
        </label>
        <button type="button" onClick={() => void addCollection()} className="btn-secondary mt-5">Add collection</button>
        {selectedCollection && <>
          <button type="button" aria-label="Move collection earlier" disabled={collections.indexOf(selectedCollection) === 0} onClick={() => { const index = collections.indexOf(selectedCollection); const next = [...collections]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; void save(next.map((item, order) => ({ ...item, order }))); }} className="btn-secondary mt-5 disabled:opacity-40">Move up</button>
          <button type="button" aria-label="Move collection later" disabled={collections.indexOf(selectedCollection) === collections.length - 1} onClick={() => { const index = collections.indexOf(selectedCollection); const next = [...collections]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; void save(next.map((item, order) => ({ ...item, order }))); }} className="btn-secondary mt-5 disabled:opacity-40">Move down</button>
        </>}
        {selectedCollection && <button type="button" onClick={deleteCollection} className="btn-quiet mt-5 text-red-200">Delete collection</button>}
      </div>
      {collections.length > 0 && <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {collections.map((collection) => <button key={collection.id} type="button" aria-pressed={selectedCollection?.id === collection.id} onClick={() => setSelected(collection.id)} className={`flex min-h-20 items-center gap-3 rounded-xl border p-3 text-left transition ${selectedCollection?.id === collection.id ? "border-clix bg-panel" : "border-line bg-night hover:bg-panel"}`}>
          <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-panel">
            {collection.logoUrl ? <img src={collection.logoUrl} alt="" width="48" height="48" className="h-full w-full object-contain" /> : <span aria-hidden="true" className="font-display text-lg font-bold">{collection.name.slice(0, 1)}</span>}
          </span>
          <span className="min-w-0"><span className="block truncate font-semibold">{collection.name}</span><span className="block text-xs text-mist">{collection.avatars.length} avatars · {collection.enabled ? "Visible" : "Hidden"}</span></span>
        </button>)}
      </div>}
      {!selectedCollection ? (
        <div className="rounded-xl border border-line bg-panel p-8 text-center">
          <p>No avatar collections yet.</p>
          <button type="button" onClick={() => void addCollection()} className="btn-primary mt-4">Create a collection</button>
        </div>
      ) : (
        <>
          <div className="grid gap-3 rounded-xl border border-line bg-panel p-4 md:grid-cols-2">
            <label className="text-sm font-semibold">Collection name
              <input className={field} value={selectedCollection.name} maxLength={80} onChange={(event) => setCollections((items) => items.map((item) => item.id === selectedCollection.id ? { ...item, name: event.target.value } : item))} onBlur={() => void save(collections)} />
            </label>
            <label className="text-sm font-semibold">Description
              <input className={field} value={selectedCollection.description} maxLength={300} onChange={(event) => setCollections((items) => items.map((item) => item.id === selectedCollection.id ? { ...item, description: event.target.value } : item))} onBlur={() => void save(collections)} />
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={selectedCollection.enabled} onChange={(event) => updateSelected({ ...selectedCollection, enabled: event.target.checked })} />Visible to viewers</label>
            <label className="text-sm font-semibold">Collection logo (PNG, JPG, or WebP)
              <input type="file" accept="image/png,image/jpeg,image/webp" className={`${field} py-1.5`} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadLogo(file).catch((reason: Error) => setError(reason.message)); }} />
            </label>
            {selectedCollection.logoUrl && <img src={selectedCollection.logoUrl} alt={`${selectedCollection.name} collection logo`} width="160" height="80" className="h-16 w-32 rounded bg-night object-contain" />}
          </div>
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-panel p-4">
            <label className="min-w-48 flex-1 text-sm font-semibold">Add avatar image
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className={`${field} py-1.5`} onChange={(event) => { const file = event.target.files?.[0]; if (file) setCropFile(file); event.target.value = ""; }} />
            </label>
            <label className="min-w-48 flex-1 text-sm font-semibold">Filter avatars
              <input className={field} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search names" />
            </label>
            {busy && <span role="status" className="text-sm text-mist">Saving…</span>}
          </div>
          {visibleAvatars.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {visibleAvatars.map((avatar, index) => <article key={avatar.id} className="rounded-xl border border-line bg-panel p-3">
              <img src={avatar.imageUrl} alt={avatar.name} width="320" height="320" loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
              <label className="mt-2 block text-xs font-semibold">Avatar name
                <input className={field} value={avatar.name} onChange={(event) => setCollections((items) => items.map((collection) => collection.id === selectedCollection.id ? { ...collection, avatars: collection.avatars.map((item) => item.id === avatar.id ? { ...item, name: event.target.value } : item) } : collection))} onBlur={() => void save(collections)} />
              </label>
              <label className="mt-2 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={avatar.enabled} onChange={(event) => updateSelected({ ...selectedCollection, avatars: selectedCollection.avatars.map((item) => item.id === avatar.id ? { ...item, enabled: event.target.checked } : item) })} />Enabled</label>
              <label className="block text-xs font-semibold">Collection
                <select className={field} value={selectedCollection.id} onChange={(event) => {
                  const destinationId = event.target.value;
                  if (destinationId === selectedCollection.id) return;
                  void save(collections.map((collection) => collection.id === selectedCollection.id
                    ? { ...collection, avatars: collection.avatars.filter((item) => item.id !== avatar.id) }
                    : collection.id === destinationId
                      ? { ...collection, avatars: [...collection.avatars, { ...avatar, order: collection.avatars.length }] }
                      : collection));
                }}>
                  {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
                </select>
              </label>
              <div className="flex gap-2">
                <button type="button" aria-label={`Move ${avatar.name} earlier`} disabled={index === 0} onClick={() => { const next = [...selectedCollection.avatars]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; updateSelected({ ...selectedCollection, avatars: next.map((item, order) => ({ ...item, order })) }); }} className="btn-secondary flex-1 disabled:opacity-40">Up</button>
                <button type="button" aria-label={`Move ${avatar.name} later`} disabled={index === selectedCollection.avatars.length - 1} onClick={() => { const next = [...selectedCollection.avatars]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; updateSelected({ ...selectedCollection, avatars: next.map((item, order) => ({ ...item, order })) }); }} className="btn-secondary flex-1 disabled:opacity-40">Down</button>
                <button type="button" onClick={() => { if (window.confirm(`Delete ${avatar.name}? Existing profiles retain their image.`)) updateSelected({ ...selectedCollection, avatars: selectedCollection.avatars.filter((item) => item.id !== avatar.id) }); }} className="btn-quiet text-red-200">Delete</button>
              </div>
              <label className="mt-2 block text-xs font-semibold">Change image
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className={`${field} py-1.5`} onChange={(event) => { const file = event.target.files?.[0]; if (file) { setCropTarget(avatar.id); setCropFile(file); } event.target.value = ""; }} />
              </label>
            </article>)}
          </div> : <p className="rounded-xl border border-line bg-panel p-8 text-center text-mist">No avatars match this collection and filter. Upload an image to add one.</p>}
        </>
      )}
      {cropFile && <ImageCropper file={cropFile} onCancel={() => { setCropFile(null); setCropTarget(null); }} onSave={(data) => { const name = cropFile.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Avatar"; const target = cropTarget; setCropFile(null); setCropTarget(null); void upload(data, name, target); }} />}
    </section>
  );
}

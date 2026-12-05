import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/endpoints";
import type { SiteContent, CuratedTitle } from "../api/siteConfig";
import { curatedCollectionTitles, DEFAULT_SITE_CONTENT } from "../api/siteConfig";
import type { MediaItem } from "../api/transform";
import MediaCard from "../components/MediaCard";
import { CollectionSkeleton } from "../components/Skeleton";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

interface CollectionState {
  content: SiteContent;
  titles: Map<string, MediaItem>;
  loading: boolean;
  error: string;
}

const keyFor = (item: CuratedTitle) => `${item.type}-${item.id}`;

export default function CollectionPage() {
  const { slug = "" } = useParams();
  const [state, setState] = useState<CollectionState>({
    content: DEFAULT_SITE_CONTENT,
    titles: new Map(),
    loading: true,
    error: "",
  });

  const load = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: "" }));
    try {
      const response = await fetch("/api/site-content");
      if (!response.ok) throw new Error("Could not load collection content.");
      const result = await response.json() as { content: SiteContent };
      const collection = result.content.collections.find((item) => item.slug === slug);
      if (!collection) {
        setState({ content: result.content, titles: new Map(), loading: false, error: "Collection not found." });
        return;
      }
      const unique = curatedCollectionTitles(collection);
      const results = await Promise.all(unique.map(async (item) => {
        if (item.type === "movie") {
          const response = await api.movieDetail(item.id);
          if (!response.ok) return null;
          return {
            key: keyFor(item),
            value: {
              id: response.data.id, mediaType: item.type, title: response.data.title,
              date: response.data.release_date, voteAverage: response.data.vote_average,
              voteCount: response.data.vote_count, posterPath: response.data.poster_path,
            } satisfies MediaItem,
          };
        }
        const response = await api.tvDetail(item.id);
        if (!response.ok) return null;
        return {
          key: keyFor(item),
          value: {
            id: response.data.id, mediaType: item.type, title: response.data.name,
            date: response.data.first_air_date, voteAverage: response.data.vote_average,
            voteCount: response.data.vote_count, posterPath: response.data.poster_path,
          } satisfies MediaItem,
        };
      }));
      setState({
        content: result.content,
        titles: new Map(results.filter((item): item is NonNullable<typeof item> => item !== null).map((item) => [item.key, item.value])),
        loading: false,
        error: "",
      });
    } catch (error) {
        setState((previous) => ({ ...previous, loading: false, error: error instanceof Error ? error.message : "Could not load collection." }));
    }
  }, [slug]);

  useEffect(() => { void load(); }, [load]);
  const collection = useMemo(() => state.content.collections.find((item) => item.slug === slug), [state.content, slug]);
  useDocumentTitle(collection?.title || "Collection");

  if (state.loading) return <CollectionSkeleton />;
  if (state.error || !collection) return <main className="mx-auto min-h-[60vh] max-w-3xl px-4 py-16 sm:px-6"><h1 className="font-display text-3xl font-bold">Collection unavailable</h1><p className="mt-3 text-mist">{state.error || "Collection not found."}</p><button type="button" onClick={() => void load()} className="btn-secondary mt-5">Try again</button><Link to="/" className="btn-quiet ml-2">Back to home</Link></main>;

  const displayTitles = (items: CuratedTitle[]) => items.flatMap((item) => {
    const media = state.titles.get(keyFor(item));
    return media ? [{ item, media }] : [];
  });
  const curatedTitles = curatedCollectionTitles(collection);
  const pageBackdropUrl = collection.pageBackdropUrl ?? collection.backdropUrl;

  return (
    <main>
      <header className="relative isolate flex min-h-[24rem] items-end overflow-hidden border-b border-line bg-dusk sm:aspect-[1.6/1] sm:min-h-0 lg:aspect-[2.4/1]">
        {pageBackdropUrl && <img src={pageBackdropUrl} alt="" width="1600" height="600" className="absolute inset-0 -z-10 h-full w-full object-cover" style={{ objectPosition: `${collection.pageCrop.x}% ${collection.pageCrop.y}%` }} />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-night/80 via-night/35 to-night/10" />
        <div className="absolute inset-y-0 left-0 -z-10 w-full bg-gradient-to-r from-night/25 via-transparent to-transparent" />
        <div className="mx-auto w-full max-w-7xl px-4 pb-7 pt-24 sm:px-6 sm:pb-14 sm:pt-20">
          <Link to="/" className="inline-flex min-h-11 items-center text-sm text-paper underline-offset-4 hover:underline">Home</Link>
          {collection.logoUrl ? <h1 className="mt-3 sm:mt-5"><img src={collection.logoUrl} alt={collection.title} width="500" height="160" className="max-h-[clamp(4.5rem,16vw,14rem)] max-w-[min(100%,38rem)] object-contain object-left" /></h1> : <h1 className="mt-3 max-w-4xl font-display text-3xl font-extrabold sm:mt-5 sm:text-6xl lg:text-7xl">{collection.title}</h1>}
          {collection.description && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-paper/90 sm:mt-4 sm:text-base">{collection.description}</p>}
          <p className="mt-3 text-sm text-paper/90 sm:mt-4">{curatedTitles.length} curated titles</p>
        </div>
      </header>

      {collection.titleIds.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-9 sm:px-6">
          <h2 className="font-display text-xl font-bold sm:text-2xl">Featured titles</h2>
          <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:mt-5 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 md:grid-cols-4 lg:grid-cols-6">
            {collection.titleIds.map((item) => {
              const media = state.titles.get(keyFor(item));
              return <li key={keyFor(item)}>
                {media ? <MediaCard item={media} showType /> : <div className="aspect-[2/3] rounded-card border border-line bg-dusk p-3 text-sm text-mist">{item.label || "Title could not be loaded."}</div>}
              </li>;
            })}
          </ul>
        </section>
      )}

      {collection.sections.map((section) => (
        <section key={section.id} className="border-t border-line/70 py-6 sm:py-8">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <h2 className="max-w-4xl font-display text-xl font-bold leading-snug sm:text-2xl">{section.title}</h2>
            {section.description && <p className="mt-3 max-w-3xl leading-relaxed text-mist">{section.description}</p>}
            {section.kind === "titles" && (section.titleIds?.length ?? 0) > 0 && <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:mt-5 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 md:grid-cols-4 lg:grid-cols-6">{displayTitles(section.titleIds ?? []).map(({ media, item }) => <li key={keyFor(item)}><MediaCard item={media} showType /></li>)}</ul>}
            {section.kind === "watch-order" && (section.titleIds?.length ?? 0) > 0 && (
              <ol className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:mt-5 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 md:grid-cols-4 lg:grid-cols-6">
                {(section.titleIds ?? []).map((item, index) => {
                  const media = state.titles.get(keyFor(item));
                  return (
                    <li key={keyFor(item)} className="relative pt-7 sm:pt-8">
                      <span aria-hidden="true" className="absolute left-0 top-0 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-clix/50 bg-night font-serif text-xs font-bold italic tabular-nums text-clixText sm:h-7 sm:w-7 sm:text-sm">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                {media ? <MediaCard item={media} showType /> : <div className="aspect-[2/3] rounded-card border border-line bg-dusk p-3 text-sm text-mist">{item.label || "Title could not be loaded."}</div>}
                      {item.watchOrder && <p className="mt-2 text-sm leading-snug text-mist">{item.watchOrder}</p>}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>
      ))}
    </main>
  );
}

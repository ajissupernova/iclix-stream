interface BoxProps {
  className?: string;
}

export function SkeletonBox({ className = "" }: BoxProps) {
  return <div className={`rounded bg-haze/40 ${className}`} aria-hidden="true" />;
}

export function MediaRowSkeleton({ count = 6, inset = false, landscape = true }: { count?: number; inset?: boolean; landscape?: boolean }) {
  return (
    <ul
      className={`mt-4 flex animate-pulse gap-4 overflow-hidden pb-2 ${inset ? "" : "mx-auto max-w-7xl px-4 sm:px-6"}`}
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={`${landscape ? "w-32 sm:w-72 lg:w-80" : "w-36 sm:w-44 lg:w-48"} shrink-0`}>
          <SkeletonBox className={`w-full rounded-card ${landscape ? "aspect-[2/3] sm:aspect-video" : "aspect-[2/3]"}`} />
          <SkeletonBox className={`mt-2.5 h-4 w-3/4 ${landscape ? "sm:hidden" : ""}`} />
          <SkeletonBox className={`mt-1.5 h-3 w-1/2 ${landscape ? "sm:hidden" : ""}`} />
        </li>
      ))}
    </ul>
  );
}

export function GridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <ul
      className="mt-4 grid animate-pulse grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 xl:grid-cols-4"
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <SkeletonBox className="aspect-[2/3] w-full rounded-card sm:aspect-video" />
          <SkeletonBox className="mt-2.5 h-4 w-3/4 sm:hidden" />
          <SkeletonBox className="mt-1.5 h-3 w-1/2 sm:hidden" />
        </li>
      ))}
    </ul>
  );
}

export function HeroSkeleton() {
  return (
    <div className="relative flex min-h-[560px] animate-pulse items-end overflow-hidden bg-dusk sm:min-h-[clamp(720px,86svh,820px)]" aria-hidden="true">
      <div className="mx-auto w-full max-w-7xl px-4 pb-14 pt-24 sm:px-6 sm:pb-20">
        <SkeletonBox className="h-4 w-64 rounded" />
        <SkeletonBox className="mt-4 h-12 w-3/4 rounded sm:h-16" />
        <SkeletonBox className="mt-4 h-4 w-full rounded" />
        <SkeletonBox className="mt-2 h-4 w-11/12 rounded" />
        <SkeletonBox className="mt-2 h-4 w-4/5 rounded" />
        <SkeletonBox className="mt-7 h-11 w-52 rounded-full" />
      </div>
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <main className="animate-pulse" aria-label="Loading details" aria-busy="true">
      <section className="relative max-sm:sticky max-sm:top-0 max-sm:z-20 max-sm:bg-night">
        <div className="flex justify-center sm:px-6">
          <SkeletonBox className="aspect-video w-full max-w-[calc((100svh_-_7rem)*16/9)] rounded-none sm:rounded-panel sm:border sm:border-line" />
        </div>
      </section>
      <div className="flex gap-1 overflow-hidden border-y border-line bg-dusk/60 px-4 py-1.5 sm:px-6" aria-hidden="true">
        {["w-24", "w-28", "w-40", "w-32"].map((width) => (
          <SkeletonBox key={width} className={`h-11 shrink-0 rounded-full ${width}`} />
        ))}
      </div>
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 md:pt-16">
        <SkeletonBox className="h-10 w-2/3 rounded sm:h-14" />
        <SkeletonBox className="mt-5 h-4 w-1/3 rounded" />
        <SkeletonBox className="mt-6 h-4 w-full max-w-2xl rounded" />
        <SkeletonBox className="mt-2 h-4 w-11/12 max-w-2xl rounded" />
        <SkeletonBox className="mt-2 h-4 w-4/5 max-w-2xl rounded" />
        <SkeletonBox className="mt-8 h-11 w-44 rounded-lg" />
      </div>
    </main>
  );
}

export function CollectionSkeleton() {
  return (
    <main className="animate-pulse" aria-label="Loading collection" aria-busy="true">
      <div className="flex aspect-square min-h-[400px] items-end border-b border-line bg-dusk sm:aspect-[1.6/1] lg:aspect-[2.4/1]">
        <div className="mx-auto w-full max-w-7xl px-4 pb-8 pt-16 sm:px-6 sm:pb-14 sm:pt-20">
          <SkeletonBox className="h-4 w-24 rounded" />
          <SkeletonBox className="mt-5 h-10 w-2/3 max-w-xl rounded sm:h-14" />
          <SkeletonBox className="mt-4 h-4 w-full max-w-2xl rounded" />
          <SkeletonBox className="mt-2 h-4 w-4/5 max-w-xl rounded" />
        </div>
      </div>
      {[0, 1].map((section) => (
        <section key={section} className="mx-auto max-w-7xl px-4 py-9 sm:px-6">
          <SkeletonBox className="h-7 w-48 rounded" />
          <GridSkeleton count={6} />
        </section>
      ))}
    </main>
  );
}

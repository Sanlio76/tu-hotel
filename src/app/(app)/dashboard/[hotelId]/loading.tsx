export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando">
      <div className="space-y-2">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-stone-200" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded bg-stone-200" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-xl border border-stone-200 bg-white"
          >
            <div className="m-5 h-4 w-1/2 rounded bg-stone-200" />
            <div className="mx-5 mt-3 h-6 w-2/3 rounded bg-stone-200" />
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-stone-200" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/3 animate-pulse rounded bg-stone-200" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-stone-200" />
            </div>
            <div className="h-8 w-24 animate-pulse rounded-lg bg-stone-200" />
          </div>
        ))}
      </div>
    </div>
  );
}

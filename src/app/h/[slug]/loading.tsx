export default function HotelLoading() {
  return (
    <div
      className="mx-auto w-full max-w-5xl space-y-8 px-6 py-10"
      aria-busy="true"
      aria-label="Cargando"
    >
      <div className="space-y-3">
        <div className="h-9 w-72 max-w-full animate-pulse rounded-lg bg-stone-200" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-stone-200" />
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-stone-200" />
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="overflow-hidden rounded-2xl border border-stone-200 bg-white"
          >
            <div className="h-36 animate-pulse bg-stone-200" />
            <div className="space-y-2 p-4">
              <div className="h-4 w-2/3 animate-pulse rounded bg-stone-200" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-stone-200" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

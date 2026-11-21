import { getPublicCategories, getPublicHotel, pesos } from "@/lib/website";

export const instant = false;

export default async function HotelRoomsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);
  const categories = await getPublicCategories(hotel.id);

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-12">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Habitaciones</h1>
        <p className="text-stone-600">
          Nuestras categorías y tarifas por noche.
        </p>
      </header>

      {categories.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          Próximamente.
        </p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {categories.map((category) => (
            <li
              key={category.id}
              className="rounded-xl border border-stone-200 bg-white p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-medium">{category.name}</h2>
                <span className="text-lg font-semibold">
                  {pesos(category.base_price_cents)}
                </span>
              </div>
              <p className="mt-1 text-xs text-stone-500">por noche</p>
              {category.description ? (
                <p className="mt-3 text-sm text-stone-600">
                  {category.description}
                </p>
              ) : null}
              <p className="mt-3 text-sm text-stone-600">
                Hasta {category.max_occupancy} huéspedes
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

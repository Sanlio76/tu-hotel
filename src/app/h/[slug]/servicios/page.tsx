import { getPublicHotel } from "@/lib/website";

export const instant = false;

export default async function HotelServicesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-12">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Servicios</h1>
        <p className="text-stone-600">
          Lo que incluimos para que tu estadía sea cómoda.
        </p>
      </header>

      {hotel.content.services.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          Próximamente.
        </p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {hotel.content.services.map((service) => (
            <li
              key={service.title}
              className="rounded-xl border border-stone-200 bg-white p-5"
            >
              <h2 className="font-medium">{service.title}</h2>
              <p className="mt-1 text-sm text-stone-600">{service.description}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

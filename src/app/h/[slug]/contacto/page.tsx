import { getPublicHotel } from "@/lib/website";

export const instant = false;

export default async function HotelContactPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);
  const { contact } = hotel.content;

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-12">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Contacto</h1>
        <p className="text-stone-600">
          Escribinos o llamanos; te ayudamos a reservar.
        </p>
      </header>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {contact.phone ? (
          <div className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-semibold uppercase text-stone-500">
              Teléfono
            </h2>
            <p className="mt-2">{contact.phone}</p>
          </div>
        ) : null}
        {contact.email ? (
          <div className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-semibold uppercase text-stone-500">
              Email
            </h2>
            <p className="mt-2">{contact.email}</p>
          </div>
        ) : null}
        {contact.address ? (
          <div className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-semibold uppercase text-stone-500">
              Dirección
            </h2>
            <p className="mt-2">{contact.address}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

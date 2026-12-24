import type { PublicHotel } from "@/lib/website";

/**
 * Estado vacío de Reservar: el hotel todavía no tiene habitaciones publicadas
 * para reservar online. Muestra el mensaje y los contactos cargados del hotel
 * (solo los que tiene; sin datos, solo el mensaje). ES/EN por `t` del servidor.
 */
export function SinHabitaciones({
  message,
  contact,
  labels,
  className = "",
}: {
  message: string;
  contact: PublicHotel["contact"];
  labels: { whatsapp: string; telefono: string; email: string };
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="text-sm text-stone-700">{message}</p>
      {contact && (contact.whatsapp || contact.phone || contact.email) ? (
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {contact.whatsapp ? (
            <a
              href={`https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-emerald-400 bg-white px-3 py-1.5 font-medium text-emerald-800 hover:bg-emerald-50"
            >
              {labels.whatsapp}: {contact.whatsapp}
            </a>
          ) : null}
          {contact.phone ? (
            <a
              href={`tel:${(contact.phone.trim().startsWith("+") ? "+" : "") + contact.phone.replace(/\D/g, "")}`}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50"
            >
              {labels.telefono}: {contact.phone}
            </a>
          ) : null}
          {contact.email ? (
            <a
              href={`mailto:${contact.email}`}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50"
            >
              {labels.email}: {contact.email}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

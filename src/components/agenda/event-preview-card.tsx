import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";

/**
 * Tarjeta de evento tal como la ve el huésped: se usa en la vista previa del
 * portal del editor y en la agenda pública/panel del hotel. `footer` permite
 * sumar acciones (p. ej. «Ver ubicación») solo en contextos de preview, donde
 * la tarjeta no va envuelta en un enlace.
 */
export function EventPreviewCard({
  title,
  imageUrl,
  imageAlt,
  nextDateText,
  venueName,
  isFree,
  priceText,
  footer,
}: {
  title: string;
  imageUrl?: string | null;
  imageAlt?: string;
  nextDateText?: string | null;
  venueName?: string | null;
  isFree: boolean;
  priceText?: string | null;
  footer?: ReactNode;
}) {
  return (
    <article className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt={imageAlt ?? ""} className="aspect-[16/9] w-full object-cover" />
      ) : (
        <div className="flex aspect-[16/9] w-full items-center justify-center bg-stone-100 text-sm text-stone-400">
          Sin foto
        </div>
      )}
      <div className="space-y-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 font-semibold text-stone-900">{title || "Título del evento"}</h3>
          {isFree ? (
            <Badge tone="success">Gratis</Badge>
          ) : priceText ? (
            <Badge tone="info">{priceText}</Badge>
          ) : null}
        </div>
        {nextDateText && <p className="text-sm text-stone-600">{nextDateText}</p>}
        {venueName && <p className="text-sm text-stone-500">{venueName}</p>}
        {footer}
      </div>
    </article>
  );
}

"use client";

import { useState } from "react";

/**
 * Acciones del detalle público: agregar al calendario (.ics + Google) y
 * compartir (WhatsApp + Web Share API). Registra los contadores agregados
 * (calendar_adds/shares) sin datos personales.
 */
export function EventActions({
  eventId,
  hotelSlug,
  title,
  pageUrl,
  icsUrl,
  googleUrl,
  whatsappUrl,
  labels,
}: {
  eventId: string;
  hotelSlug: string;
  title: string;
  pageUrl: string;
  icsUrl: string;
  googleUrl: string | null;
  whatsappUrl: string;
  labels: { calendar: string; share: string; copied: string };
}) {
  const [copied, setCopied] = useState(false);

  async function track(kind: "calendar_adds" | "shares") {
    try {
      await fetch("/api/agenda/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId, hotelSlug, kind }),
        keepalive: true,
      });
    } catch {
      // El contador nunca debe romper la acción.
    }
  }

  async function share() {
    void track("shares");
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title, url: pageUrl });
        return;
      } catch {
        // Cancelado o no disponible: seguimos con copiar.
      }
    }
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Sin clipboard: queda el enlace de WhatsApp.
    }
  }

  const btnClass =
    "inline-flex items-center gap-2 rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-100";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={icsUrl}
        onClick={() => void track("calendar_adds")}
        download
        className={btnClass}
      >
        {labels.calendar} (.ics)
      </a>
      {googleUrl && (
        <a
          href={googleUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => void track("calendar_adds")}
          className={btnClass}
        >
          Google Calendar
        </a>
      )}
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => void track("shares")}
        className={btnClass}
      >
        WhatsApp
      </a>
      <button type="button" onClick={() => void share()} className={btnClass}>
        {copied ? labels.copied : labels.share}
      </button>
    </div>
  );
}

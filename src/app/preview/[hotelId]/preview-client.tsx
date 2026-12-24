"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";

import { SiteVisual } from "@/components/site-visual";
import { previewChannelName, type PreviewMessage } from "@/lib/site-preview";
import type { WebsiteContent } from "@/lib/website";
import { hotelFooterLine, siteHeaderEnabled } from "@/lib/website-model";
import { websiteContentSchema } from "@/lib/website-schema";

type Viewport = "desktop" | "mobile";

function PreviewBooking() {
  return (
    <div className="flex h-full flex-col overflow-y-auto rounded-xl border border-stone-200 bg-white p-4 text-stone-700">
      <h2 className="text-lg font-semibold tracking-tight">Habitaciones</h2>
      <p className="mt-1 text-xs leading-snug text-stone-500">
        Vista previa del widget de reserva. En el sitio publicado se consulta disponibilidad y se
        envía la solicitud.
      </p>

      <div className="mt-3 space-y-2 opacity-70">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs text-stone-400">
            Ingreso
          </div>
          <div className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs text-stone-400">
            Salida
          </div>
        </div>
        <div className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs text-stone-400">
          Nombre completo
        </div>
        <div className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs text-stone-400">
          Email
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs text-stone-400">
            Habitación
          </div>
          <div className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs text-stone-400">1</div>
        </div>
        <div className="rounded-lg bg-[var(--site-accent)] px-3 py-2 text-center text-xs font-semibold text-[var(--site-text)]">
          Enviar solicitud
        </div>
      </div>

      <p className="mt-auto border-t border-stone-200 pt-3 text-[11px] leading-snug text-stone-500">
        Los campos son solo visuales en esta vista previa.
      </p>
    </div>
  );
}

export function PreviewClient({
  hotelId,
  hotelName,
  hotelSlug,
  initialContent,
  editorHref,
}: {
  hotelId: string;
  hotelName: string;
  hotelSlug: string;
  initialContent: WebsiteContent;
  editorHref: string;
}) {
  const [content, setContent] = useState(initialContent);
  const [live, setLive] = useState(false);
  const [viewport, setViewport] = useState<Viewport>("desktop");

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;

    const channel = new BroadcastChannel(previewChannelName(hotelId));
    const onMessage = (event: MessageEvent<PreviewMessage>) => {
      if (event.data?.type !== "content") return;

      const parsed = websiteContentSchema.safeParse(event.data.content);
      if (!parsed.success) return;

      setContent(parsed.data);
      setLive(true);
    };

    channel.addEventListener("message", onMessage);
    channel.postMessage({ type: "ready" } satisfies PreviewMessage);

    return () => {
      channel.removeEventListener("message", onMessage);
      channel.close();
    };
  }, [hotelId]);

  const themeStyle = {
    "--site-primary": content.theme.primary,
    "--site-accent": content.theme.accent,
    "--site-background": content.theme.background,
    "--site-text": content.theme.text,
    backgroundColor: content.theme.background,
    color: content.theme.text,
    fontFamily:
      content.theme.font === "serif" ? 'Georgia, "Times New Roman", serif' : undefined,
  } as CSSProperties;

  return (
    <div className="min-h-dvh bg-stone-200">
      <header className="sticky top-0 z-30 border-b border-stone-300 bg-white/95 px-4 py-2 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
              Vista previa
            </p>
            <p className="truncate text-sm font-semibold text-stone-800">{hotelName}</p>
          </div>

          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
              live ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-600"
            }`}
          >
            {live ? "En vivo" : "Borrador guardado"}
          </span>

          <div className="ml-auto flex items-center gap-2">
            <div className="flex rounded-lg border border-stone-300 bg-stone-50 p-0.5">
              {(
                [
                  ["desktop", "Escritorio"],
                  ["mobile", "Celular"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setViewport(value)}
                  aria-pressed={viewport === value}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewport === value
                      ? "bg-white text-stone-900 shadow-sm"
                      : "text-stone-500 hover:text-stone-800"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <Link
              href={editorHref}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
            >
              Volver al editor
            </Link>
          </div>
        </div>
      </header>

      <div
        className={
          viewport === "mobile"
            ? "mx-auto my-6 w-[calc(100%-1.5rem)] max-w-[390px] overflow-hidden rounded-[2rem] border-[10px] border-stone-900 shadow-2xl"
            : "min-h-[calc(100dvh-3.5rem)]"
        }
      >
        <div className="flex min-h-full flex-col" style={themeStyle}>
          {siteHeaderEnabled(content) && (
            <header className="border-b border-stone-200/70 bg-[var(--site-background)]/90 backdrop-blur">
              <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-3.5">
                <span className="text-lg font-semibold tracking-tight text-[var(--site-primary)]">
                  {hotelName}
                </span>
                <span className="rounded-lg bg-[var(--site-primary)] px-4 py-1.5 text-sm font-medium text-white">
                  Reservar
                </span>
              </div>
            </header>
          )}

          <main className="flex-1">
            <SiteVisual
              width={content.canvas.width}
              height={content.canvas.height}
              background={content.canvas.background}
              objects={content.canvas.objects}
              booking={<PreviewBooking />}
            />
          </main>

          <footer className="border-t border-stone-200/70 bg-[var(--site-background)] px-6 py-6 text-center text-xs text-stone-500">
            {hotelFooterLine(hotelName, new Date().getFullYear(), hotelSlug, { vistaPrevia: true })}
          </footer>
        </div>
      </div>
    </div>
  );
}

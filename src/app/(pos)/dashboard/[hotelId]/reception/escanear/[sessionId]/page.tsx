import { notFound } from "next/navigation";

import { bricolage, inter } from "@/app/(app)/dashboard/[hotelId]/reception/fonts";
import "@/app/(app)/dashboard/[hotelId]/reception/reception-tokens.css";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";

import { ScanCapture } from "./scan-capture";

/**
 * Página liviana del celular para la sesión de escaneo (sin el panel completo):
 * abre la cámara, lee el pase del huésped y envía el código a la PC.
 */
export default async function ScanPage({
  params,
}: {
  params: Promise<{ hotelId: string; sessionId: string }>;
}) {
  const { hotelId, sessionId } = await params;

  await requirePermission(hotelId, "reception", "operate");

  const supabase = await createClient();
  const { data: session } = await supabase
    .from("reception_scan_sessions")
    .select("expires_at, scanned_code")
    .eq("id", sessionId)
    .eq("hotel_id", hotelId)
    .maybeSingle();

  if (!session) notFound();

  const expired =
    !session.scanned_code &&
    // eslint-disable-next-line react-hooks/purity -- render de servidor al momento del request
    new Date(session.expires_at as string).getTime() < Date.now();

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} reception-scope mx-auto w-full max-w-md space-y-4 px-4 py-6`}
    >
      <header>
        <h1 className="rec-display text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
          Escanear pase del huésped
        </h1>
        <p className="mt-1 text-sm text-[var(--rec-muted,#5C6663)]">
          El código se envía solo a la computadora de recepción.
        </p>
      </header>

      {session.scanned_code ? (
        <div className="py-10 text-center">
          <div
            aria-hidden="true"
            className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-[var(--rec-accent,#134E48)] text-white"
          >
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="m4 12.5 5 5L20 6.5" />
            </svg>
          </div>
          <h2 className="rec-display mt-4 text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
            Enviado a la computadora
          </h2>
          <p className="mx-auto mt-1 max-w-xs text-sm text-[var(--rec-muted,#5C6663)]">
            La reserva {session.scanned_code as string} ya está abierta en Recepción. Podés cerrar
            esta pestaña.
          </p>
        </div>
      ) : expired ? (
        <Alert tone="warning">
          Esta sesión venció (dura 5 minutos). Pedí un QR nuevo en la computadora
          de recepción.
        </Alert>
      ) : (
        <ScanCapture sessionId={sessionId} />
      )}
    </div>
  );
}

import { notFound } from "next/navigation";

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

  const hotel = await requirePermission(hotelId, "reception", "operate");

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
    <div className="mx-auto w-full max-w-md space-y-4 px-4 py-6">
      <header>
        <h1 className="text-lg font-semibold text-stone-900">Escanear pase del huésped</h1>
        <p className="text-sm text-stone-500">
          {hotel.hotelName} · El código se envía solo a la computadora de recepción.
        </p>
      </header>

      {session.scanned_code ? (
        <Alert tone="ok">
          Este pase ya fue enviado a la computadora (reserva{" "}
          {session.scanned_code as string}). Podés cerrar esta pestaña.
        </Alert>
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

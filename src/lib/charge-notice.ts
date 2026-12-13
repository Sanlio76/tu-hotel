import { sendEmail } from "@/lib/email";
import { formatMoney } from "@/lib/format";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Aviso al huésped de cada cargo a su habitación (D-189), por email si la reserva tiene uno.
 * Devuelve el texto para el mensaje de éxito; nunca afirma un envío que fue simulado.
 */
export async function noticeChargeToGuest(
  supabase: Supabase,
  bookingId: string,
  description: string,
  amountCents: number,
): Promise<string> {
  const { data } = await supabase
    .from("bookings")
    .select("code, hotels(name), guests(email)")
    .eq("id", bookingId)
    .maybeSingle();
  const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
  const email = one(data?.guests as { email: string | null } | { email: string | null }[] | null)?.email ?? null;
  if (!data || !email) return "Sin aviso al huésped: la reserva no tiene email.";
  const hotelName = one(data.hotels as { name: string } | { name: string }[] | null)?.name ?? "el hotel";
  try {
    const result = await sendEmail({
      to: email,
      subject: `Nuevo cargo en tu cuenta · Reserva ${data.code} · ${hotelName}`,
      text:
        `Hola. Se cargó a tu habitación: ${description} por ${formatMoney(amountCents)}.\n` +
        "Si no lo reconocés, avisá en recepción.",
    });
    return result.simulated
      ? "Aviso al huésped por email simulado (los envíos reales no están activados)."
      : "Se avisó al huésped por email.";
  } catch {
    return "No se pudo avisar al huésped por email.";
  }
}

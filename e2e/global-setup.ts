import { existsSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

/**
 * Se ejecuta una vez antes de la suite E2E: limpia las solicitudes "QA E2E"
 * de corridas anteriores para que las fechas fijas no agoten el inventario.
 */
export default async function globalSetup() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.log("E2E: sin credenciales de servicio; se omite la limpieza.");
    return;
  }

  const admin = createClient(url, key, { auth: { persistSession: false } });

  // Los administradores deben tener 2FA. La suite la enrola desde la UI; acá
  // se elimina cualquier factor de corridas anteriores para partir de cero.
  const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const owner = users?.users.find(
    (user) => user.email === "duenia.demo@lagiraldilla.local",
  );
  if (owner) {
    const { data: factors } = await admin.auth.admin.mfa.listFactors({
      userId: owner.id,
    });
    for (const factor of factors?.factors ?? []) {
      await admin.auth.admin.mfa.deleteFactor({
        id: factor.id,
        userId: owner.id,
      });
    }
  }

  const { data: guests } = await admin
    .from("guests")
    .select("id")
    .like("full_name", "QA E2E%");
  const guestIds = (guests ?? []).map((g) => g.id as string);

  if (guestIds.length > 0) {
    const { data: bookings } = await admin
      .from("bookings")
      .select("id")
      .in("guest_id", guestIds);
    const bookingIds = (bookings ?? []).map((b) => b.id as string);

    if (bookingIds.length > 0) {
      await admin.from("booking_rooms").delete().in("booking_id", bookingIds);
      await admin.from("bookings").delete().in("id", bookingIds);
    }
    await admin.from("guests").delete().in("id", guestIds);
  }

  console.log(`E2E: limpiadas ${guestIds.length} solicitud(es) QA E2E previas.`);
}

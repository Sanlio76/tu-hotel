import { existsSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

// Se carga antes de leer las constantes de entorno.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const DEMO_HOTEL_SLUG = "demo-giraldilla";
// La cuenta con control total del hotel demo llega por entorno (.env.local).
const OWNER_EMAIL = process.env.E2E_HOTEL_ADMIN_EMAIL ?? "";

function fail(message: string): never {
  throw new Error(`E2E: ${message}`);
}

/**
 * Se ejecuta una vez antes de la suite E2E. Verifica que el entorno y el seed
 * existan, limpia las solicitudes "QA E2E" de corridas anteriores y elimina el
 * factor 2FA de la dueña para que la suite pueda enrolarla desde la UI.
 */
export default async function globalSetup() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    fail(
      "faltan NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY. Definí .env.local o exportá las variables.",
    );
  }

  const admin = createClient(url, key, { auth: { persistSession: false } });

  const { data: hotel, error: hotelError } = await admin
    .from("hotels")
    .select("id, published")
    .eq("slug", DEMO_HOTEL_SLUG)
    .maybeSingle();
  if (hotelError) {
    fail(`no se pudo leer el hotel demo: ${hotelError.message}`);
  }
  if (!hotel) {
    fail(
      `falta el hotel demo "${DEMO_HOTEL_SLUG}". Ejecutá \`npm run seed:demo\` contra el entorno configurado.`,
    );
  }

  // El E2E edita y publica el sitio demo. Guardamos una copia para restaurarla
  // al terminar la suite, incluso si una prueba falla.
  const { data: website, error: websiteError } = await admin
    .from("website_content")
    .select("draft, published")
    .eq("hotel_id", hotel.id)
    .maybeSingle();
  if (websiteError) {
    fail(`no se pudo leer el contenido del sitio demo: ${websiteError.message}`);
  }
  if (!website) {
    fail(
      `falta el contenido del sitio demo. Ejecutá \`npm run seed:demo\` contra el entorno configurado.`,
    );
  }
  const websiteSnapshot = {
    draft: website.draft,
    published: website.published,
    sitePublished: hotel.published,
  };

  const { data: users, error: usersError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (usersError) {
    fail(`no se pudieron listar las cuentas demo: ${usersError.message}`);
  }

  if (!OWNER_EMAIL) {
    fail(
      "definí E2E_HOTEL_ADMIN_EMAIL (cuenta hotel_admin del hotel demo) en .env.local o en el entorno.",
    );
  }

  const owner = users?.users.find((user) => user.email === OWNER_EMAIL);
  if (!owner) {
    fail(
      `falta la cuenta del hotel (${OWNER_EMAIL}). Ejecutá \`npm run seed:demo\` o creala desde /admin.`,
    );
  }

  const { data: factors, error: factorsError } =
    await admin.auth.admin.mfa.listFactors({ userId: owner.id });
  if (factorsError) {
    fail(
      `no se pudieron leer los factores 2FA de la dueña: ${factorsError.message}`,
    );
  }
  for (const factor of factors?.factors ?? []) {
    const { error } = await admin.auth.admin.mfa.deleteFactor({
      id: factor.id,
      userId: owner.id,
    });
    if (error) {
      fail(
        `no se pudo limpiar el factor 2FA ${factor.id}: ${error.message}`,
      );
    }
  }

  // Cuenta platform admin exclusiva de la suite E2E (staging): se crea o se
  // asegura con la password del entorno para poder probar /admin.
  const platformEmail =
    process.env.E2E_PLATFORM_ADMIN_EMAIL ?? "e2e-platform@lagiraldilla.local";
  const platformPassword =
    process.env.E2E_PLATFORM_ADMIN_PASSWORD ??
    process.env.E2E_HOTEL_ADMIN_PASSWORD ??
    "";
  let platformUser = users?.users.find((user) => user.email === platformEmail);
  if (!platformUser) {
    if (!platformPassword) {
      fail("definí E2E_PLATFORM_ADMIN_PASSWORD o E2E_HOTEL_ADMIN_PASSWORD para la cuenta E2E de /admin.");
    }
    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email: platformEmail,
        password: platformPassword,
        email_confirm: true,
        user_metadata: { full_name: "E2E Platform Admin" },
      });
    if (createError || !created.user) {
      fail(`no se pudo crear la cuenta E2E de plataforma: ${createError?.message}`);
    }
    platformUser = created.user;
  } else if (platformPassword) {
    const { error: pwError } = await admin.auth.admin.updateUserById(
      platformUser.id,
      { password: platformPassword },
    );
    if (pwError) {
      fail(`no se pudo ajustar la password de la cuenta E2E de plataforma: ${pwError.message}`);
    }
  }
  const { error: profileError } = await admin.from("profiles").upsert({
    id: platformUser.id,
    full_name: "E2E Platform Admin",
    is_platform_admin: true,
  });
  if (profileError) {
    fail(`no se pudo marcar platform admin la cuenta E2E: ${profileError.message}`);
  }

  const { data: guests, error: guestsError } = await admin
    .from("guests")
    .select("id")
    .like("full_name", "QA E2E%");
  if (guestsError) {
    fail(`no se pudieron leer las solicitudes QA: ${guestsError.message}`);
  }
  const guestIds = (guests ?? []).map((g) => g.id as string);

  if (guestIds.length > 0) {
    const { data: bookings, error: bookingsError } = await admin
      .from("bookings")
      .select("id")
      .in("guest_id", guestIds);
    if (bookingsError) {
      fail(`no se pudieron leer las reservas QA: ${bookingsError.message}`);
    }
    const bookingIds = (bookings ?? []).map((b) => b.id as string);

    if (bookingIds.length > 0) {
      const { error: roomsError } = await admin
        .from("booking_rooms")
        .delete()
        .in("booking_id", bookingIds);
      if (roomsError) {
        fail(
          `no se pudieron borrar las habitaciones de reservas QA: ${roomsError.message}`,
        );
      }

      const { error: bookingsDeleteError } = await admin
        .from("bookings")
        .delete()
        .in("id", bookingIds);
      if (bookingsDeleteError) {
        fail(
          `no se pudieron borrar las reservas QA: ${bookingsDeleteError.message}`,
        );
      }
    }

    const { error: guestsDeleteError } = await admin
      .from("guests")
      .delete()
      .in("id", guestIds);
    if (guestsDeleteError) {
      fail(
        `no se pudieron borrar las solicitudes QA: ${guestsDeleteError.message}`,
      );
    }
  }

  console.log(
    `E2E: hotel demo OK; limpiadas ${guestIds.length} solicitud(es) QA E2E previas.`,
  );

  return async () => {
    const { error: websiteRestoreError } = await admin
      .from("website_content")
      .update({
        draft: websiteSnapshot.draft,
        published: websiteSnapshot.published,
      })
      .eq("hotel_id", hotel.id);
    if (websiteRestoreError) {
      console.error(
        `E2E: no se pudo restaurar el contenido del sitio demo: ${websiteRestoreError.message}`,
      );
    }

    const { error: hotelRestoreError } = await admin
      .from("hotels")
      .update({ published: websiteSnapshot.sitePublished })
      .eq("id", hotel.id);
    if (hotelRestoreError) {
      console.error(
        `E2E: no se pudo restaurar la publicación del hotel demo: ${hotelRestoreError.message}`,
      );
    }

    console.log("E2E: contenido del sitio demo restaurado.");
  };
}

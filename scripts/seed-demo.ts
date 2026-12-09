/**
 * Carga datos FICTICIOS de demostración en el proyecto de staging.
 *
 * Requiere .env.local con:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD  (opcional: crea el admin global)
 *   SEED_DEMO_EMAIL / SEED_DEMO_PASSWORD    (opcional: usuario del hotel demo)
 *
 * Uso: npm run seed:demo
 *
 * Nunca ejecutar contra producción. El script aborta si APP_ENV=production.
 */
import { existsSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  APP_ENV: z.string().default("development"),
});

const env = envSchema.parse(process.env);

if (env.APP_ENV === "production") {
  console.error("Este seed es solo para desarrollo y staging. Abortado.");
  process.exit(1);
}

const admin = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? null;
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? null;
const DEMO_EMAIL = process.env.SEED_DEMO_EMAIL ?? "usuario@lagiraldilla.local";
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "Demo1234!";

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.warn(
    "Aviso: sin SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD no se crea el admin global.",
  );
}

// Dos cuentas: el admin global (por env) y el usuario del hotel demo.
const users = [
  ...(ADMIN_EMAIL && ADMIN_PASSWORD
    ? [
        {
          email: ADMIN_EMAIL,
          fullName: "Admin",
          password: ADMIN_PASSWORD,
          platformAdmin: true,
        },
      ]
    : []),
  {
    email: DEMO_EMAIL,
    fullName: "Usuario",
    password: DEMO_PASSWORD,
    platformAdmin: false,
  },
];

const websiteDemo = {
  theme: {
    primary: "#134e48",
    accent: "#b98a2e",
    background: "#f8f4eb",
    text: "#22302c",
    font: "sans",
  },
  canvas: {
    width: 1200,
    height: 1900,
    background: "#f8f4eb",
    objects: [
      {
        id: "t-title",
        type: "text",
        x: 80,
        y: 80,
        w: 820,
        h: 90,
        text: "Hotel Demo Giraldilla",
        fontSize: 56,
        color: "#134e48",
        bold: true,
        align: "left",
      },
      {
        id: "t-sub",
        type: "text",
        x: 80,
        y: 180,
        w: 640,
        h: 60,
        text: "Descanso junto a la laguna de Chascomús",
        fontSize: 24,
        color: "#22302c",
        align: "left",
      },
      {
        id: "img-1",
        type: "image",
        x: 80,
        y: 280,
        w: 700,
        h: 440,
        url: "https://picsum.photos/seed/lagiraldilla-1/1200/800",
        alt: "Vista de la laguna",
      },
      {
        id: "img-2",
        type: "image",
        x: 800,
        y: 280,
        w: 320,
        h: 210,
        url: "https://picsum.photos/seed/lagiraldilla-2/1200/800",
        alt: "Habitación doble",
      },
      {
        id: "img-3",
        type: "image",
        x: 800,
        y: 510,
        w: 320,
        h: 210,
        url: "https://picsum.photos/seed/lagiraldilla-3/1200/800",
        alt: "Desayuno",
      },
      {
        id: "booking",
        type: "booking",
        x: 80,
        y: 760,
        w: 560,
        h: 560,
      },
      {
        id: "t-contact",
        type: "text",
        x: 700,
        y: 800,
        w: 420,
        h: 220,
        text: "Contacto\n+54 2241 15-0000\nhola@lagiraldilla.local\nAv. Costanera s/n, Chascomús",
        fontSize: 18,
        color: "#22302c",
        align: "left",
      },
    ],
  },
};

const hotels = [
  {
    slug: "demo-giraldilla",
    name: "Hotel Demo Giraldilla",
    published: true,
    settings: { web_booking_ttl_hours: 24 },
    website: websiteDemo,
  },
  {
    slug: "demo-otro-hotel",
    name: "Hotel Demo Otro",
    published: false,
    settings: {},
    website: null,
  },
];

const memberships = users.map((user) => ({
  email: user.email,
  slug: "demo-giraldilla",
  role: "hotel_admin",
}));

const demoCategories = [
  { code: "doble", name: "Habitación Doble", basePriceCents: 50000, maxOccupancy: 2, description: "Ideal para parejas. Cama matrimonial y vista al jardín." },
  { code: "triple", name: "Habitación Triple", basePriceCents: 65000, maxOccupancy: 3, description: "Para familias. Una cama doble y una individual." },
  { code: "suite", name: "Suite", basePriceCents: 90000, maxOccupancy: 4, description: "Amplia, con living y vista a la laguna." },
];

const demoRooms = [
  { categoryCode: "doble", codes: ["101", "102", "103"] },
  { categoryCode: "triple", codes: ["201", "202"] },
  { categoryCode: "suite", codes: ["301"] },
];

async function ensureUser(
  email: string,
  fullName: string,
  password: string,
  platformAdmin: boolean,
) {
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  let userId = created?.user?.id;

  if (error) {
    if (!error.message.toLowerCase().includes("already")) {
      throw new Error(`No se pudo crear ${email}: ${error.message}`);
    }
    const { data: list, error: listError } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    if (listError) throw listError;
    userId = list.users.find((user) => user.email === email)?.id;
  }

  if (!userId) throw new Error(`No se pudo resolver el usuario ${email}`);

  const { error: profileError } = await admin
    .from("profiles")
    .upsert({ id: userId, full_name: fullName, is_platform_admin: platformAdmin });

  if (profileError) throw profileError;

  return userId;
}

async function ensureHotel(
  slug: string,
  name: string,
  published: boolean,
  settings: Record<string, unknown>,
) {
  const { data: existing, error: findError } = await admin
    .from("hotels")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();

  if (findError) throw findError;

  if (existing) {
    await admin.from("hotels").update({ published, settings }).eq("id", existing.id);
    return existing.id as string;
  }

  const { data: created, error } = await admin
    .from("hotels")
    .insert({ slug, name, published, settings })
    .select("id")
    .single();

  if (error) throw error;
  return created.id as string;
}

async function ensureRoles(hotelId: string) {
  const { data: templates, error } = await admin
    .from("roles")
    .select("id, code, name")
    .is("hotel_id", null);

  if (error) throw error;

  for (const template of templates ?? []) {
    const { data: existing } = await admin
      .from("roles")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("code", template.code)
      .maybeSingle();

    let roleId = existing?.id as string | undefined;

    if (!roleId) {
      const { data: created, error: insertError } = await admin
        .from("roles")
        .insert({ hotel_id: hotelId, code: template.code, name: template.name, is_system: true })
        .select("id")
        .single();
      if (insertError) throw insertError;
      roleId = created.id as string;

      const { data: grants, error: grantsError } = await admin
        .from("role_permissions")
        .select("permission_id")
        .eq("role_id", template.id);
      if (grantsError) throw grantsError;

      if (grants?.length) {
        const { error: copyError } = await admin.from("role_permissions").insert(
          grants.map((grant) => ({ role_id: roleId, permission_id: grant.permission_id })),
        );
        if (copyError) throw copyError;
      }
    }
  }
}

async function ensureCategory(
  hotelId: string,
  category: { code: string; name: string; basePriceCents: number; maxOccupancy: number; description: string },
) {
  const { data: existing } = await admin
    .from("room_categories")
    .select("id")
    .eq("hotel_id", hotelId)
    .eq("code", category.code)
    .maybeSingle();

  if (existing) {
    await admin
      .from("room_categories")
      .update({
        name: category.name,
        base_price_cents: category.basePriceCents,
        max_occupancy: category.maxOccupancy,
        description: category.description,
      })
      .eq("id", existing.id);
    return existing.id as string;
  }

  const { data: created, error } = await admin
    .from("room_categories")
    .insert({
      hotel_id: hotelId,
      code: category.code,
      name: category.name,
      base_price_cents: category.basePriceCents,
      max_occupancy: category.maxOccupancy,
      description: category.description,
    })
    .select("id")
    .single();

  if (error) throw error;
  return created.id as string;
}

async function ensureRoom(hotelId: string, categoryId: string, code: string) {
  const { data: existing } = await admin
    .from("rooms")
    .select("id")
    .eq("hotel_id", hotelId)
    .eq("code", code)
    .maybeSingle();

  if (existing) return;

  const { error } = await admin
    .from("rooms")
    .insert({ hotel_id: hotelId, category_id: categoryId, code });

  if (error) throw error;
}

async function ensureWebsiteContent(
  hotelId: string,
  website: Record<string, unknown>,
) {
  const { data: existing } = await admin
    .from("website_content")
    .select("hotel_id")
    .eq("hotel_id", hotelId)
    .maybeSingle();

  if (existing) {
    await admin
      .from("website_content")
      .update({ published: website, draft: website })
      .eq("hotel_id", hotelId);
    return;
  }

  const { error } = await admin
    .from("website_content")
    .insert({ hotel_id: hotelId, published: website, draft: website });

  if (error) throw error;
}

async function main() {
  console.log("Cargando datos ficticios de demostración...");

  const userIds = new Map<string, string>();
  for (const user of users) {
    userIds.set(
      user.email,
      await ensureUser(user.email, user.fullName, user.password, user.platformAdmin),
    );
  }

  const hotelIds = new Map<string, string>();
  for (const hotel of hotels) {
    const id = await ensureHotel(hotel.slug, hotel.name, hotel.published, hotel.settings);
    hotelIds.set(hotel.slug, id);
    await ensureRoles(id);
  }

  for (const membership of memberships) {
    const userId = userIds.get(membership.email);
    const hotelId = hotelIds.get(membership.slug);
    if (!userId || !hotelId) continue;

    const { data: role } = await admin
      .from("roles")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("code", membership.role)
      .single();

    if (!role) continue;

    const { error } = await admin.from("memberships").upsert(
      { hotel_id: hotelId, user_id: userId, role_id: role.id, status: "active" },
      { onConflict: "hotel_id,user_id" },
    );

    if (error) throw error;
  }

  // Inventario ficticio para el hotel publicado (demo de disponibilidad).
  const giraldillaId = hotelIds.get("demo-giraldilla");
  if (giraldillaId) {
    for (const category of demoCategories) {
      const categoryId = await ensureCategory(giraldillaId, category);
      const roomCodes =
        demoRooms.find((room) => room.categoryCode === category.code)?.codes ?? [];
      for (const code of roomCodes) {
        await ensureRoom(giraldillaId, categoryId, code);
      }
    }
  }

  // Contenido del sitio (borrador + publicado).
  for (const hotel of hotels) {
    if (!hotel.website) continue;
    const hotelId = hotelIds.get(hotel.slug);
    if (!hotelId) continue;
    await ensureWebsiteContent(hotelId, hotel.website);
  }

  console.log("Listo. Usuarios ficticios:");
  for (const user of users) console.log(" -", user.email);
  console.log("Las contraseñas provienen de SEED_* y no se imprimen.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

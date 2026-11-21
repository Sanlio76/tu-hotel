/**
 * Carga datos FICTICIOS de demostración en el proyecto de staging.
 *
 * Requiere .env.local con:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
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

const PASSWORD = "Demo1234!";

const users = [
  { email: "admin.demo@lagiraldilla.local", fullName: "Admin Demo", platformAdmin: true },
  { email: "duenia.demo@lagiraldilla.local", fullName: "Dueña Demo", platformAdmin: false },
  { email: "recepcion.demo@lagiraldilla.local", fullName: "Recepción Demo", platformAdmin: false },
  { email: "contenido.demo@lagiraldilla.local", fullName: "Contenido Demo", platformAdmin: false },
  { email: "limpieza.demo@lagiraldilla.local", fullName: "Limpieza Demo", platformAdmin: false },
  { email: "otrohotel.demo@lagiraldilla.local", fullName: "Admin Otro Hotel", platformAdmin: false },
];

const websiteDemo = {
  theme: {
    primary: "#0f766e",
    accent: "#d97706",
    background: "#fafaf9",
    text: "#1c1917",
    font: "sans",
  },
  blocks: [
    {
      type: "hero",
      content: {
        es: {
          subtitle: "Descanso junto a la laguna de Chascomús",
          body: "Hotel familiar a pasos de la laguna, con desayuno casero y atención personalizada. El lugar ideal para desconectar en la provincia de Buenos Aires.",
        },
        en: {
          subtitle: "Rest by the Chascomús lagoon",
          body: "Family hotel steps from the lagoon, with homemade breakfast and personalized service. The ideal place to unwind in the province of Buenos Aires.",
        },
      },
    },
    { type: "rooms", content: {} },
    {
      type: "services",
      content: {
        es: [
          { title: "Desayuno incluido", description: "Casero, con productos regionales." },
          { title: "Wi-Fi", description: "Internet libre en todas las áreas." },
          { title: "Estacionamiento", description: "Cochera propia sin cargo." },
          { title: "Pileta de temporada", description: "Con solárium y reposeras." },
        ],
        en: [
          { title: "Breakfast included", description: "Homemade, with regional products." },
          { title: "Wi-Fi", description: "Free internet in all areas." },
          { title: "Parking", description: "Private parking at no charge." },
          { title: "Seasonal pool", description: "With solarium and lounge chairs." },
        ],
      },
    },
    {
      type: "gallery",
      content: [
        { url: "https://picsum.photos/seed/lagiraldilla-1/1200/800", alt: "Vista de la laguna" },
        { url: "https://picsum.photos/seed/lagiraldilla-2/1200/800", alt: "Habitación doble" },
        { url: "https://picsum.photos/seed/lagiraldilla-3/1200/800", alt: "Desayuno" },
        { url: "https://picsum.photos/seed/lagiraldilla-4/1200/800", alt: "Jardín" },
      ],
    },
    {
      type: "contact",
      content: {
        phone: "+54 2241 15-0000",
        email: "hola@lagiraldilla.local",
        address: "Av. Costanera s/n, Chascomús, Buenos Aires",
      },
    },
  ],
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

const memberships = [
  { email: "duenia.demo@lagiraldilla.local", slug: "demo-giraldilla", role: "hotel_admin" },
  { email: "recepcion.demo@lagiraldilla.local", slug: "demo-giraldilla", role: "reception" },
  { email: "contenido.demo@lagiraldilla.local", slug: "demo-giraldilla", role: "content" },
  { email: "limpieza.demo@lagiraldilla.local", slug: "demo-giraldilla", role: "housekeeping" },
  { email: "otrohotel.demo@lagiraldilla.local", slug: "demo-otro-hotel", role: "hotel_admin" },
];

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

async function ensureUser(email: string, fullName: string, platformAdmin: boolean) {
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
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
    userIds.set(user.email, await ensureUser(user.email, user.fullName, user.platformAdmin));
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

  console.log("Listo. Usuarios ficticios (contraseña: %s):", PASSWORD);
  for (const user of users) console.log(" -", user.email);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

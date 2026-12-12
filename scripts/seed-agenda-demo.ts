/**
 * Agenda simulada para el hotel demo (datos ficticios, para ver cómo queda
 * la agenda pública/panel/kiosco). Idempotente: borra y recrea los eventos
 * de los dos organizadores simulados con fechas relativas a hoy.
 *
 * Uso: npx tsx scripts/seed-agenda-demo.ts
 */
import { existsSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const HOTEL_SLUG = "demo-giraldilla";
const TZ_OFFSET = "-03:00"; // America/Argentina/Buenos_Aires (sin DST)

function artIso(dayOffset: number, time: string): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  const ymd = d.toISOString().slice(0, 10);
  return new Date(`${ymd}T${time}${TZ_OFFSET}`).toISOString();
}

function dayOffsetDate(dayOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return d.toISOString().slice(0, 10);
}

type DemoEvent = {
  title: string;
  summary: string;
  description: string;
  category: string;
  venue: string;
  address: string;
  lat: number;
  lng: number;
  isFree: boolean;
  priceText: string | null;
  ticketUrl: string | null;
  social: Record<string, string>;
  picsumIds: number[];
  occurrences: Array<{ from: number; start: string; end: string; note?: string }>;
  featuredPaid?: boolean;
  titleEn?: string;
  summaryEn?: string;
  descriptionEn?: string;
  kiosk?: {
    layout: string;
    descriptionPos: string;
    accent: string;
    videoUrl: string;
    bgPicsumId: number;
    logoPicsumId: number;
  };
  contacts?: {
    name: string;
    whatsapp: string;
    phone: string;
    email: string;
  };
};

const MUNICIPAL_EVENTS: DemoEvent[] = [
  {
    title: "Feria de Artesanos y Productores en la Plaza",
    summary: "Artesanos y productores locales en la plaza principal, con patio de comidas.",
    description:
      "Más de 80 puestos de artesanos, viveros y productores de la región. Patio de comidas con platos típicos, música en vivo al mediodía y actividades para chicos. Entrada libre y gratuita.",
    category: "feria",
    venue: "Plaza Principal",
    address: "Belgrano y Mitre, Chascomús",
    lat: -35.5745,
    lng: -58.4302,
    isFree: true,
    priceText: null,
    ticketUrl: null,
    social: { instagram: "https://instagram.com", facebook: "https://facebook.com" },
    picsumIds: [1015, 1043],
    occurrences: [{ from: 0, start: "10:00", end: "19:00" }],
  },
  {
    title: "Atardecer en la Laguna: paseo guiado al muelle",
    summary: "Caminata guiada por la costanera hasta el muelle, con mateada al finalizar.",
    description:
      "Recorrido guiado por la costanera de la laguna con paradas para avistaje de aves y la mejor vista del atardecer. Traer calzado cómodo y mate. Salida desde turismo.",
    category: "familia",
    venue: "Costanera y Muelle Municipal",
    address: "Costanera s/n, Chascomús",
    lat: -35.5831,
    lng: -58.4187,
    isFree: true,
    priceText: null,
    ticketUrl: null,
    social: { instagram: "https://instagram.com" },
    picsumIds: [1018],
    occurrences: [{ from: 0, start: "18:30", end: "20:30" }],
  },
  {
    title: "Cine al aire libre: clásicos del cine nacional",
    summary: "Proyección gratuita en la plaza con reposeras y pochoclos.",
    description:
      "Pantalla gigante en la plaza principal para ver clásicos del cine argentino al aire libre. Traer lonita o reposera. Se suspende por lluvia.",
    category: "cultura",
    venue: "Plaza Principal",
    address: "Belgrano y Mitre, Chascomús",
    lat: -35.5745,
    lng: -58.4302,
    isFree: true,
    priceText: null,
    ticketUrl: null,
    social: { facebook: "https://facebook.com" },
    picsumIds: [1016],
    occurrences: [{ from: 2, start: "20:00", end: "22:30" }],
  },
  {
    title: "Maratón Aniversario 10K por la costanera",
    summary: "Carrera participativa de 10K y caminata familiar de 3K alrededor de la laguna.",
    description:
      "Circuito céntrico y costanero con largada en turismo. Inscripción con remera y kit incluidos; caminata familiar sin costo. Entrega de kits el día anterior en la sede deportiva.",
    category: "deporte",
    venue: "Costanera (largada en Turismo)",
    address: "Costanera s/n, Chascomús",
    lat: -35.5789,
    lng: -58.4251,
    isFree: false,
    priceText: "$ 8.000 con kit",
    ticketUrl: "https://example.com/maraton",
    social: { instagram: "https://instagram.com", web: "https://example.com" },
    picsumIds: [1050],
    occurrences: [{ from: 6, start: "08:00", end: "11:00" }],
  },
];

const PRIVATE_EVENTS: DemoEvent[] = [
  {
    title: "Show de tango en vivo: Milonga del Lago",
    summary: "Orquesta en vivo, pista de baile y clases para principiantes antes del show.",
    description:
      "La milonga vuelve a la ciudad con orquesta en vivo, DJ de tango y clase de iniciación para quienes quieran dar sus primeros pasos. Barra y menú de la casa. Capacidad limitada.",
    category: "musica",
    venue: "Salón del Club Social",
    address: "Sarmiento 214, Chascomús",
    lat: -35.5762,
    lng: -58.4331,
    isFree: false,
    priceText: "$ 5.000 anticipada",
    ticketUrl: "https://example.com/entradas-tango",
    social: {
      instagram: "https://instagram.com",
      tiktok: "https://tiktok.com",
      whatsapp: "https://wa.me/5491100000000",
    },
    picsumIds: [1080, 292],
    occurrences: [{ from: 1, start: "21:00", end: "23:59" }],
    featuredPaid: true,
  },
  {
    title: "Feria gastronómica: sabores de la región",
    summary: "Food trucks y cocineros locales con platos de campo, ahumados y dulces artesanales.",
    description:
      "Tres días de feria gastronómica en el parque frente a la laguna: asado a la estaca, empanadas, cervezas artesanales y dulces de la región. Escenario con bandas locales toda la tarde.",
    category: "gastronomia",
    venue: "Parque Costanero",
    address: "Costanera y Alvear, Chascomús",
    lat: -35.5812,
    lng: -58.4215,
    isFree: true,
    priceText: null,
    ticketUrl: null,
    social: { instagram: "https://instagram.com", facebook: "https://facebook.com" },
    picsumIds: [431, 425],
    occurrences: [
      { from: 3, start: "12:00", end: "23:00", note: "Apertura" },
      { from: 4, start: "12:00", end: "23:00" },
      { from: 5, start: "12:00", end: "20:00", note: "Cierre con bandas en vivo" },
    ],
  },
  {
    title: "Teatro independiente: «Historias del pueblo»",
    summary: "Obra de teatro con elenco local: tres historias cortas en una noche.",
    description:
      "El grupo de teatro independiente presenta «Historias del pueblo», tres piezas cortas con humor y memoria barrial. Función con subtitulado y acceso para personas con movilidad reducida.",
    category: "cultura",
    venue: "Teatro Municipal",
    address: "Mitre 342, Chascomús",
    lat: -35.5751,
    lng: -58.4318,
    isFree: false,
    priceText: "$ 3.500 general · $ 2.000 estudiantes",
    ticketUrl: "https://example.com/teatro",
    social: { facebook: "https://facebook.com" },
    picsumIds: [1029],
    occurrences: [
      { from: 8, start: "20:30", end: "22:00", note: "Función 1" },
      { from: 9, start: "20:30", end: "22:00", note: "Función 2" },
    ],
  },
  {
    // Evento completo de muestra: todos los campos cargados.
    title: "Festival de la Laguna: música, feria y sabores",
    summary:
      "Dos días de festival frente a la laguna con bandas en vivo, feria de artesanos, patio gastronómico y actividades para chicos.",
    description:
      "El festival más grande de la temporada vuelve a la costanera: escenario principal con bandas locales y regionales, feria de artesanos y emprendedores, patio de comidas con food trucks, espacio de juegos para chicos y paseos en lancha por la laguna. Entrada general con acceso a los dos días; menores de 12 años gratis. Se suspende por lluvia (fecha alternativa la semana siguiente).",
    category: "feria",
    venue: "Parque Costanero y Muelle",
    address: "Costanera y Alvear, Chascomús",
    lat: -35.5812,
    lng: -58.4215,
    isFree: false,
    priceText: "$ 7.500 dos días · Menores de 12 gratis",
    ticketUrl: "https://example.com/festival-laguna",
    social: {
      instagram: "https://instagram.com",
      facebook: "https://facebook.com",
      tiktok: "https://tiktok.com",
      web: "https://example.com/festival",
      whatsapp: "https://wa.me/5491100000000",
    },
    picsumIds: [1015, 1018, 1043],
    occurrences: [
      { from: 12, start: "16:00", end: "23:59", note: "Día 1" },
      { from: 13, start: "12:00", end: "22:00", note: "Día 2 · cierre con bandas" },
    ],
    featuredPaid: true,
    kiosk: {
      layout: "fondo_completo",
      descriptionPos: "overlay",
      accent: "#7C3AED",
      // Se reemplaza al insertar por la URL pública del bucket (video de muestra subido).
      videoUrl: "https://bucket/agenda/videos/flower.mp4",
      bgPicsumId: 1018,
      logoPicsumId: 237,
    },
    contacts: {
      name: "Producción del Festival",
      whatsapp: "5492215551234",
      phone: "+54 221 555 1234",
      email: "festival@example.com",
    },
    titleEn: "Laguna Festival: music, fair and flavors",
    summaryEn:
      "Two days of festival by the lagoon with live bands, crafts fair, food trucks and kids activities.",
    descriptionEn:
      "The biggest festival of the season returns to the waterfront: main stage with local and regional bands, crafts and makers fair, food trucks, kids area and boat rides on the lagoon. General admission covers both days; under-12s free. Postponed in case of rain.",
  },
];

async function ensureOrganizer(
  name: string,
  kind: "municipal" | "private",
): Promise<string> {
  const { data: existing } = await admin
    .from("agenda_organizers")
    .select("id")
    .eq("name", name)
    .maybeSingle();
  if (existing) return existing.id as string;
  const { data, error } = await admin
    .from("agenda_organizers")
    .insert({
      name,
      kind,
      city: "chascomus",
      contact_name: "Simulación",
      contact_email: "simulacion@example.com",
      status: "active",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "organizer");
  return data.id as string;
}

/** Sube el video de muestra (MDN, CC0) al bucket agenda y devuelve su URL pública. */
async function uploadSampleVideo(folder: string): Promise<string> {
  const path = `${folder}/videos/flower.mp4`;
  const { data: list } = await admin.storage.from("agenda").list(`${folder}/videos`);
  if (!list?.some((f) => f.name === "flower.mp4")) {
    const res = await fetch(
      "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
    );
    if (!res.ok) throw new Error(`video muestra: ${res.status}`);
    const blob = await res.arrayBuffer();
    const { error } = await admin.storage
      .from("agenda")
      .upload(path, blob, { contentType: "video/mp4", upsert: false });
    if (error && !error.message.toLowerCase().includes("already")) throw error;
  }
  return admin.storage.from("agenda").getPublicUrl(path).data.publicUrl;
}

async function uploadPhoto(picsumId: number, folder: string): Promise<string> {
  const path = `${folder}/${picsumId}.jpg`;
  const { data: list } = await admin.storage.from("agenda").list(folder);
  if (list?.some((f) => f.name === `${picsumId}.jpg`)) return path;

  const res = await fetch(`https://picsum.photos/id/${picsumId}/1200/800`);
  if (!res.ok) throw new Error(`picsum ${picsumId}: ${res.status}`);
  const blob = await res.arrayBuffer();
  const { error } = await admin.storage
    .from("agenda")
    .upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error && !error.message.toLowerCase().includes("already")) {
    throw error;
  }
  return path;
}

async function main() {
  const { data: hotel } = await admin
    .from("hotels")
    .select("id, enabled_modules, settings, city")
    .eq("slug", HOTEL_SLUG)
    .single();
  if (!hotel) throw new Error("hotel demo no encontrado");

  const muniId = await ensureOrganizer("Municipalidad de Chascomús", "municipal");
  const privId = await ensureOrganizer("Productora del Lago", "private");

  // Idempotente: borrar los eventos simulados previos de estos organizadores.
  await admin.from("agenda_events").delete().in("organizer_id", [muniId, privId]);

  // Activar módulo Agenda y ciudad en el hotel demo.
  const modules = Array.from(new Set([...(hotel.enabled_modules ?? []), "agenda"]));
  await admin
    .from("hotels")
    .update({
      city: "chascomus",
      enabled_modules: modules,
      settings: { ...(hotel.settings ?? {}), modules_configured: true },
    })
    .eq("id", hotel.id);

  let firstPrivateId: string | null = null;

  async function insertEvents(organizerId: string, events: DemoEvent[], isPrivate: boolean) {
    for (const ev of events) {
      const { data: created, error } = await admin
        .from("agenda_events")
        .insert({
          organizer_id: organizerId,
          city: "chascomus",
          title: ev.title,
          summary: ev.summary,
          description: ev.description,
          category: ev.category,
          venue_name: ev.venue,
          address: ev.address,
          latitude: ev.lat,
          longitude: ev.lng,
          is_free: ev.isFree,
          price_text: ev.priceText,
          ticket_url: ev.ticketUrl,
          social_links: ev.social,
          title_en: ev.titleEn ?? null,
          summary_en: ev.summaryEn ?? null,
          description_en: ev.descriptionEn ?? null,
          contact_name: ev.contacts?.name ?? null,
          contact_whatsapp: ev.contacts?.whatsapp ?? null,
          contact_phone: ev.contacts?.phone ?? null,
          contact_email: ev.contacts?.email ?? null,
          show_whatsapp: Boolean(ev.contacts?.whatsapp),
          show_phone: Boolean(ev.contacts?.phone),
          show_email: Boolean(ev.contacts?.email),
          status: "published",
          published_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (error || !created) throw new Error(error?.message ?? "event");
      const eventId = created.id as string;
      if (isPrivate && !firstPrivateId) firstPrivateId = eventId;

      await admin.from("agenda_event_occurrences").insert(
        ev.occurrences.map((occ) => ({
          event_id: eventId,
          starts_at: artIso(occ.from, occ.start),
          ends_at: artIso(occ.from, occ.end),
          note: occ.note ?? null,
        })),
      );

      const folder = `simulacion/${organizerId.slice(0, 8)}`;
      const images = [];
      for (let i = 0; i < ev.picsumIds.length; i++) {
        images.push({
          event_id: eventId,
          storage_path: await uploadPhoto(ev.picsumIds[i], folder),
          alt_text: `Foto ilustrativa de ${ev.title}`,
          sort_order: i,
        });
      }
      if (images.length > 0) await admin.from("agenda_event_images").insert(images);

      if (ev.kiosk) {
        const videoUrl = await uploadSampleVideo(folder);
        await admin
          .from("agenda_events")
          .update({
            kiosk_layout: ev.kiosk.layout,
            kiosk_description_pos: ev.kiosk.descriptionPos,
            kiosk_accent_color: ev.kiosk.accent,
            kiosk_video_url: videoUrl,
            video_url: videoUrl,
            kiosk_bg_path: await uploadPhoto(ev.kiosk.bgPicsumId, folder),
            kiosk_logo_path: await uploadPhoto(ev.kiosk.logoPicsumId, folder),
          })
          .eq("id", eventId);
      }
      if (ev.featuredPaid) {
        await admin.from("agenda_featured").insert({
          event_id: eventId,
          from_date: dayOffsetDate(-1),
          to_date: dayOffsetDate(5),
        });
      }
      console.log(`  publicado: ${ev.title}`);
    }
  }

  console.log("Municipalidad de Chascomús:");
  await insertEvents(muniId, MUNICIPAL_EVENTS, false);
  console.log("Productora del Lago (privado, destacado pago en el show de tango):");
  await insertEvents(privId, PRIVATE_EVENTS, true);

  // Destacado propio del hotel demo: el show de tango también destacado acá.
  if (firstPrivateId) {
    await admin.from("agenda_hotel_highlights").upsert({
      hotel_id: hotel.id,
      event_id: firstPrivateId,
    });
  }

  console.log(
    ECOK_DONE,
  );
}

const ECOK_DONE = "Agenda simulada lista en /h/demo-giraldilla/agenda";

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

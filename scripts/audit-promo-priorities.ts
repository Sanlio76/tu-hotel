/**
 * Auditoría de solo lectura de prioridades de promos (M9, paso 1).
 *
 * Cuenta por hotel las promos activas fuera del rango 0–10 y los pares que
 * hoy se distinguen solo por valores fuera de ese rango (al clampear a
 * 0–10 empatarían y el ganador pasaría a definirse por fecha de creación,
 * como en `room_stay_quote_people`: prioridad desc, created_at desc).
 * Además detalla la configuración de las promos del hotel demo.
 * No escribe nada en la base. Uso: npm run audit:promos
 */
import { existsSync } from "node:fs";

import { Client } from "pg";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Falta DATABASE_URL en .env.local. Ver docs/04_ENTORNOS_Y_STAGING.md.");
  process.exit(1);
}

type Promo = {
  id: string;
  hotel_id: string;
  slug: string;
  name: string;
  kind: string;
  priority: number;
  starts_on: string | null;
  ends_on: string | null;
  min_nights: number | null;
  package_nights: number | null;
  package_price_cents: number | null;
  discount_percent: number | null;
  extra_nights: string | null;
  date_basis: string | null;
  created_at: string;
  rate_count: number;
};

const clamp10 = (p: number) => Math.min(10, Math.max(0, p));
const pesos = (cents: number | null) =>
  cents === null ? "—" : `$${(cents / 100).toLocaleString("es-AR")}`;
const fecha = (d: string | null) => (d ? String(d).slice(0, 10) : "sin fin");

function winner(a: Promo, b: Promo, clamped: boolean): Promo {
  const pa = clamped ? clamp10(a.priority) : a.priority;
  const pb = clamped ? clamp10(b.priority) : b.priority;
  if (pa !== pb) return pa > pb ? a : b;
  if (a.created_at !== b.created_at) return a.created_at > b.created_at ? a : b;
  return a.id > b.id ? a : b;
}

async function main() {
  const cs = connectionString;
  if (!cs) throw new Error("Falta DATABASE_URL en .env.local.");
  const client = new Client({
    connectionString: cs,
    ssl: cs.includes("supabase.co") || cs.includes("supabase.com") ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();
  try {
    const { rows: hotels } = await client.query<{ id: string; slug: string }>(
      "select id, slug from public.hotels order by slug",
    );
    const { rows: promos } = await client.query<Promo>(
      `select p.id, p.hotel_id, h.slug, p.name, p.kind, p.priority,
              p.starts_on, p.ends_on, p.min_nights, p.package_nights,
              p.package_price_cents, p.discount_percent, p.extra_nights, p.date_basis,
              p.created_at,
              (select count(*)::int from public.promo_rates pr where pr.promo_id = p.id) as rate_count
       from public.promos p
       join public.hotels h on h.id = p.hotel_id
       where p.archived_at is null
       order by h.slug, p.priority desc, p.created_at desc`,
    );

    console.log("Prioridades de promos activas (paso 1 de M9 — solo lectura):\n");
    let totActivas = 0;
    let totNeg = 0;
    let totMay10 = 0;
    let totPierden = 0;
    let totCambian = 0;
    for (const hotel of hotels) {
      const list = promos.filter((p) => p.hotel_id === hotel.id);
      const neg = list.filter((p) => p.priority < 0).length;
      const may10 = list.filter((p) => p.priority > 10).length;
      const enRango = list.length - neg - may10;
      let pierden = 0;
      let cambian = 0;
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i];
          const b = list[j];
          if (clamp10(a.priority) === clamp10(b.priority) && a.priority !== b.priority) pierden += 1;
          if (winner(a, b, false).id !== winner(a, b, true).id) cambian += 1;
        }
      }
      totActivas += list.length;
      totNeg += neg;
      totMay10 += may10;
      totPierden += pierden;
      totCambian += cambian;
      console.log(
        `${hotel.slug}: activas=${list.length} | <0: ${neg} | >10: ${may10} | 0-10: ${enRango} | pares que pierden distinción al clampear: ${pierden} | pares cuyo ganador cambiaría: ${cambian}`,
      );
    }
    console.log(
      `\nTOTAL: activas=${totActivas} <0=${totNeg} >10=${totMay10} pierdenDistincion=${totPierden} cambianGanador=${totCambian}`,
    );

    const demo = hotels.find((h) => h.slug === "demo-giraldilla");
    if (demo) {
      const demoPromos = promos.filter((p) => p.hotel_id === demo.id);
      const { rows: archivedRows } = await client.query<{ n: number }>(
        "select count(*)::int as n from public.promos where hotel_id = $1 and archived_at is not null",
        [demo.id],
      );
      console.log(`\nPromos del hotel demo (activas=${demoPromos.length}, archivadas=${archivedRows[0].n}):`);
      for (const p of demoPromos) {
        const kindText =
          p.kind === "discount"
            ? `descuento ${p.discount_percent ?? "—"}%`
            : `paquete ${p.package_nights ?? "—"} noches × ${pesos(p.package_price_cents)} (${p.extra_nights ?? "—"})`;
        console.log(
          `- ${p.name} | ${p.kind} (${kindText}) | prioridad=${p.priority} | vigencia ${fecha(p.starts_on)} a ${fecha(p.ends_on)} | min. noches=${p.min_nights ?? "—"} | base=${p.date_basis ?? "—"} | tarifas ligadas=${p.rate_count}`,
        );
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

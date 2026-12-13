import { createAdminClient } from "@/lib/supabase/admin";
import { parseDolarApi } from "@/lib/usd-alert";

/**
 * Lectura de DolarApi (D-199, E.132): fuente gratuita y sin clave elegida por
 * el responsable. Solo lectura; se guarda la última cotización por tipo en
 * `usd_quotes` (común a todos los hoteles) y se refresca como mucho una vez por
 * hora. Si la fuente falla, queda el último dato con su fecha y el hotel puede
 * cargar uno a mano.
 */

const DOLARAPI_URL = "https://dolarapi.com/v1/dolares";
const REFRESH_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 5000;

export async function refreshUsdQuotesIfStale(): Promise<{ refreshed: boolean; failed: boolean }> {
  // Nunca rompe la página: cualquier falla queda como «la fuente no respondió».
  try {
    return await refresh();
  } catch {
    return { refreshed: false, failed: true };
  }
}

async function refresh(): Promise<{ refreshed: boolean; failed: boolean }> {
  const admin = createAdminClient();
  const { data: last } = await admin
    .from("usd_quotes")
    .select("fetched_at")
    .order("fetched_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last && Date.now() - new Date(last.fetched_at as string).getTime() < REFRESH_MS) {
    return { refreshed: false, failed: false };
  }
  {
    const response = await fetch(DOLARAPI_URL, {
      headers: { accept: "application/json", "user-agent": "tuhotel" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return { refreshed: false, failed: true };
    const rows = parseDolarApi(await response.json());
    if (rows.length === 0) return { refreshed: false, failed: true };
    const fetchedAt = new Date().toISOString();
    const { error } = await admin
      .from("usd_quotes")
      .upsert(rows.map((r) => ({ ...r, fetched_at: fetchedAt, source: "dolarapi" })), { onConflict: "kind" });
    return { refreshed: !error, failed: Boolean(error) };
  }
}

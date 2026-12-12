/**
 * Geocodificación en el servidor (una sola vez al guardar un evento):
 * Nominatim con User-Agent identificable y, como máximo, 1 pedido por segundo
 * (cola en proceso). El navegador NUNCA consulta Nominatim.
 */

type GeocodeResult = { lat: number; lng: number } | null;

let queue: Promise<unknown> = Promise.resolve();
let lastCallAt = 0;

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function geocodeAddress(query: string): Promise<GeocodeResult> {
  const q = query.trim();
  if (!q) return null;

  const run = async (): Promise<GeocodeResult> => {
    const waitMs = 1100 - (Date.now() - lastCallAt);
    if (waitMs > 0) await sleep(waitMs);
    lastCallAt = Date.now();
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`,
        {
          headers: {
            accept: "application/json",
            "user-agent": "tuhotel-plataforma/0.1 (agenda; geocodificacion al guardar)",
          },
        },
      );
      if (!res.ok) return null;
      const hits = (await res.json()) as Array<{ lat: string; lon: string }>;
      const hit = hits?.[0];
      if (!hit) return null;
      const lat = Number(hit.lat);
      const lng = Number(hit.lon);
      return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    } catch {
      return null;
    }
  };

  const next = queue.then(run, run);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

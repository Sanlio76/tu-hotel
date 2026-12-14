/**
 * «Cargar varias a la vez» (E.137): códigos de habitación de un rango numérico,
 * por ejemplo 101 a 110. Función pura: la usan la acción del servidor y las pruebas.
 */

export const MAX_ROOMS_PER_RANGE = 50;

export type RoomRangeResult = { ok: true; codes: string[] } | { ok: false; error: string };

export function roomCodeRange(fromRaw: string, toRaw: string): RoomRangeResult {
  const fromText = fromRaw.trim();
  const toText = toRaw.trim();
  if (!/^\d{1,6}$/.test(fromText) || !/^\d{1,6}$/.test(toText)) {
    return { ok: false, error: "«Desde» y «Hasta» tienen que ser números enteros (ej. 101 y 110)." };
  }
  const from = Number(fromText);
  const to = Number(toText);
  if (to < from) {
    return { ok: false, error: "«Hasta» tiene que ser mayor o igual que «Desde»." };
  }
  const count = to - from + 1;
  if (count > MAX_ROOMS_PER_RANGE) {
    return {
      ok: false,
      error: `Son ${count} habitaciones: se cargan hasta ${MAX_ROOMS_PER_RANGE} por vez.`,
    };
  }
  // Con ceros a la izquierda («01» a «12») se respeta el ancho escrito.
  const width = fromText.startsWith("0") && fromText.length > 1 ? fromText.length : 0;
  const codes: string[] = [];
  for (let n = from; n <= to; n++) codes.push(String(n).padStart(width, "0"));
  return { ok: true, codes };
}

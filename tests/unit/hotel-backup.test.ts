import { describe, expect, it } from "vitest";

import {
  BACKUP_PAGE_SIZE,
  BACKUP_SECTIONS,
  hotelBackupChunks,
  scrubBackupValue,
  type BackupSection,
} from "@/lib/hotel-backup";

/**
 * Respaldo del hotel (M11): paginación más allá de las 1000 filas que corta
 * PostgREST, redacción de secretos y forma del JSON por partes.
 */

describe("scrubBackupValue", () => {
  it("redacta tokens, secretos, PINs e IPs en cualquier nivel, y conserva el resto", () => {
    const out = scrubBackupValue({
      access_token: "mp-token",
      webhook_secret: "whsec",
      charge_pin_hash: "hash",
      charge_pin_pending: true,
      checkin_token: "tok",
      code_hash: "ch",
      ip_address: "1.2.3.4",
      name: "Cuenta",
      settings: { wifi_password: "del-hotel", deep: [{ token: "t", v: 2 }] },
      list: ["a", { refresh_token_secret_id: "s3", ok: 1 }],
    }) as Record<string, unknown>;

    for (const key of [
      "access_token",
      "webhook_secret",
      "charge_pin_hash",
      "charge_pin_pending",
      "checkin_token",
      "code_hash",
      "ip_address",
    ]) {
      expect(out[key], key).toBe("[redacted]");
    }
    expect(out.name).toBe("Cuenta");
    const settings = out.settings as Record<string, unknown>;
    expect(settings.wifi_password).toBe("del-hotel");
    expect((settings.deep as Array<Record<string, unknown>>)[0].token).toBe("[redacted]");
    expect((settings.deep as Array<Record<string, unknown>>)[0].v).toBe(2);
    const list = out.list as Array<Record<string, unknown>>;
    expect(list[1].refresh_token_secret_id).toBe("[redacted]");
    expect(list[1].ok).toBe(1);
    // Un secreto ausente (null) se conserva tal cual: no hay nada que redactar.
    expect((scrubBackupValue({ access_token: null }) as Record<string, unknown>).access_token).toBeNull();
  });
});

describe("hotelBackupChunks", () => {
  it("pagina una sección de más de 1000 filas sin perder ninguna y cierra el JSON", async () => {
    const total = 2 * BACKUP_PAGE_SIZE + 500;
    const reservas = Array.from({ length: total }, (_, i) => ({
      id: `r${String(i).padStart(4, "0")}`,
      hotel_id: "hotel-1",
      access_token: `tok-${i}`,
    }));
    const calls: Array<{ key: string; offset: number; limit: number }> = [];

    const fetchPage = async (section: BackupSection, offset: number, limit: number) => {
      calls.push({ key: section.key, offset, limit });
      if (section.key === "configuracion") {
        return [{ id: "hotel-1", slug: "demo", name: "Demo", settings: { wifi_password: "w" } }];
      }
      if (section.key !== "reservas") return [];
      return reservas.slice(offset, offset + limit);
    };

    let text = "";
    for await (const chunk of hotelBackupChunks(
      {
        fetchPage,
        listFiles: async () => [
          {
            bucket: "website",
            path: "hotel-1/foto.jpg",
            url: "https://cdn.example/hotel-1/foto.jpg",
            size: 123,
            mimetype: "image/jpeg",
            created_at: null,
            updated_at: null,
          },
        ],
      },
      {
        hotel: { id: "hotel-1", slug: "demo", name: "Demo" },
        generado_por: "user-1",
        generado_at: "2026-12-16T12:00:00.000Z",
      },
    )) {
      text += chunk;
    }

    const parsed = JSON.parse(text) as Record<string, unknown>;
    expect(parsed.meta).toMatchObject({
      formato: "tuhotel-respaldo",
      version: 1,
      hotel: { id: "hotel-1", slug: "demo" },
      generado_por: "user-1",
    });
    expect(String((parsed.meta as Record<string, unknown>).aviso)).toContain("datos personales");

    const outReservas = parsed.reservas as Array<Record<string, unknown>>;
    expect(outReservas).toHaveLength(total);
    expect(outReservas[0].id).toBe("r0000");
    expect(outReservas[total - 1].id).toBe(`r${total - 1}`);
    expect(outReservas.every((r) => r.hotel_id === "hotel-1")).toBe(true);
    expect(outReservas.every((r) => r.access_token === "[redacted]")).toBe(true);
    expect(text).not.toContain("tok-");

    // Todas las secciones del manifiesto + archivos, presentes como arreglos.
    for (const section of BACKUP_SECTIONS) {
      expect(Array.isArray(parsed[section.key]), section.key).toBe(true);
    }
    expect(parsed.configuracion).toHaveLength(1);
    expect(parsed.archivos).toEqual([
      expect.objectContaining({ path: "hotel-1/foto.jpg", url: "https://cdn.example/hotel-1/foto.jpg" }),
    ]);

    // Las páginas pedidas avanzan de a BACKUP_PAGE_SIZE y no se pide de más.
    expect(calls.filter((c) => c.key === "reservas").map((c) => c.offset)).toEqual([
      0,
      BACKUP_PAGE_SIZE,
      2 * BACKUP_PAGE_SIZE,
    ]);
    expect(calls.every((c) => c.limit === BACKUP_PAGE_SIZE)).toBe(true);
  });

  it("una sección vacía sale como arreglo vacío y el JSON sigue siendo válido", async () => {
    let text = "";
    for await (const chunk of hotelBackupChunks(
      { fetchPage: async () => [], listFiles: async () => [] },
      {
        hotel: { id: "h", slug: "s", name: "N" },
        generado_por: null,
        generado_at: "2026-12-16T12:00:00.000Z",
      },
    )) {
      text += chunk;
    }
    const parsed = JSON.parse(text) as Record<string, unknown>;
    expect(parsed.reservas).toEqual([]);
    expect(parsed.archivos).toEqual([]);
  });
});

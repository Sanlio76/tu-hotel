import { describe, expect, it } from "vitest";

import { MAX_ROOM_PHOTOS, categoryPhotoUrl, groupRoomPhotos, isValidPhotoUrl } from "@/lib/room-category";

describe("isValidPhotoUrl", () => {
  it("acepta http y https", () => {
    expect(isValidPhotoUrl("http://ejemplo.com/foto.jpg")).toBe(true);
    expect(isValidPhotoUrl("https://cdn.ejemplo.com/foto.webp")).toBe(true);
  });

  it("rechaza esquemas no web, vacío y URLs largas", () => {
    expect(isValidPhotoUrl("ftp://ejemplo.com/foto.jpg")).toBe(false);
    expect(isValidPhotoUrl("javascript:alert(1)")).toBe(false);
    expect(isValidPhotoUrl("   ")).toBe(false);
    expect(isValidPhotoUrl(`https://ejemplo.com/${"a".repeat(500)}`)).toBe(false);
  });

  it("tolera espacios alrededor", () => {
    expect(isValidPhotoUrl("  https://ejemplo.com/foto.jpg  ")).toBe(true);
  });
});

describe("categoryPhotoUrl", () => {
  it("usa la foto cargada por el hotel", () => {
    expect(
      categoryPhotoUrl({ code: "doble", photo_url: "https://ejemplo.com/doble.jpg" }),
    ).toBe("https://ejemplo.com/doble.jpg");
  });

  it("cae al placeholder si no hay foto o es inválida", () => {
    expect(categoryPhotoUrl({ code: "triple", photo_url: null })).toBe(
      "https://picsum.photos/seed/habitacion-triple/800/500",
    );
    expect(categoryPhotoUrl({ code: "triple", photo_url: "no-es-url" })).toBe(
      "https://picsum.photos/seed/habitacion-triple/800/500",
    );
  });
});

describe("groupRoomPhotos (E.154)", () => {
  const url = (n: number) => `https://cdn.ejemplo.com/hab-${n}.jpg`;

  it("agrupa por tipo en el orden recibido", () => {
    const out = groupRoomPhotos(
      [
        { category_id: "doble", photo_url: url(1) },
        { category_id: "suite", photo_url: url(2) },
        { category_id: "doble", photo_url: url(3) },
      ],
      new Map(),
    );
    expect(out.get("doble")).toEqual([url(1), url(3)]);
    expect(out.get("suite")).toEqual([url(2)]);
  });

  it("descarta inválidas, repetidas, sin tipo y la misma foto del tipo", () => {
    const out = groupRoomPhotos(
      [
        { category_id: "doble", photo_url: "javascript:alert(1)" },
        { category_id: "doble", photo_url: null },
        { category_id: null, photo_url: url(9) },
        { category_id: "doble", photo_url: ` ${url(1)} ` },
        { category_id: "doble", photo_url: url(1) },
        { category_id: "doble", photo_url: url(5) },
      ],
      new Map([["doble", url(5)]]),
    );
    expect(out.get("doble")).toEqual([url(1)]);
    expect(out.size).toBe(1);
  });

  it(`muestra hasta ${MAX_ROOM_PHOTOS} por tipo`, () => {
    const rooms = Array.from({ length: MAX_ROOM_PHOTOS + 3 }, (_, i) => ({ category_id: "doble", photo_url: url(i) }));
    expect(groupRoomPhotos(rooms, new Map()).get("doble")).toHaveLength(MAX_ROOM_PHOTOS);
  });
});

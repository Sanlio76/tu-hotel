import { describe, expect, it } from "vitest";

import { categoryPhotoUrl, isValidPhotoUrl } from "@/lib/room-category";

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

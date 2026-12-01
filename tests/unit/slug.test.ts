import { describe, expect, it } from "vitest";

import { isValidSlug } from "@/lib/slug";

describe("isValidSlug", () => {
  it("acepta slugs de hotel válidos", () => {
    expect(isValidSlug("demo-giraldilla")).toBe(true);
    expect(isValidSlug("ho")).toBe(true);
    expect(isValidSlug("hotel-2026")).toBe(true);
    expect(isValidSlug("hotel-")).toBe(true); // coincide con la restricción de la BD
  });

  it("rechaza valores que no pueden usarse en una ruta segura", () => {
    for (const value of [
      "",
      "Demo-Giraldilla",
      "-hotel",
      "h",
      "hotel_1",
      "https://ejemplo.com/hotel",
      "../../admin",
      "a".repeat(64),
      null,
      42,
    ]) {
      expect(isValidSlug(value)).toBe(false);
    }
  });
});

import { describe, expect, it } from "vitest";

import {
  filterSearchOptions,
  normalizeSearchText,
  type SearchSelectOption,
} from "@/components/ui/search-select";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

const OPTIONS: SearchSelectOption[] = [
  { value: "101", label: "101", description: "Habitación Doble", keywords: "doble" },
  { value: "47", label: "47", description: "Suite", keywords: "suite lujo", badge: "Libre" },
  { value: "102", label: "102", description: "Habitación Doble", keywords: "doble" },
  { value: "g1", label: "María José Gómez", keywords: "maria gomez maria@example.com" },
];

describe("filterSearchOptions", () => {
  it("filtra sin distinguir acentos ni mayúsculas", () => {
    expect(normalizeSearchText("  María   JOSÉ ")).toBe("maria jose");
    expect(filterSearchOptions(OPTIONS, "MARIA").map((o) => o.value)).toEqual(["g1"]);
    expect(filterSearchOptions(OPTIONS, "suite").map((o) => o.value)).toEqual(["47"]);
  });

  it("busca por palabras clave extra además de la etiqueta", () => {
    expect(filterSearchOptions(OPTIONS, "lujo").map((o) => o.value)).toEqual(["47"]);
    expect(filterSearchOptions(OPTIONS, "example.com").map((o) => o.value)).toEqual([
      "g1",
    ]);
  });

  it("sin consulta devuelve las primeras opciones hasta el límite", () => {
    expect(filterSearchOptions(OPTIONS, "", 2).map((o) => o.value)).toEqual([
      "101",
      "47",
    ]);
    expect(filterSearchOptions(OPTIONS, "doble", 1)).toHaveLength(1);
  });

  it("el valor oculto viaja en el input hidden del componente", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/components/ui/search-select.tsx", "utf8");
    expect(source).toContain('type="hidden"');
    expect(source).toContain("value={selectedValue}");
    expect(source).toContain('role="combobox"');
    expect(source).toContain('role="listbox"');
  });
});

describe("parsePagination", () => {
  it("lee la página y calcula el rango", () => {
    expect(parsePagination({ page: "3" }, 25)).toEqual({
      page: 3,
      pageSize: 25,
      from: 50,
      to: 75,
    });
    expect(parsePagination({}, 10).page).toBe(1);
    expect(parsePagination({ page: "abc" }, 10).page).toBe(1);
    expect(totalPagesFor(101, 25)).toBe(5);
    expect(totalPagesFor(0, 25)).toBe(1);
  });
});

describe("sanitizeIlike", () => {
  it("conserva el guion bajo escapado para ILIKE", () => {
    expect(sanitizeIlike("pos_sale")).toBe("pos\\_sale");
    expect(sanitizeIlike("  charge_pin_failed  ")).toBe("charge\\_pin\\_failed");
  });

  it("neutraliza % y \\ para que no actúen como comodín/escape", () => {
    expect(sanitizeIlike("100%")).toBe("100");
    expect(sanitizeIlike("a\\b")).toBe("ab");
    expect(sanitizeIlike("a_b%c\\d")).toBe("a\\_bcd");
  });
});

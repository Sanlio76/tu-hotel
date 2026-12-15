import { describe, expect, it } from "vitest";

import { formatPdfSize, parseGuestRulesPdf } from "@/lib/guest-rules-pdf";
import { validatePdf } from "@/lib/pdf-upload";

function fakeFile(
  content: string | Uint8Array,
  opts: { name?: string; type?: string } = {},
) {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  return {
    name: opts.name ?? "reglas.pdf",
    type: opts.type ?? "application/pdf",
    size: bytes.length,
    arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  };
}

describe("validatePdf", () => {
  it("acepta un PDF real", async () => {
    const r = await validatePdf(fakeFile("%PDF-1.4\ncontenido"));
    expect(r.ok).toBe(true);
  });

  it("rechaza un archivo que no es PDF aunque se llame .pdf y diga application/pdf", async () => {
    const r = await validatePdf(fakeFile("esto no es un pdf"));
    expect(r.ok).toBe(false);
  });

  it("rechaza tipo o extensión distintos", async () => {
    expect((await validatePdf(fakeFile("%PDF-1.4", { type: "text/plain" }))).ok).toBe(false);
    expect((await validatePdf(fakeFile("%PDF-1.4", { name: "reglas.txt" }))).ok).toBe(false);
  });

  it("rechaza más de 10 MB", async () => {
    const bytes = new Uint8Array(10 * 1024 * 1024 + 1);
    bytes.set(new TextEncoder().encode("%PDF-"));
    const r = await validatePdf(fakeFile(bytes));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("10 MB");
  });
});

describe("parseGuestRulesPdf", () => {
  const valido = {
    url: "https://xyz.supabase.co/storage/v1/object/public/website/h1/reglas/1-reglas.pdf",
    path: "h1/reglas/1-reglas.pdf",
    name: "Reglas del hotel.pdf",
    size: 2048,
    updated_at: "2026-12-14T10:00:00.000Z",
  };

  it("acepta un objeto completo", () => {
    expect(parseGuestRulesPdf(valido)).toEqual(valido);
  });

  it("descarta formas inválidas", () => {
    expect(parseGuestRulesPdf(null)).toBeNull();
    expect(parseGuestRulesPdf("url")).toBeNull();
    expect(parseGuestRulesPdf({ ...valido, url: "http://inseguro/x.pdf" })).toBeNull();
    expect(parseGuestRulesPdf({ ...valido, path: "../fuera.pdf" })).toBeNull();
    expect(parseGuestRulesPdf({ ...valido, size: 0 })).toBeNull();
    expect(parseGuestRulesPdf({ ...valido, size: 11 * 1024 * 1024 })).toBeNull();
    expect(parseGuestRulesPdf({ ...valido, updated_at: "no-es-fecha" })).toBeNull();
  });
});

describe("formatPdfSize", () => {
  it("muestra B, KB y MB", () => {
    expect(formatPdfSize(512, "es")).toBe("512 B");
    expect(formatPdfSize(2048, "es")).toBe("2 KB");
    expect(formatPdfSize(2 * 1024 * 1024, "en")).toBe("2 MB");
  });
});

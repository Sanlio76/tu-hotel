import { describe, expect, it } from "vitest";

import {
  MAX_UPLOAD_BYTES,
  safeUploadName,
  validateImage,
} from "@/lib/image-upload";

function pngBytes(): ArrayBuffer {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
    .buffer as ArrayBuffer;
}

function jpegBytes(): ArrayBuffer {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]).buffer as ArrayBuffer;
}

function webpBytes(): ArrayBuffer {
  return new TextEncoder().encode("RIFF----WEBPVP8 ").buffer as ArrayBuffer;
}

function gifBytes(): ArrayBuffer {
  return new TextEncoder().encode("GIF89a----").buffer as ArrayBuffer;
}

describe("validateImage", () => {
  it("acepta PNG, JPG, WebP y GIF reales", async () => {
    const casos: Array<[string, string, ArrayBuffer, string]> = [
      ["foto.png", "image/png", pngBytes(), "png"],
      ["foto.jpg", "image/jpeg", jpegBytes(), "jpg"],
      ["foto.webp", "image/webp", webpBytes(), "webp"],
      ["foto.gif", "image/gif", gifBytes(), "gif"],
    ];
    for (const [name, type, bytes, extension] of casos) {
      expect(await validateImage(new File([bytes], name, { type }))).toEqual({
        ok: true,
        mime: type,
        extension,
      });
    }
  });

  it("rechaza HTML con MIME falso de imagen", async () => {
    const archivo = new File([new TextEncoder().encode("<script>alert(1)</script>")], "foto.png", {
      type: "image/png",
    });
    expect((await validateImage(archivo)).ok).toBe(false);
  });

  it("rechaza MIME no imagen aunque los bytes sean PNG", async () => {
    expect(
      (await validateImage(new File([pngBytes()], "foto.png", { type: "application/pdf" }))).ok,
    ).toBe(false);
  });

  it("rechaza SVG (puede contener scripts)", async () => {
    expect(
      (
        await validateImage(
          new File([new TextEncoder().encode("<svg/>")], "x.svg", { type: "image/svg+xml" }),
        )
      ).ok,
    ).toBe(false);
  });

  it("rechaza archivos por encima del límite", async () => {
    expect(
      await validateImage({
        name: "foto.png",
        type: "image/png",
        size: MAX_UPLOAD_BYTES + 1,
        arrayBuffer: async () => new ArrayBuffer(0),
      }),
    ).toEqual({ ok: false, error: "El archivo supera los 5 MB." });
  });
});

describe("safeUploadName", () => {
  it("elimina separadores, puntos iniciales y caracteres raros", () => {
    expect(safeUploadName("../../foto vizcacha!.PNG")).toBe("foto-vizcacha.PNG");
  });

  it("devuelve un nombre por defecto si no queda nada", () => {
    expect(safeUploadName("////")).toBe("imagen");
  });
});

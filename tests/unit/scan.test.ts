import { describe, expect, it } from "vitest";

import { parseScannedText } from "@/lib/scan";

describe("parseScannedText", () => {
  it("lee el código de la URL de recepción", () => {
    expect(
      parseScannedText(
        "https://plataforma.example.com/dashboard/h1/reception?code=RG-000123",
      ),
    ).toEqual({ kind: "code", code: "RG-000123" });
  });

  it("lee el token del pase de check-in", () => {
    expect(
      parseScannedText(
        "https://hotelh.example.com/h/demo/checkin/123e4567-e89b-12d3-a456-426614174000",
      ),
    ).toEqual({
      kind: "token",
      token: "123e4567-e89b-12d3-a456-426614174000",
    });
  });

  it("acepta un código de reserva suelto", () => {
    expect(parseScannedText("  RG-000123 ")).toEqual({
      kind: "code",
      code: "RG-000123",
    });
  });

  it("rechaza textos que no son un pase ni un código", () => {
    expect(parseScannedText("hello world this is not a code")).toEqual({
      kind: "invalid",
    });
    expect(parseScannedText("")).toEqual({ kind: "invalid" });
  });
});

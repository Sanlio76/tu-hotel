import { describe, expect, it } from "vitest";

import { can, canAny, type PermissionGrant } from "@/lib/permissions";

const reception: PermissionGrant[] = [
  { module: "bookings", action: "view" },
  { module: "bookings", action: "create" },
  { module: "rooms", action: "view" },
];

describe("can()", () => {
  it("concede una acción explícita", () => {
    expect(can(reception, "bookings", "create")).toBe(true);
  });

  it("niega una acción no concedida", () => {
    expect(can(reception, "bookings", "cancel")).toBe(false);
  });

  it("manage implica todas las acciones del módulo", () => {
    const grants: PermissionGrant[] = [{ module: "staff", action: "manage" }];
    expect(can(grants, "staff", "view")).toBe(true);
    expect(can(grants, "staff", "manage")).toBe(true);
  });

  it("manage no se filtra a otros módulos", () => {
    const grants: PermissionGrant[] = [{ module: "staff", action: "manage" }];
    expect(can(grants, "payments", "view")).toBe(false);
  });

  it("sin permisos, niega todo", () => {
    expect(can([], "bookings", "view")).toBe(false);
  });
});

describe("canAny()", () => {
  it("alcanza con un permiso del conjunto", () => {
    expect(
      canAny(reception, [
        { module: "payments", action: "view" },
        { module: "bookings", action: "view" },
      ]),
    ).toBe(true);
  });

  it("devuelve false si no hay coincidencias", () => {
    expect(
      canAny(reception, [{ module: "payments", action: "create" }]),
    ).toBe(false);
  });
});

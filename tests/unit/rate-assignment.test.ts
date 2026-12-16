import { describe, expect, it } from "vitest";

import {
  findRateConflicts,
  formatRateConflicts,
  type RateAssignmentItem,
} from "@/lib/rate-assignment";

const room = (code: string, rateId: string | null, rateName: string | null): RateAssignmentItem => ({
  id: `room-${code}`,
  label: code,
  kind: "room",
  currentRateId: rateId,
  currentRateName: rateName,
});
const category = (name: string, rateId: string | null, rateName: string | null): RateAssignmentItem => ({
  id: `cat-${name}`,
  label: name,
  kind: "category",
  currentRateId: rateId,
  currentRateName: rateName,
});

describe("findRateConflicts", () => {
  it("marca solo a los que ya usan OTRA tarifa (no a los sin tarifa ni a los que ya usan esta)", () => {
    const selected = [
      room("2", "rate-a", "Entre semana"),
      room("6", "rate-a", "Entre semana"),
      room("7", null, null),
      room("8", "rate-b", "Fin de semana"),
      category("Doble", "rate-b", "Fin de semana"),
    ];
    const conflicts = findRateConflicts(selected, "rate-b");
    expect(conflicts.map((c) => c.label)).toEqual(["2", "6"]);
  });

  it("sin conflictos cuando todo lo marcado está libre o ya usa la tarifa destino", () => {
    const selected = [room("2", null, null), category("Doble", "rate-b", "Fin de semana")];
    expect(findRateConflicts(selected, "rate-b")).toEqual([]);
  });
});

describe("formatRateConflicts", () => {
  it("redacta el aviso con las habitaciones afectadas y las dos tarifas", () => {
    const conflicts = [room("2", "a", "Entre semana"), room("6", "a", "Entre semana"), room("7", "a", "Entre semana")];
    expect(formatRateConflicts(conflicts, "Fin de semana")).toBe(
      "Las habitaciones 2, 6 y 7 ya usan “Entre semana”. Si seguís, pasan a usar “Fin de semana”.",
    );
  });

  it("singular y tipos de habitación", () => {
    expect(formatRateConflicts([room("2", "a", "Entre semana")], "Fin de semana")).toBe(
      "La habitación 2 ya usa “Entre semana”. Si seguís, pasa a usar “Fin de semana”.",
    );
    expect(
      formatRateConflicts(
        [category("Doble", "a", "Entre semana"), category("Triple", "a", "Entre semana")],
        "Fin de semana",
      ),
    ).toBe("Los tipos Doble y Triple ya usan “Entre semana”. Si seguís, pasan a usar “Fin de semana”.");
  });

  it("agrupa por tarifa de origen cuando hay varias", () => {
    const conflicts = [
      room("2", "a", "Entre semana"),
      category("Doble", "c", "Promo vieja"),
    ];
    expect(formatRateConflicts(conflicts, "Fin de semana")).toBe(
      "La habitación 2 ya usa “Entre semana”. Si seguís, pasa a usar “Fin de semana”. " +
        "El tipo Doble ya usa “Promo vieja”. Si seguís, pasa a usar “Fin de semana”.",
    );
  });
});

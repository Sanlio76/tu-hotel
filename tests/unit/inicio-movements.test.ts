import { describe, expect, it } from "vitest";

import { groupMovements, type MovementInput } from "../../src/lib/inicio-movements";

const TZ = "America/Argentina/Buenos_Aires"; // UTC-3
const TODAY = "2026-12-24";

function row(partial: Partial<MovementInput> & Pick<MovementInput, "id" | "created_at">): MovementInput {
  return {
    type: "web_booking",
    title: "Nueva solicitud de reserva",
    body: "Solicitud creada desde la web.",
    ...partial,
  };
}

describe("groupMovements: agrupa seguidos del mismo tipo y día", () => {
  it("5 solicitudes de hoy se muestran como una sola fila", () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      row({
        id: `n${i}`,
        // 15:20, 15:21… en Buenos Aires (= +3 h UTC)
        created_at: `2026-12-24T${String(18 + i).padStart(2, "0")}:20:00Z`,
      }),
    );
    const groups = groupMovements(rows.reverse(), TODAY, TZ);
    expect(groups).toHaveLength(1);
    expect(groups[0].title).toBe("5 solicitudes de reserva nuevas");
    expect(groups[0].count).toBe(5);
    expect(groups[0].timeLabel).toBe("hoy 19:20");
  });

  it("un tipo distinto o un día distinto corta el grupo", () => {
    const rows: MovementInput[] = [
      row({ id: "a", created_at: "2026-12-24T18:20:00Z" }),
      row({ id: "b", type: "withdrawal", title: "Pedido de arrepentimiento", created_at: "2026-12-24T18:10:00Z" }),
      row({ id: "c", created_at: "2026-12-24T18:05:00Z" }),
      row({ id: "d", created_at: "2026-12-23T21:05:00Z" }), // ayer 18:05 local
    ];
    const groups = groupMovements(rows, TODAY, TZ);
    expect(groups.map((g) => g.title)).toEqual([
      "Nueva solicitud de reserva",
      "Pedido de arrepentimiento",
      "Nueva solicitud de reserva",
      "Nueva solicitud de reserva",
    ]);
    expect(groups[3].timeLabel).toBe("ayer 18:05");
  });

  it("muestra la hora de hoy/ayer y la fecha en los días anteriores", () => {
    const rows: MovementInput[] = [
      row({ id: "hoy", created_at: "2026-12-24T18:20:00Z" }), // 15:20 local
      row({ id: "ayer", type: "housekeeping", title: "Limpieza terminada", created_at: "2026-12-23T21:05:00Z" }),
      row({ id: "antes", type: "housekeeping", title: "Limpieza terminada", created_at: "2026-12-20T21:05:00Z" }),
    ];
    const groups = groupMovements(rows, TODAY, TZ);
    expect(groups.map((g) => g.timeLabel)).toEqual([
      "hoy 15:20",
      "ayer 18:05",
      "20/12/2026",
    ]);
  });

  it("devuelve como máximo 6 filas aunque sobren avisos", () => {
    const rows: MovementInput[] = Array.from({ length: 10 }, (_, i) =>
      row({
        id: `n${i}`,
        type: i % 2 === 0 ? "web_booking" : "withdrawal",
        title: i % 2 === 0 ? "Nueva solicitud de reserva" : "Pedido de arrepentimiento",
        created_at: `2026-12-${String(24 - i).padStart(2, "0")}T18:20:00Z`,
      }),
    );
    expect(groupMovements(rows, TODAY, TZ)).toHaveLength(6);
  });

  it("el día se corta en la zona del hotel, no en UTC", () => {
    // 01:30Z del 24 en UTC ya es 22:30 del 23 en Buenos Aires: ayer, no hoy.
    const rows = [row({ id: "borde", created_at: "2026-12-24T01:30:00Z" })];
    const groups = groupMovements(rows, TODAY, TZ);
    expect(groups[0].timeLabel).toBe("ayer 22:30");
  });
});

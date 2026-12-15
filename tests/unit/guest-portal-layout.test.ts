import { describe, expect, it } from "vitest";

import {
  addGuestPortalPage,
  defaultGuestPortalLayout,
  deleteGuestPortalPage,
  guestPortalLayoutSchema,
  isDeletableGuestPortalBlock,
  moveGuestPortalBlock,
  moveGuestPortalBlockToPage,
  moveGuestPortalPage,
  newGuestPortalBlock,
  nextGuestPortalBlockId,
  normalizeGuestPortalLayout,
  pickLocalized,
  removeGuestPortalBlock,
  resolveGuestPortalLayout,
  setGuestPortalBlockVisible,
  visibleBlocks,
  type GuestPortalBlock,
  type GuestPortalPageLayout,
} from "@/lib/guest-portal-layout";

describe("guestPortalLayoutSchema", () => {
  it("acepta el layout por defecto y un layout con bloques nuevos", () => {
    expect(guestPortalLayoutSchema.safeParse(defaultGuestPortalLayout()).success).toBe(true);

    const custom = {
      v: 1,
      pages: [
        {
          id: "principal",
          name_es: "Mi estadía",
          blocks: [
            { id: "b1", type: "texto", visible: true, title_es: "Bienvenida", body_es: "Hola." },
            { id: "b2", type: "wifi", visible: true, network: "HotelWifi", password: "clave123" },
            { id: "b3", type: "enlace", visible: false, label_es: "Reservar", url: "https://hotel.test/reservar" },
            { id: "b4", type: "telefonos", visible: true, items: [{ label_es: "Recepción", phone: "+54 9 11 5555 0000" }] },
            { id: "b5", type: "foto", visible: true, url: "https://hotel.test/foto.jpg", alt_es: "Foto de la fachada" },
            { id: "b6", type: "pdf", visible: true, url: "https://hotel.test/reglas.pdf", label_es: "Reglas (PDF)" },
            { id: "b7", type: "enlace", visible: true, label_es: "Llamar", url: "tel:+5491155550000" },
          ],
        },
      ],
    };
    expect(guestPortalLayoutSchema.safeParse(custom).success).toBe(true);
  });

  it("rechaza más de 5 páginas, más de 30 bloques y textos largos", () => {
    const pagina = { id: "p1", name_es: "P", blocks: [] };
    expect(
      guestPortalLayoutSchema.safeParse({ v: 1, pages: Array.from({ length: 6 }, (_, i) => ({ ...pagina, id: `p${i}` })) }).success,
    ).toBe(false);

    const muchos = Array.from({ length: 31 }, (_, i) => ({
      id: `b${i}`,
      type: "texto",
      visible: true,
      title_es: "",
      body_es: "x",
    }));
    expect(
      guestPortalLayoutSchema.safeParse({ v: 1, pages: [{ id: "p1", name_es: "P", blocks: muchos }] }).success,
    ).toBe(false);

    expect(
      guestPortalLayoutSchema.safeParse({
        v: 1,
        pages: [{ id: "p1", name_es: "P", blocks: [{ id: "b1", type: "texto", visible: true, body_es: "x".repeat(4001) }] }],
      }).success,
    ).toBe(false);
  });

  it("rechaza URLs no permitidas y scripts en cualquier texto", () => {
    const conEnlace = (url: string) => ({
      v: 1,
      pages: [
        {
          id: "p1",
          name_es: "P",
          blocks: [{ id: "b1", type: "enlace", visible: true, label_es: "Ir", url }],
        },
      ],
    });
    expect(guestPortalLayoutSchema.safeParse(conEnlace("http://hotel.test/x")).success).toBe(false);
    expect(guestPortalLayoutSchema.safeParse(conEnlace("javascript:alert(1)")).success).toBe(false);
    expect(guestPortalLayoutSchema.safeParse(conEnlace("https://hotel.test/x")).success).toBe(true);
    expect(guestPortalLayoutSchema.safeParse(conEnlace("tel:+5491155550000")).success).toBe(true);
    expect(guestPortalLayoutSchema.safeParse(conEnlace("https://wa.me/5491155550000")).success).toBe(true);

    expect(
      guestPortalLayoutSchema.safeParse({
        v: 1,
        pages: [
          {
            id: "p1",
            name_es: "P",
            blocks: [{ id: "b1", type: "texto", visible: true, body_es: "<script>alert(1)</script>" }],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("rechaza tipos desconocidos y campos extra", () => {
    expect(
      guestPortalLayoutSchema.safeParse({
        v: 1,
        pages: [{ id: "p1", name_es: "P", blocks: [{ id: "b1", type: "html", visible: true }] }],
      }).success,
    ).toBe(false);
    expect(
      guestPortalLayoutSchema.safeParse({
        v: 1,
        pages: [{ id: "p1", name_es: "P", blocks: [{ id: "b1", type: "pin", visible: true, onclick: "x" }] }],
      }).success,
    ).toBe(false);
  });
});

describe("layout por defecto y normalización", () => {
  it("el default equivale a hoy: una página, orden horarios→pin→checkin→reglas→info→agenda", () => {
    const layout = defaultGuestPortalLayout();
    expect(layout.pages).toHaveLength(1);
    expect(layout.pages[0].name_es).toBe("Mi estadía");
    expect(layout.pages[0].blocks.map((b) => b.type)).toEqual([
      "horarios",
      "pin",
      "checkin",
      "reglas",
      "info",
      "agenda",
    ]);
    const pin = layout.pages[0].blocks.find((b) => b.type === "pin");
    expect(pin).toMatchObject({ visible: true, for_companions: false });
    const checkin = layout.pages[0].blocks.find((b) => b.type === "checkin");
    expect(checkin).toMatchObject({ visible: true, for_companions: true });
  });

  it("normalize fuerza pin siempre visible y for_companions fijo", () => {
    const layout = defaultGuestPortalLayout();
    layout.pages[0].blocks = layout.pages[0].blocks.map((b) =>
      b.type === "pin"
        ? { ...b, visible: false, for_companions: true }
        : b.type === "checkin"
          ? { ...b, for_companions: false }
          : b,
    );
    const out = normalizeGuestPortalLayout(layout);
    expect(out.pages[0].blocks.find((b) => b.type === "pin")).toMatchObject({
      visible: true,
      for_companions: false,
    });
    expect(out.pages[0].blocks.find((b) => b.type === "checkin")?.for_companions).toBe(true);
  });

  it("resolve tolera el layout reconstruido por la RPC del acompañante (v texto, name_en null)", () => {
    // Forma exacta que devuelve guest_portal_info_companion (0133): v como
    // texto y name_en en null cuando la página no tiene nombre en inglés.
    const crudo = {
      v: "1",
      pages: [
        {
          id: "mi-estadia",
          name_es: "Mi estadía",
          name_en: null,
          blocks: [
            { id: "wifi-1", type: "wifi", visible: true, for_companions: true, title_es: "", network: "WifiQA", password: "clave" },
            { id: "t1", type: "texto", visible: true, for_companions: false, title_es: "Privado", body_es: "Solo titular" },
          ],
        },
      ],
    };
    const layout = resolveGuestPortalLayout(crudo);
    expect(layout.pages[0].blocks.map((b) => b.type)).toEqual(["wifi", "texto"]);
  });

  it("resolve cae al default ante basura y visibleBlocks filtra ocultos", () => {
    expect(resolveGuestPortalLayout(null).pages[0].blocks.map((b) => b.type)).toContain("pin");
    expect(resolveGuestPortalLayout({ v: 99 }).pages[0].id).toBe("mi-estadia");
    const layout = resolveGuestPortalLayout({
      v: 1,
      pages: [
        {
          id: "p1",
          name_es: "P",
          blocks: [
            { id: "b1", type: "pin", visible: false },
            { id: "b2", type: "texto", visible: false, body_es: "x" },
            { id: "b3", type: "info", visible: true },
          ],
        },
      ],
    });
    // El pin se fuerza visible aunque el layout lo oculte (punto 4 del paso).
    expect(visibleBlocks(layout.pages[0]).map((b) => b.id)).toEqual(["b1", "b3"]);
  });
});

describe("editor de bloques (M2): reordenar, ocultar, borrar y crear", () => {
  const bloques = defaultGuestPortalLayout().pages[0].blocks;

  it("mover intercambia con el vecino y no se sale de los extremos", () => {
    const ids = (list: GuestPortalBlock[]) => list.map((b) => b.type);
    expect(ids(moveGuestPortalBlock(bloques, "checkin", -1))).toEqual([
      "horarios",
      "checkin",
      "pin",
      "reglas",
      "info",
      "agenda",
    ]);
    expect(ids(moveGuestPortalBlock(bloques, "horarios", -1))).toEqual(ids(bloques));
    expect(ids(moveGuestPortalBlock(bloques, "agenda", 1))).toEqual(ids(bloques));
    expect(moveGuestPortalBlock(bloques, "nope", 1)).toHaveLength(bloques.length);
    // No muta la lista original.
    expect(ids(bloques)[1]).toBe("pin");
  });

  it("ocultar funciona en bloques comunes pero el PIN nunca se oculta", () => {
    const ocultos = setGuestPortalBlockVisible(bloques, "info", false);
    expect(ocultos.find((b) => b.type === "info")?.visible).toBe(false);
    const conPin = setGuestPortalBlockVisible(bloques, "pin", false);
    expect(conPin.find((b) => b.type === "pin")?.visible).toBe(true);
  });

  it("solo los bloques nuevos se borran; los fijos quedan", () => {
    const texto = newGuestPortalBlock("texto", "texto-1");
    const lista = [...bloques, texto];
    expect(isDeletableGuestPortalBlock(texto)).toBe(true);
    expect(isDeletableGuestPortalBlock(bloques[1])).toBe(false);
    expect(removeGuestPortalBlock(lista, "texto-1")).toHaveLength(bloques.length);
    expect(removeGuestPortalBlock(lista, "pin")).toHaveLength(lista.length);
    expect(removeGuestPortalBlock(lista, "horarios")).toHaveLength(lista.length);
  });

  it("crea bloques nuevos con ids libres y el esquema los acepta", () => {
    expect(nextGuestPortalBlockId(bloques, "texto")).toBe("texto-1");
    const uno = newGuestPortalBlock("wifi", nextGuestPortalBlockId(bloques, "wifi"));
    const lista = [...bloques, uno];
    expect(nextGuestPortalBlockId(lista, "wifi")).toBe("wifi-2");
    const layout = { v: 1, pages: [{ id: "mi-estadia", name_es: "Mi estadía", blocks: lista }] };
    expect(guestPortalLayoutSchema.safeParse(layout).success).toBe(true);
    const t = newGuestPortalBlock("telefonos", "telefonos-1");
    expect(t).toMatchObject({ type: "telefonos", visible: true, for_companions: true });
  });
});

describe("bloques foto y pdf (M3)", () => {
  const conBloque = (block: unknown) => ({ v: 1, pages: [{ id: "p1", name_es: "P", blocks: [block] }] });

  it("acepta pdf subido con nombre y tamaño, y foto con alt en ambos idiomas", () => {
    expect(
      guestPortalLayoutSchema.safeParse(
        conBloque({
          id: "pdf-1",
          type: "pdf",
          visible: true,
          url: "https://hotel.test/portal/reglas.pdf",
          label_es: "Reglas (PDF)",
          name: "reglas.pdf",
          size: 2048,
        }),
      ).success,
    ).toBe(true);
    expect(
      guestPortalLayoutSchema.safeParse(
        conBloque({
          id: "foto-1",
          type: "foto",
          visible: true,
          url: "https://hotel.test/portal/fachada.jpg",
          alt_es: "Fachada",
          alt_en: "Front",
        }),
      ).success,
    ).toBe(true);
  });

  it("rechaza un pdf que declara más de 10 MB y campos extra nuevos", () => {
    expect(
      guestPortalLayoutSchema.safeParse(
        conBloque({
          id: "pdf-1",
          type: "pdf",
          visible: true,
          url: "https://hotel.test/x.pdf",
          label_es: "X",
          size: 11 * 1024 * 1024,
        }),
      ).success,
    ).toBe(false);
    expect(
      guestPortalLayoutSchema.safeParse(
        conBloque({
          id: "pdf-1",
          type: "pdf",
          visible: true,
          url: "https://hotel.test/x.pdf",
          label_es: "X",
          path: "secreto",
        }),
      ).success,
    ).toBe(false);
  });
});

describe("páginas múltiples (M4)", () => {
  const pagina = (id: string, blocks: GuestPortalBlock[]): GuestPortalPageLayout => ({
    id,
    name_es: id,
    blocks,
  });
  const texto = (id: string): GuestPortalBlock =>
    ({ id, type: "texto", visible: true, title_es: "", body_es: "x" }) as GuestPortalBlock;
  const pin = (id = "pin"): GuestPortalBlock =>
    ({ id, type: "pin", visible: true, for_companions: false, title_es: "Código" }) as GuestPortalBlock;

  it("agrega páginas con id libre hasta el máximo de 5", () => {
    let pages = [pagina("mi-estadia", [])];
    pages = addGuestPortalPage(pages)!;
    expect(pages[1]).toMatchObject({ id: "pagina-1", name_es: "Nueva página", blocks: [] });
    pages = addGuestPortalPage(pages)!;
    expect(pages[2].id).toBe("pagina-2");
    pages = addGuestPortalPage(pages)!;
    pages = addGuestPortalPage(pages)!;
    expect(pages).toHaveLength(5);
    expect(addGuestPortalPage(pages)).toBeNull();
  });

  it("mover una página intercambia con la vecina y no se sale", () => {
    const pages = [pagina("a", []), pagina("b", []), pagina("c", [])];
    expect(moveGuestPortalPage(pages, "c", -1).map((p) => p.id)).toEqual(["a", "c", "b"]);
    expect(moveGuestPortalPage(pages, "a", -1).map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(moveGuestPortalPage(pages, "c", 1).map((p) => p.id)).toEqual(["a", "b", "c"]);
  });

  it("borrar vuelca los bloques a la primera y nunca borra la primera", () => {
    const pages = [pagina("a", [pin()]), pagina("b", [texto("t1")]), pagina("c", [texto("t2")])];
    const tras = deleteGuestPortalPage(pages, "b")!;
    expect(tras.map((p) => p.id)).toEqual(["a", "c"]);
    expect(tras[0].blocks.map((b) => b.id)).toEqual(["pin", "t1"]);
    expect(deleteGuestPortalPage(pages, "a")).toBeNull();
    // Con PIN en ambas no se vuelca (el PIN existe una sola vez).
    const conDosPines = [pagina("a", [pin()]), pagina("b", [pin("pin-2")])];
    expect(deleteGuestPortalPage(conDosPines, "b")).toBeNull();
    // Sin lugar en la primera (máx. 30) tampoco.
    const llena = [
      pagina("a", Array.from({ length: 30 }, (_, i) => texto(`t${i}`))),
      pagina("b", [texto("extra")]),
    ];
    expect(deleteGuestPortalPage(llena, "b")).toBeNull();
  });

  it("mover un bloque entre páginas lo saca de una y lo suma en la otra", () => {
    const pages = [pagina("a", [texto("t1"), pin()]), pagina("b", [texto("t2")])];
    const tras = moveGuestPortalBlockToPage(pages, "t2", "a");
    expect(tras[0].blocks.map((b) => b.id)).toEqual(["t1", "pin", "t2"]);
    expect(tras[1].blocks).toHaveLength(0);
    // A la misma página o inexistente: sin cambios de contenido.
    expect(moveGuestPortalBlockToPage(pages, "t1", "a")[1].blocks).toHaveLength(1);
    expect(moveGuestPortalBlockToPage(pages, "nope", "b")).toHaveLength(2);
    // Colisión de ids entre páginas: el movido se renombra con el siguiente libre.
    const colisiona = [pagina("a", [texto("t1")]), pagina("b", [texto("t1")])];
    const trasColision = moveGuestPortalBlockToPage(colisiona, "t1", "a");
    expect(trasColision[0].blocks.map((b) => b.id)).toEqual(["t1", "texto-1"]);
    expect(trasColision[1].blocks).toHaveLength(0);
  });
});

describe("pickLocalized", () => {
  it("cae al otro idioma cuando falta el pedido", () => {
    expect(pickLocalized("Hola", "Hello", "en")).toBe("Hello");
    expect(pickLocalized("Hola", null, "en")).toBe("Hola");
    expect(pickLocalized(null, "Hello", "es")).toBe("Hello");
    expect(pickLocalized("", "  ", "es")).toBeNull();
  });
});

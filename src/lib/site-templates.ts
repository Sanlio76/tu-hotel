import type { CanvasObject, Theme, WebsiteContent } from "@/lib/website";

export type SiteTemplate = {
  id: string;
  name: string;
  description: string;
  theme: Theme;
  canvas: WebsiteContent["canvas"];
};

function t(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  fontSize: number,
  color: string,
  extra: Partial<CanvasObject> = {},
): CanvasObject {
  return { id, type: "text", x, y, w, h, text, fontSize, color, ...extra };
}

function img(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: string,
  alt: string,
): CanvasObject {
  return {
    id,
    type: "image",
    x,
    y,
    w,
    h,
    url: `https://picsum.photos/seed/${seed}/1200/800`,
    alt,
  };
}

function booking(id: string, x: number, y: number, w: number, h: number): CanvasObject {
  return { id, type: "booking", x, y, w, h };
}

const LAGUNA = {
  primary: "#134e48",
  accent: "#b98a2e",
  background: "#f8f4eb",
  text: "#22302c",
  font: "sans",
};

export const SITE_TEMPLATES: SiteTemplate[] = [
  {
    id: "clasico",
    name: "Clásico laguna",
    description: "Título a la izquierda, foto grande y panel de reservas. Ordenado y sobrio.",
    theme: LAGUNA,
    canvas: {
      width: 1200,
      height: 1900,
      background: "#f8f4eb",
      objects: [
        t("c-title", 80, 80, 820, 90, "Tu hotel junto a la laguna", 56, "#134e48", {
          bold: true,
        }),
        t("c-sub", 80, 180, 640, 60, "Descanso, naturaleza y la mejor atención", 24, "#22302c"),
        img("c-img1", 80, 280, 700, 440, "plantilla-clasico-1", "Vista principal"),
        img("c-img2", 800, 280, 320, 210, "plantilla-clasico-2", "Habitación"),
        img("c-img3", 800, 510, 320, 210, "plantilla-clasico-3", "Desayuno"),
        booking("c-booking", 80, 760, 560, 560),
        t(
          "c-contact",
          700,
          800,
          420,
          220,
          "Contacto\n+54 2241 00-0000\nreservas@tuhotel.com\nAv. Costanera s/n",
          18,
          "#22302c",
        ),
      ],
    },
  },
  {
    id: "minimal",
    name: "Minimal",
    description: "Todo centrado, mucho aire y una sola foto protagonista. Elegante y directo.",
    theme: {
      primary: "#2f3a36",
      accent: "#a8875a",
      background: "#ffffff",
      text: "#2b2b2b",
      font: "sans",
    },
    canvas: {
      width: 1100,
      height: 1500,
      background: "#ffffff",
      objects: [
        t("m-title", 100, 140, 900, 100, "Un lugar para desconectar", 52, "#2f3a36", {
          bold: true,
          align: "center",
        }),
        t("m-sub", 150, 250, 800, 50, "Naturaleza, calma y confort", 22, "#2b2b2b", {
          align: "center",
        }),
        img("m-hero", 100, 340, 900, 480, "plantilla-minimal-1", "Vista del hotel"),
        booking("m-booking", 300, 860, 500, 540),
        t("m-contact", 100, 1430, 900, 50, "reservas@tuhotel.com · +54 2241 00-0000", 16, "#2b2b2b", {
          align: "center",
        }),
      ],
    },
  },
  {
    id: "galeria",
    name: "Galería",
    description: "Cuatro fotos en grilla para mostrar cada ambiente. Ideal si tenés buenas imágenes.",
    theme: {
      primary: "#1d3b3a",
      accent: "#c58f3d",
      background: "#f5f2ea",
      text: "#24302c",
      font: "sans",
    },
    canvas: {
      width: 1200,
      height: 1900,
      background: "#f5f2ea",
      objects: [
        t("g-title", 80, 60, 1040, 80, "Conocé nuestros espacios", 48, "#1d3b3a", { bold: true }),
        t("g-sub", 80, 140, 700, 40, "Cada rincón pensado para tu descanso", 20, "#24302c"),
        img("g-1", 80, 220, 500, 320, "plantilla-galeria-1", "Exterior"),
        img("g-2", 620, 220, 500, 320, "plantilla-galeria-2", "Suite"),
        img("g-3", 80, 560, 500, 320, "plantilla-galeria-3", "Pileta"),
        img("g-4", 620, 560, 500, 320, "plantilla-galeria-4", "Desayuno"),
        booking("g-booking", 80, 920, 560, 560),
        t(
          "g-contact",
          700,
          960,
          420,
          200,
          "Reservá tu estadía\n+54 2241 00-0000\nreservas@tuhotel.com",
          20,
          "#24302c",
        ),
        t("g-foot", 80, 1820, 1040, 40, "© Tu Hotel · Chascomús", 14, "#6b7280", {
          align: "center",
        }),
      ],
    },
  },
  {
    id: "editorial",
    name: "Editorial",
    description: "Tipografía con serif y tonos cálidos. Un aire clásico de revista.",
    theme: {
      primary: "#243b34",
      accent: "#b07d3a",
      background: "#fbf7ef",
      text: "#2a2a28",
      font: "serif",
    },
    canvas: {
      width: 1200,
      height: 1800,
      background: "#fbf7ef",
      objects: [
        t("e-kicker", 80, 70, 600, 36, "CHASCOMÚS · ARGENTINA", 14, "#b07d3a", {
          bold: true,
        }),
        t("e-title", 80, 110, 700, 140, "El arte de\ndescansar", 64, "#243b34", { bold: true }),
        t(
          "e-sub",
          80,
          270,
          560,
          90,
          "Una casa de campo frente a la laguna, donde el tiempo pasa más despacio.",
          22,
          "#2a2a28",
        ),
        img("e-hero", 720, 90, 400, 560, "plantilla-editorial-1", "Fachada"),
        img("e-wide", 80, 400, 600, 300, "plantilla-editorial-2", "Interior"),
        booking("e-booking", 80, 740, 560, 560),
        t(
          "e-contact",
          700,
          780,
          420,
          240,
          "Reservas\n+54 2241 00-0000\nreservas@tuhotel.com\nAv. Costanera s/n, Chascomús",
          18,
          "#2a2a28",
        ),
        t("e-foot", 80, 1720, 1040, 40, "Tu Hotel · Chascomús", 14, "#6b7280", {
          align: "center",
        }),
      ],
    },
  },
];

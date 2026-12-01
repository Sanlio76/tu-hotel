import type { CanvasObject, Theme, WebsiteContent } from "@/lib/website";

export type SiteTemplate = {
  id: string;
  name: string;
  description: string;
  theme: Theme;
  canvas: WebsiteContent["canvas"];
};

/**
 * Plantillas de página completa para el lienzo único.
 *
 * Referencias consultadas solo como patrón de composición (no se copian textos,
 * marcas ni fotos): Vesper Hotel (mucho aire y copia breve), Hotel d'Angleterre
 * (CTAs de reserva visibles y relato por secciones) y HotelTechReport (hero,
 * habitaciones, amenities, galería y contacto). Las fotos son marcadores
 * ficticios de picsum.photos: reemplazarlas por imágenes propias antes de
 * publicar un sitio real.
 */

const SERIF = 'Georgia, "Times New Roman", serif';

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

function rect(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  extra: Partial<CanvasObject> = {},
): CanvasObject {
  return { id, type: "shape", shape: "rect", x, y, w, h, fill, ...extra };
}

function divider(
  id: string,
  x: number,
  y: number,
  w: number,
  stroke = "#d6d0c4",
): CanvasObject {
  return { id, type: "shape", shape: "line", x, y, w, h: 2, stroke, strokeWidth: 2 };
}

function booking(id: string, x: number, y: number, w: number, h: number): CanvasObject {
  return { id, type: "booking", x, y, w, h };
}

/** Cabecera repetible de cada sección: kicker, título y bajada. */
function section(
  prefix: string,
  x: number,
  y: number,
  w: number,
  kicker: string,
  title: string,
  sub: string,
  theme: Theme,
  fontFamily?: string,
): CanvasObject[] {
  return [
    t(`${prefix}-kicker`, x, y, w, 32, kicker.toUpperCase(), 14, theme.accent, {
      bold: true,
      fontFamily,
    }),
    t(`${prefix}-title`, x, y + 40, w, 76, title, 46, theme.primary, {
      bold: true,
      fontFamily,
    }),
    t(`${prefix}-sub`, x, y + 122, w, 70, sub, 20, theme.text, { fontFamily }),
  ];
}

const LAGUNA: Theme = {
  primary: "#134e48",
  accent: "#b98a2e",
  background: "#f8f4eb",
  text: "#22302c",
  font: "sans",
};

const MINIMAL: Theme = {
  primary: "#2f3a36",
  accent: "#a8875a",
  background: "#ffffff",
  text: "#2b2b2b",
  font: "sans",
};

const GALERIA: Theme = {
  primary: "#1d3b3a",
  accent: "#c58f3d",
  background: "#f5f2ea",
  text: "#24302c",
  font: "sans",
};

const EDITORIAL: Theme = {
  primary: "#243b34",
  accent: "#b07d3a",
  background: "#fbf7ef",
  text: "#2a2a28",
  font: "serif",
};

export const SITE_TEMPLATES: SiteTemplate[] = [
  {
    id: "clasico",
    name: "Clásico laguna",
    description:
      "Página completa sobria: hero a todo ancho, bienvenida, habitaciones, experiencias y reserva con contacto.",
    theme: LAGUNA,
    canvas: {
      width: 1200,
      height: 3200,
      background: "#f8f4eb",
      objects: [
        img("cl-hero", 0, 0, 1200, 620, "page-clasico-hero", "Vista de la laguna"),
        rect("cl-hero-veil", 0, 0, 1200, 620, "rgba(19, 78, 72, 0.45)"),
        t("cl-hero-title", 80, 150, 1000, 110, "Tu hotel junto a la laguna", 58, "#ffffff", {
          bold: true,
        }),
        t(
          "cl-hero-sub",
          80,
          270,
          820,
          60,
          "Descanso, naturaleza y la mejor atención",
          24,
          "#f8f4eb",
        ),
        t("cl-hero-cta", 80, 350, 520, 50, "Consultá disponibilidad ↓", 20, "#f2c879", {
          bold: true,
        }),

        ...section(
          "cl-intro",
          80,
          690,
          1040,
          "Bienvenida",
          "Una estadía para recordar",
          "Habitaciones cómodas, desayunos tranquilos y una atención que se siente en cada detalle.",
          LAGUNA,
        ),
        img("cl-intro-1", 80, 960, 320, 260, "page-clasico-intro-1", "Exterior"),
        img("cl-intro-2", 440, 960, 320, 260, "page-clasico-intro-2", "Sala"),
        img("cl-intro-3", 800, 960, 320, 260, "page-clasico-intro-3", "Desayuno"),
        t("cl-intro-label-1", 80, 1235, 320, 40, "El lugar", 18, "#134e48", { align: "center" }),
        t("cl-intro-label-2", 440, 1235, 320, 40, "La casa", 18, "#134e48", { align: "center" }),
        t("cl-intro-label-3", 800, 1235, 320, 40, "La mesa", 18, "#134e48", { align: "center" }),

        ...section(
          "cl-rooms",
          80,
          1360,
          1040,
          "Alojamiento",
          "Elegí tu espacio",
          "Habitaciones simples y luminosas, pensadas para desconectar sin resignar confort.",
          LAGUNA,
        ),
        img("cl-room-1", 80, 1580, 500, 300, "page-clasico-room-1", "Habitación doble"),
        img("cl-room-2", 620, 1580, 500, 300, "page-clasico-room-2", "Suite"),
        t(
          "cl-room-copy-1",
          80,
          1900,
          500,
          80,
          "Doble · 30 m² · vista al jardín",
          20,
          "#22302c",
        ),
        t(
          "cl-room-copy-2",
          620,
          1900,
          500,
          80,
          "Suite · 55 m² · living privado",
          20,
          "#22302c",
        ),

        rect("cl-band-book", 0, 2020, 1200, 980, "#e8efe9"),
        ...section(
          "cl-book",
          80,
          2050,
          560,
          "Reservas",
          "Tu próxima escapada",
          "Consultá fechas y te respondemos con la disponibilidad.",
          LAGUNA,
        ),
        booking("cl-booking", 80, 2260, 600, 700),
        t(
          "cl-contact",
          720,
          2260,
          400,
          320,
          "Contacto\n+54 2241 00-0000\nreservas@tuhotel.com\nAv. Costanera s/n, Chascomús",
          20,
          "#22302c",
        ),

        rect("cl-footer", 0, 3050, 1200, 150, "#22302c"),
        t(
          "cl-foot",
          80,
          3090,
          1040,
          60,
          "Tu hotel · Chascomús · datos ficticios de demostración",
          16,
          "#f8f4eb",
          { align: "center" },
        ),
      ],
    },
  },
  {
    id: "minimal",
    name: "Minimal",
    description:
      "Página completa de líneas limpias: hero protagonista, esencia, tres servicios, reserva centrada y contacto.",
    theme: MINIMAL,
    canvas: {
      width: 1100,
      height: 2700,
      background: "#ffffff",
      objects: [
        t("mi-kicker", 100, 80, 900, 32, "CHASCOMÚS · ARGENTINA", 14, "#a8875a", {
          bold: true,
          align: "center",
        }),
        t("mi-title", 100, 120, 900, 100, "Un lugar para desconectar", 52, "#2f3a36", {
          bold: true,
          align: "center",
        }),
        t("mi-sub", 100, 230, 900, 50, "Naturaleza, calma y confort", 22, "#2b2b2b", {
          align: "center",
        }),
        img("mi-hero", 100, 320, 900, 520, "page-minimal-hero", "Vista del hotel"),
        divider("mi-line-1", 100, 880, 900),

        ...section(
          "mi-intro",
          100,
          930,
          900,
          "Esencia",
          "Lo esencial, bien hecho",
          "Sin ruido, sin apuro. Solo lo que hace falta para descansar bien.",
          MINIMAL,
        ),
        img("mi-service-1", 100, 1160, 280, 220, "page-minimal-service-1", "Habitación"),
        img("mi-service-2", 410, 1160, 280, 220, "page-minimal-service-2", "Jardín"),
        img("mi-service-3", 720, 1160, 280, 220, "page-minimal-service-3", "Desayuno"),
        t("mi-service-label-1", 100, 1400, 280, 40, "Dormir", 18, "#2f3a36", { align: "center" }),
        t("mi-service-label-2", 410, 1400, 280, 40, "Caminar", 18, "#2f3a36", { align: "center" }),
        t("mi-service-label-3", 720, 1400, 280, 40, "Comer", 18, "#2f3a36", { align: "center" }),
        divider("mi-line-2", 100, 1510, 900),

        t("mi-book-kicker", 100, 1560, 900, 32, "RESERVAS", 14, "#a8875a", {
          bold: true,
          align: "center",
        }),
        t("mi-book-title", 100, 1600, 900, 70, "Quedate unos días", 42, "#2f3a36", {
          bold: true,
          align: "center",
        }),
        t(
          "mi-book-sub",
          100,
          1680,
          900,
          50,
          "Elegí tus fechas y te contactamos con la disponibilidad.",
          20,
          "#2b2b2b",
          { align: "center" },
        ),
        booking("mi-booking", 300, 1760, 500, 600),

        t(
          "mi-contact",
          100,
          2410,
          900,
          60,
          "reservas@tuhotel.com · +54 2241 00-0000",
          18,
          "#2b2b2b",
          { align: "center" },
        ),
        divider("mi-line-3", 100, 2510, 900),
        t("mi-foot", 100, 2540, 900, 50, "Tu hotel · Chascomús", 14, "#6b7280", {
          align: "center",
        }),
      ],
    },
  },
  {
    id: "galeria",
    name: "Galería",
    description:
      "Página completa pensada para mostrar imágenes: cabecera oscura, grillas de espacios, detalles y reserva.",
    theme: GALERIA,
    canvas: {
      width: 1200,
      height: 3400,
      background: "#f5f2ea",
      objects: [
        rect("ga-top", 0, 0, 1200, 280, "#1d3b3a"),
        t("ga-title", 80, 70, 1040, 90, "Conocé nuestros espacios", 52, "#ffffff", { bold: true }),
        t(
          "ga-sub",
          80,
          170,
          900,
          50,
          "Cada rincón pensado para tu descanso",
          22,
          "#e9e2d2",
        ),

        img("ga-1", 80, 340, 500, 320, "page-galeria-1", "Exterior"),
        img("ga-2", 620, 340, 500, 320, "page-galeria-2", "Suite"),
        t("ga-label-1", 80, 670, 500, 40, "Fachada", 18, "#1d3b3a", { align: "center" }),
        t("ga-label-2", 620, 670, 500, 40, "Suite", 18, "#1d3b3a", { align: "center" }),
        img("ga-3", 80, 740, 500, 320, "page-galeria-3", "Pileta"),
        img("ga-4", 620, 740, 500, 320, "page-galeria-4", "Desayuno"),
        t("ga-label-3", 80, 1070, 500, 40, "Pileta", 18, "#1d3b3a", { align: "center" }),
        t("ga-label-4", 620, 1070, 500, 40, "Desayuno", 18, "#1d3b3a", { align: "center" }),

        ...section(
          "ga-details",
          80,
          1160,
          1040,
          "Detalles",
          "Pequeños grandes detalles",
          "Textiles, luz y silencio: lo que se nota cuando uno se queda un poco más.",
          GALERIA,
        ),
        img("ga-5", 80, 1370, 320, 240, "page-galeria-5", "Detalle de habitación"),
        img("ga-6", 440, 1370, 320, 240, "page-galeria-6", "Jardín"),
        img("ga-7", 800, 1370, 320, 240, "page-galeria-7", "Mesa"),

        rect("ga-band-book", 0, 1740, 1200, 1480, "#ebe6da"),
        ...section(
          "ga-book",
          80,
          1800,
          600,
          "Reservas",
          "Reservá tu estadía",
          "Consultá fechas y elegí el espacio que mejor se ajuste a tu viaje.",
          GALERIA,
        ),
        booking("ga-booking", 80, 2010, 600, 760),
        t(
          "ga-contact",
          720,
          1960,
          400,
          300,
          "Contacto\n+54 2241 00-0000\nreservas@tuhotel.com\nAv. Costanera s/n",
          20,
          "#24302c",
        ),
        img("ga-side", 720, 2320, 400, 360, "page-galeria-side", "Jardín al atardecer"),

        rect("ga-footer", 0, 3260, 1200, 140, "#24302c"),
        t(
          "ga-foot",
          80,
          3300,
          1040,
          60,
          "Tu hotel · Chascomús · datos ficticios de demostración",
          14,
          "#f8f4eb",
          { align: "center" },
        ),
      ],
    },
  },
  {
    id: "editorial",
    name: "Editorial",
    description:
      "Página completa con aire de revista: retrato lateral, relato, experiencias, reserva y cierre sobrio.",
    theme: EDITORIAL,
    canvas: {
      width: 1200,
      height: 3100,
      background: "#fbf7ef",
      objects: [
        t("ed-kicker", 80, 70, 600, 36, "CHASCOMÚS · ARGENTINA", 14, "#b07d3a", {
          bold: true,
          fontFamily: SERIF,
        }),
        t("ed-title", 80, 110, 600, 150, "El arte de\ndescansar", 64, "#243b34", {
          bold: true,
          fontFamily: SERIF,
        }),
        t(
          "ed-sub",
          80,
          280,
          560,
          100,
          "Una casa de campo frente a la laguna, donde el tiempo pasa más despacio.",
          22,
          "#2a2a28",
          { fontFamily: SERIF },
        ),
        img("ed-portrait", 700, 90, 420, 560, "page-editorial-portrait", "Fachada"),
        img("ed-wide", 80, 420, 580, 240, "page-editorial-wide", "Interior"),
        divider("ed-line-1", 80, 720, 1040, "#b07d3a"),

        ...section(
          "ed-story",
          80,
          760,
          1040,
          "Nuestra historia",
          "Una casa con historia",
          "Nació como un refugio familiar y hoy abre sus puertas a quienes buscan calma.",
          EDITORIAL,
          SERIF,
        ),
        t(
          "ed-story-body",
          80,
          960,
          580,
          260,
          "Cada habitación conserva la escala de la casa original. El jardín, la luz de la tarde y el desayuno frente al agua siguen siendo parte de la rutina.",
          20,
          "#2a2a28",
          { fontFamily: SERIF },
        ),
        img("ed-story-img", 700, 960, 420, 320, "page-editorial-story", "Jardín"),

        ...section(
          "ed-experiences",
          80,
          1340,
          1040,
          "Experiencias",
          "Momentos para compartir",
          "Pequeños planes que hacen de una estadía algo propio.",
          EDITORIAL,
          SERIF,
        ),
        t("ed-exp-1", 80, 1560, 320, 80, "Desayunos frente al agua", 22, "#243b34", {
          bold: true,
          fontFamily: SERIF,
        }),
        t("ed-exp-2", 440, 1560, 320, 80, "Caminatas por la laguna", 22, "#243b34", {
          bold: true,
          fontFamily: SERIF,
        }),
        t("ed-exp-3", 800, 1560, 320, 80, "Tardes en el jardín", 22, "#243b34", {
          bold: true,
          fontFamily: SERIF,
        }),

        rect("ed-band-book", 0, 1680, 1200, 1120, "#f1e9d9"),
        ...section(
          "ed-book",
          80,
          1730,
          560,
          "Reservas",
          "Tu próxima estadía",
          "Elegí tus fechas y te respondemos personalmente.",
          EDITORIAL,
          SERIF,
        ),
        booking("ed-booking", 80, 1935, 600, 720),
        t(
          "ed-contact",
          720,
          1900,
          400,
          320,
          "Reservas\n+54 2241 00-0000\nreservas@tuhotel.com\nAv. Costanera s/n, Chascomús",
          20,
          "#2a2a28",
          { fontFamily: SERIF },
        ),
        divider("ed-line-2", 80, 2840, 1040, "#b07d3a"),

        rect("ed-footer", 0, 2960, 1200, 140, "#243b34"),
        t(
          "ed-foot",
          80,
          3000,
          1040,
          60,
          "Tu hotel · Chascomús · datos ficticios de demostración",
          14,
          "#fbf7ef",
          { align: "center", fontFamily: SERIF },
        ),
      ],
    },
  },
];

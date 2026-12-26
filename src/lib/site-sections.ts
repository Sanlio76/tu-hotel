/**
 * Secciones listas del editor (Paquete 19, Fase C). Cada sección es un grupo
 * de objetos existentes (texto, imagen, forma, botón, reserva): no agrega
 * tipos al esquema. Toman colores y tipografía del tema y se insertan al final
 * de la página o donde se sueltan, corriendo hacia abajo lo que queda debajo.
 */
import type { Canvas, CanvasObject, Theme } from "./website-model";

/** Datos del hotel que algunas secciones vuelcan en sus textos y botones. */
export type HotelSiteData = {
  name: string;
  whatsapp: string;
  address: string;
  email: string;
};

export type SectionKind =
  | "hero"
  | "rooms"
  | "services"
  | "gallery"
  | "location"
  | "booking"
  | "reviews"
  | "footer";

export const SECTION_KINDS: ReadonlyArray<{ id: SectionKind; label: string; hint: string }> = [
  { id: "hero", label: "Portada con foto", hint: "Foto grande, nombre y botón de reserva" },
  { id: "rooms", label: "Habitaciones con precio", hint: "Tres tarjetas con foto y precio por noche" },
  { id: "services", label: "Servicios con íconos", hint: "Wi-Fi, desayuno, estacionamiento, pileta" },
  { id: "gallery", label: "Galería", hint: "Cuatro fotos en grilla" },
  { id: "location", label: "Ubicación y contacto", hint: "Dirección, teléfono, email y WhatsApp" },
  { id: "booking", label: "Reserva destacada", hint: "El formulario de reserva con un título" },
  { id: "reviews", label: "Opiniones de huéspedes", hint: "Tres lugares para opiniones reales" },
  { id: "footer", label: "Pie con redes", hint: "Nombre del hotel y enlaces a redes" },
];

/** Ancho de diseño de las secciones; se escalan al ancho del lienzo. */
const BASE = 1200;

export type BuiltSection = { height: number; objects: CanvasObject[] };

type Draft = Omit<CanvasObject, "id"> & { key: string };

function photo(seed: string): string {
  return `https://picsum.photos/seed/${seed}/1200/800`;
}

function header(theme: Theme, kicker: string, title: string, sub: string): Draft[] {
  return [
    { key: "kicker", type: "text", x: 80, y: 60, w: 1040, h: 30, text: kicker.toUpperCase(), fontSize: 14, color: theme.accent, bold: true },
    { key: "title", type: "text", x: 80, y: 96, w: 1040, h: 64, text: title, fontSize: 40, color: theme.primary, bold: true },
    { key: "sub", type: "text", x: 80, y: 166, w: 1040, h: 56, text: sub, fontSize: 18, color: theme.text },
  ];
}

function sectionDrafts(kind: SectionKind, theme: Theme, data: HotelSiteData): { height: number; items: Draft[] } {
  const name = data.name.trim() || "Tu hotel";
  switch (kind) {
    case "hero":
      return {
        height: 560,
        items: [
          { key: "photo", type: "image", x: 0, y: 0, w: 1200, h: 560, url: photo("portada-hotel"), alt: `Portada de ${name}` },
          { key: "shade", type: "shape", shape: "rect", x: 0, y: 0, w: 1200, h: 560, fill: "rgba(0,0,0,0.35)" },
          { key: "title", type: "text", x: 80, y: 190, w: 1040, h: 90, text: name, fontSize: 60, color: "#ffffff", bold: true },
          { key: "sub", type: "text", x: 80, y: 290, w: 1040, h: 50, text: "Descanso, naturaleza y buena atención", fontSize: 22, color: "#ffffff" },
          { key: "cta", type: "button", x: 80, y: 370, w: 220, h: 56, label: "Reservar", action: "reserve", fill: theme.accent, color: "#ffffff", fontSize: 18, bold: true, radius: 10 },
        ],
      };
    case "rooms": {
      const cards: Draft[] = [0, 1, 2].flatMap((i) => {
        const x = 80 + i * 360;
        const names = ["Habitación doble", "Habitación familiar", "Suite"];
        return [
          { key: `room${i}-photo`, type: "image" as const, x, y: 250, w: 320, h: 220, url: photo(`habitacion-${i + 1}`), alt: names[i], radius: 12 },
          { key: `room${i}-name`, type: "text" as const, x, y: 484, w: 320, h: 36, text: names[i], fontSize: 22, color: theme.primary, bold: true },
          // Precio a completar por el hotel: no se inventan valores.
          { key: `room${i}-price`, type: "text" as const, x, y: 524, w: 320, h: 30, text: "Precio por noche: completalo", fontSize: 16, color: theme.text },
        ];
      });
      return {
        height: 600,
        items: [...header(theme, "Alojamiento", "Nuestras habitaciones", "Elegí la que mejor te quede."), ...cards],
      };
    }
    case "services": {
      const services: Array<[string, string]> = [
        ["📶", "Wi-Fi"],
        ["🍳", "Desayuno"],
        ["🅿️", "Estacionamiento"],
        ["🏊", "Pileta"],
      ];
      const items: Draft[] = services.flatMap(([icon, label], i) => {
        const x = 80 + i * 270;
        return [
          { key: `svc${i}-icon`, type: "text" as const, x, y: 250, w: 240, h: 60, text: icon, fontSize: 40, color: theme.primary, align: "center" as const },
          { key: `svc${i}-label`, type: "text" as const, x, y: 316, w: 240, h: 34, text: label, fontSize: 18, color: theme.text, align: "center" as const, bold: true },
        ];
      });
      return { height: 400, items: [...header(theme, "Servicios", "Todo lo que necesitás", "Comodidades incluidas en tu estadía."), ...items] };
    }
    case "gallery": {
      const items: Draft[] = [0, 1, 2, 3].map((i) => ({
        key: `photo${i}`,
        type: "image" as const,
        x: 80 + (i % 2) * 530,
        y: 250 + Math.floor(i / 2) * 330,
        w: 510,
        h: 310,
        url: photo(`galeria-${i + 1}`),
        alt: `Foto ${i + 1} de la galería`,
        radius: 12,
      }));
      return { height: 920, items: [...header(theme, "Galería", "Conocé el lugar", "Algunos rincones del hotel."), ...items] };
    }
    case "location": {
      const lines = [
        data.address.trim() || "Dirección del hotel",
        data.whatsapp.trim() ? `WhatsApp: ${data.whatsapp.trim()}` : "",
        data.email.trim(),
      ].filter(Boolean);
      const items: Draft[] = [
        { key: "info", type: "text", x: 80, y: 250, w: 640, h: 120, text: lines.join("\n"), fontSize: 20, color: theme.text },
      ];
      if (data.whatsapp.trim()) {
        items.push({ key: "wa", type: "button", x: 80, y: 390, w: 240, h: 54, label: "Escribinos por WhatsApp", action: "whatsapp", target: data.whatsapp.replace(/\D/g, ""), fill: theme.primary, color: "#ffffff", fontSize: 16, bold: true, radius: 10 });
      }
      return { height: 490, items: [...header(theme, "Ubicación", "Cómo llegar y contacto", "Estamos para ayudarte con tu reserva."), ...items] };
    }
    case "booking":
      return {
        height: 760,
        items: [
          { key: "bg", type: "shape", shape: "rect", x: 0, y: 0, w: 1200, h: 760, fill: theme.background },
          { key: "title", type: "text", x: 80, y: 60, w: 1040, h: 64, text: "Reservá tu estadía", fontSize: 40, color: theme.primary, bold: true, align: "center" },
          { key: "sub", type: "text", x: 80, y: 130, w: 1040, h: 40, text: "Elegí las fechas y te respondemos con la disponibilidad.", fontSize: 18, color: theme.text, align: "center" },
          { key: "widget", type: "booking", x: 300, y: 200, w: 600, h: 500 },
        ],
      };
    case "reviews": {
      // Lugares para opiniones reales que carga el hotel: nunca se inventan reseñas.
      const items: Draft[] = [0, 1, 2].flatMap((i) => {
        const x = 80 + i * 360;
        return [
          { key: `card${i}`, type: "shape" as const, shape: "rect" as const, x, y: 250, w: 320, h: 200, fill: "#ffffff", stroke: "#e7e2d8", strokeWidth: 1, radius: 12 },
          { key: `card${i}-text`, type: "text" as const, x: x + 24, y: 274, w: 272, h: 110, text: "Pegá acá una opinión real de un huésped (con su permiso).", fontSize: 16, color: theme.text },
          { key: `card${i}-who`, type: "text" as const, x: x + 24, y: 396, w: 272, h: 30, text: "Nombre del huésped", fontSize: 14, color: theme.accent, bold: true },
        ];
      });
      return { height: 510, items: [...header(theme, "Opiniones", "Lo que dicen nuestros huéspedes", "Opiniones de quienes ya se quedaron con nosotros."), ...items] };
    }
    case "footer":
      return {
        height: 200,
        items: [
          { key: "bg", type: "shape", shape: "rect", x: 0, y: 0, w: 1200, h: 200, fill: theme.primary },
          { key: "name", type: "text", x: 80, y: 50, w: 600, h: 40, text: name, fontSize: 24, color: "#ffffff", bold: true },
          { key: "note", type: "text", x: 80, y: 100, w: 600, h: 60, text: [data.address.trim(), data.email.trim()].filter(Boolean).join(" · ") || "Seguinos en redes", fontSize: 14, color: "#ffffff" },
          { key: "ig", type: "button", x: 820, y: 70, w: 140, h: 48, label: "Instagram", action: "url", target: "https://www.instagram.com/", variant: "outline", fill: "#ffffff", fontSize: 15, radius: 24 },
          { key: "fb", type: "button", x: 980, y: 70, w: 140, h: 48, label: "Facebook", action: "url", target: "https://www.facebook.com/", variant: "outline", fill: "#ffffff", fontSize: 15, radius: 24 },
        ],
      };
  }
}

/**
 * Arma una sección con ids nuevos, escalada al ancho del lienzo y con un
 * `groupId` común (se selecciona y mueve como un bloque).
 */
export function buildSection(
  kind: SectionKind,
  theme: Theme,
  canvasWidth: number,
  data: HotelSiteData,
  newId: () => string,
): BuiltSection {
  const { height, items } = sectionDrafts(kind, theme, data);
  const k = canvasWidth / BASE;
  const groupId = newId();
  return {
    height: Math.round(height * k),
    objects: items.map((item) => {
      const { key, ...rest } = item;
      void key;
      const obj: CanvasObject = {
        ...rest,
        id: newId(),
        groupId,
        x: Math.round(rest.x * k),
        y: Math.round(rest.y * k),
        w: Math.max(24, Math.round(rest.w * k)),
        h: Math.max(rest.type === "shape" && rest.shape === "line" ? 2 : 24, Math.round(rest.h * k)),
      };
      if (obj.fontSize) obj.fontSize = Math.max(10, Math.round(obj.fontSize * k));
      return obj;
    }),
  };
}

/** Borde inferior del contenido visible (0 si no hay nada visible; los ocultos en Capas no cuentan). */
export function contentBottom(objects: CanvasObject[]): number {
  return objects.reduce((max, o) => (o.hidden ? max : Math.max(max, o.y + o.h)), 0);
}

/**
 * Inserta una sección en `atY` (px del lienzo) o, sin posición, al final del
 * contenido. Lo que empieza en `atY` o más abajo baja lo que mide la sección;
 * el lienzo crece si hace falta.
 */
export function insertSection(canvas: Canvas, section: BuiltSection, atY?: number): Canvas {
  const bottom = contentBottom(canvas.objects);
  const y0 = Math.round(Math.max(0, Math.min(atY ?? bottom, bottom)));
  const moved = canvas.objects.map((o) => (o.y >= y0 ? { ...o, y: o.y + section.height } : o));
  const added = section.objects.map((o) => ({ ...o, y: o.y + y0 }));
  const objects = [...moved, ...added];
  return {
    ...canvas,
    height: Math.max(canvas.height, contentBottom(objects)),
    objects,
  };
}

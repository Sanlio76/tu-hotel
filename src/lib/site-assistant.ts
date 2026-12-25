import type { CanvasObject, Theme, WebsiteContent } from "@/lib/website";

/**
 * Asistente de contenido y diseño del sitio, versión **local y determinista**.
 *
 * No usa red, claves, cuentas ni costos: recibe el borrador actual, arma una
 * propuesta y devuelve un contenido nuevo. El editor la aplica como un solo
 * paso de historial, así que siempre se puede deshacer con Ctrl+Z.
 *
 * Este módulo es seguro para componentes cliente: solo importa tipos.
 */

export const TEXT_ASSIST_ACTION_VALUES = [
  "polish",
  "shorten",
  "expand",
  "closer",
  "headline",
  "cta",
] as const;

export type TextAssistAction = (typeof TEXT_ASSIST_ACTION_VALUES)[number];

export type DesignAssistAction = "palette" | "hierarchy" | "margins" | "contrast";

export type AssistAction = TextAssistAction | DesignAssistAction;

export type AssistantChange = {
  label: string;
  before: string;
  after: string;
};

export type AssistantProposal = {
  action: AssistAction;
  title: string;
  summary: string;
  changes: AssistantChange[];
  /** Borrador completo con la propuesta aplicada; no modifica el original. */
  next: WebsiteContent;
};

export type AssistantRequest =
  | { kind: "text"; action: TextAssistAction; objectId: string }
  | { kind: "design"; action: DesignAssistAction };

export type AssistantResult =
  | { ok: true; proposal: AssistantProposal }
  | { ok: false; error: string };

export const TEXT_ASSIST_ACTIONS: ReadonlyArray<{
  value: TextAssistAction;
  label: string;
  hint: string;
}> = [
  {
    value: "polish",
    label: "Mejorar redacción",
    hint: "Ordena espacios, mayúsculas y puntuación.",
  },
  {
    value: "shorten",
    label: "Acortar",
    hint: "Deja la idea principal en menos palabras.",
  },
  {
    value: "expand",
    label: "Ampliar",
    hint: "Suma una frase breve al texto.",
  },
  {
    value: "closer",
    label: "Tono cercano",
    hint: "Pasa el texto a un trato de vos.",
  },
  {
    value: "headline",
    label: "Convertir en título",
    hint: "Recorta a una línea corta y sin punto final.",
  },
  {
    value: "cta",
    label: "Llamado a la acción",
    hint: "Propone una frase para invitar a reservar.",
  },
];

export const DESIGN_ASSIST_ACTIONS: ReadonlyArray<{
  value: DesignAssistAction;
  label: string;
  hint: string;
}> = [
  {
    value: "palette",
    label: "Probar otra paleta",
    hint: "Cambia los colores del tema y el fondo del lienzo.",
  },
  {
    value: "hierarchy",
    label: "Ordenar jerarquía",
    hint: "Ajusta el tamaño de los textos principales.",
  },
  {
    value: "margins",
    label: "Márgenes parejos",
    hint: "Alinea los textos a un margen común.",
  },
  {
    value: "contrast",
    label: "Mejorar contraste",
    hint: "Cambia el color de los textos que no se leen bien.",
  },
];

/** Paletas ficticias, pensadas para el tipo de contenido del hotel. */
export const ASSIST_PALETTES: ReadonlyArray<{
  id: string;
  name: string;
  theme: Theme;
}> = [
  {
    id: "bosque",
    name: "Bosque sereno",
    theme: {
      primary: "#14524a",
      accent: "#c08a2e",
      background: "#f7f3e8",
      text: "#1f2d29",
      font: "sans",
    },
  },
  {
    id: "arena",
    name: "Arena cálida",
    theme: {
      primary: "#8a4b2f",
      accent: "#c9a227",
      background: "#fbf6ee",
      text: "#2f2620",
      font: "sans",
    },
  },
  {
    id: "noche",
    name: "Noche elegante",
    theme: {
      primary: "#26303d",
      accent: "#c2a36b",
      background: "#f5f5f4",
      text: "#1c1917",
      font: "sans",
    },
  },
  {
    id: "oliva",
    name: "Oliva y crema",
    theme: {
      primary: "#4d5d3a",
      accent: "#b5651d",
      background: "#f6f2e7",
      text: "#26301f",
      font: "sans",
    },
  },
];

const MIN_CONTRAST = 4.5;

/** Semilla estable para que la misma entrada produzca siempre la misma propuesta. */
function seed(text: string): number {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  }
  return h;
}

function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

function capitalizeFirst(line: string): string {
  return line.replace(
    /^([^a-zA-ZáéíóúñüÁÉÍÓÚÑÜ]*)([a-záéíóúñü])/,
    (_m, prefix: string, letter: string) => prefix + letter.toUpperCase(),
  );
}

function polishText(text: string): string | null {
  let out = tidy(text)
    .replace(/ +([,.;:!?])/g, "$1")
    .replace(/([,;:])(?=\S)/g, "$1 ");
  out = out
    .split("\n")
    .map(capitalizeFirst)
    .join("\n")
    .trim();
  if (out.length === 0) return null;
  if (!/[.!?…:;]$/.test(out)) out = `${out}.`;
  return out === text ? null : out;
}

function shortenText(text: string): string | null {
  const clean = tidy(text).replace(/\s+/g, " ").trim();
  if (clean.length <= 24) return null;
  const limit = Math.max(24, Math.round(clean.length * 0.6));
  let cut = clean.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace >= 12) cut = cut.slice(0, lastSpace);
  cut = cut.replace(/[\s,;:\-–—]+$/, "");
  if (cut.length === 0) return null;
  const out = `${cut}…`;
  return out.length < clean.length ? out : null;
}

const WARM_ENDINGS = [
  "Te esperamos para vivirlo.",
  "Un lugar pensado para descansar.",
  "Escribinos y te contamos más.",
  "Cada detalle está preparado para vos.",
];

function expandText(text: string): string | null {
  const base = polishText(text) ?? tidy(text).trim();
  if (base.length === 0 || base.length >= 240) return null;
  const ending = WARM_ENDINGS[seed(base) % WARM_ENDINGS.length];
  if (base.includes(ending)) return null;
  return `${base} ${ending}`;
}

const CLOSER_REPLACEMENTS: ReadonlyArray<[RegExp, string]> = [
  [/\bUsted\b/g, "Vos"],
  [/\busted\b/g, "vos"],
  [/\bEstimado huésped\b/g, "Hola"],
  [/\bestimado huésped\b/g, "hola"],
  [/\bSerá un placer\b/g, "Nos encantará"],
  [/\bserá un placer\b/g, "nos encantará"],
  [/\bNo dude en\b/g, "No dudes en"],
  [/\bno dude en\b/g, "no dudes en"],
  [/\bContáctenos\b/g, "Escribinos"],
  [/\bcontáctenos\b/g, "escribinos"],
  [/\bSolicite\b/g, "Pedí"],
  [/\bsolicite\b/g, "pedí"],
];

function closerText(text: string): string | null {
  const base = tidy(text);
  if (base.length === 0) return null;
  let out = base;
  for (const [pattern, replacement] of CLOSER_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  if (out === base) {
    if (base.length > 200) return null;
    out = `${polishText(base) ?? base} ${WARM_ENDINGS[seed(base) % WARM_ENDINGS.length]}`;
  }
  return out === text ? null : out;
}

function headlineText(text: string): string | null {
  const firstLine = tidy(text).split("\n")[0] ?? "";
  let out = firstLine.split(/[.!?]\s+/)[0].replace(/[\s.!?,;:…]+$/, "").trim();
  if (out.length === 0) return null;
  const limit = 70;
  if (out.length > limit) {
    out = out.slice(0, limit);
    const lastSpace = out.lastIndexOf(" ");
    if (lastSpace >= 30) out = out.slice(0, lastSpace);
    out = out.replace(/[\s,;:.\-–—]+$/, "");
  }
  out = capitalizeFirst(out);
  return out === text.trim() || out.length === 0 ? null : out;
}

const CALLS_TO_ACTION = [
  "Reservá tu estadía",
  "Consultá disponibilidad",
  "Escribinos para reservar",
];

function ctaText(text: string): string | null {
  const clean = tidy(text);
  if (clean.length === 0) return null;
  const out = CALLS_TO_ACTION[seed(clean) % CALLS_TO_ACTION.length];
  return out === clean ? null : out;
}

function transformText(text: string, action: TextAssistAction): string | null {
  switch (action) {
    case "polish":
      return polishText(text);
    case "shorten":
      return shortenText(text);
    case "expand":
      return expandText(text);
    case "closer":
      return closerText(text);
    case "headline":
      return headlineText(text);
    case "cta":
      return ctaText(text);
  }
}

const TEXT_COPY: Record<
  TextAssistAction,
  { title: string; summary: string; noChange: string }
> = {
  polish: {
    title: "Redacción más prolija",
    summary: "Se normalizaron espacios, mayúsculas y puntuación.",
    noChange: "El texto ya está prolijo. No hay cambios para proponer.",
  },
  shorten: {
    title: "Versión más corta",
    summary: "Se conservó la idea principal con menos palabras.",
    noChange: "El texto ya es breve. No hay nada que acortar.",
  },
  expand: {
    title: "Texto ampliado",
    summary: "Se agregó una frase de cierre acorde al contenido.",
    noChange: "El texto ya es largo. Conviene dividirlo en dos objetos.",
  },
  closer: {
    title: "Tono más cercano",
    summary: "Se reemplazaron fórmulas formales por un trato de vos.",
    noChange: "El texto ya tiene un tono cercano.",
  },
  headline: {
    title: "Título corto",
    summary: "Se dejó una sola línea, sin punto final.",
    noChange: "El texto ya funciona como título.",
  },
  cta: {
    title: "Llamado a la acción",
    summary: "Se propone una frase breve para invitar a reservar.",
    noChange: "El texto ya es un llamado a la acción.",
  },
};

const DESIGN_COPY: Record<DesignAssistAction, { title: string; summary: string }> = {
  palette: {
    title: "Paleta alternativa",
    summary: "Se cambian los colores del tema y el fondo del lienzo.",
  },
  hierarchy: {
    title: "Jerarquía tipográfica",
    summary: "Los textos principales quedan ordenados de título a cuerpo.",
  },
  margins: {
    title: "Márgenes parejos",
    summary: "Los textos se alinean a un margen común del lienzo.",
  },
  contrast: {
    title: "Contraste legible",
    summary: "Se corrige el color de los textos con poco contraste.",
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function shortLabel(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 26 ? `${clean.slice(0, 25)}…` : clean || "(sin texto)";
}

function clone(content: WebsiteContent): WebsiteContent {
  return JSON.parse(JSON.stringify(content)) as WebsiteContent;
}

/** Convierte `#rgb` o `#rrggbb` a componentes 0-255; null si no es un color sólido. */
export function parseHexColor(value: string | undefined): [number, number, number] | null {
  if (!value) return null;
  const raw = value.trim().toLowerCase();
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(raw);
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function channelLuminance(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(value: string): number | null {
  const rgb = parseHexColor(value);
  if (!rgb) return null;
  return (
    0.2126 * channelLuminance(rgb[0]) +
    0.7152 * channelLuminance(rgb[1]) +
    0.0722 * channelLuminance(rgb[2])
  );
}

/** Relación de contraste WCAG entre dos colores hex; null si alguno no es sólido. */
export function contrastRatio(a: string, b: string): number | null {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (la === null || lb === null) return null;
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function nextPalette(content: WebsiteContent): (typeof ASSIST_PALETTES)[number] {
  const index = ASSIST_PALETTES.findIndex(
    (palette) =>
      palette.theme.primary.toLowerCase() === content.theme.primary.trim().toLowerCase(),
  );
  if (index === -1) return ASSIST_PALETTES[0];
  return ASSIST_PALETTES[(index + 1) % ASSIST_PALETTES.length];
}

function palettePlan(content: WebsiteContent): {
  changes: AssistantChange[];
  next: WebsiteContent;
} | null {
  const palette = nextPalette(content);
  const next = clone(content);
  next.theme = { ...next.theme, ...palette.theme, font: content.theme.font };
  const changes: AssistantChange[] = [
    { label: "Color principal", before: content.theme.primary, after: palette.theme.primary },
    { label: "Color de acento", before: content.theme.accent, after: palette.theme.accent },
    { label: "Color de texto", before: content.theme.text, after: palette.theme.text },
  ];
  if (content.canvas.background !== palette.theme.background) {
    next.canvas.background = palette.theme.background;
    changes.push({
      label: "Fondo del lienzo",
      before: content.canvas.background,
      after: palette.theme.background,
    });
  }
  return { changes, next };
}

function hierarchyPlan(content: WebsiteContent): {
  changes: AssistantChange[];
  next: WebsiteContent;
} | null {
  const candidates = content.canvas.objects
    .map((object, index) => ({ object, index }))
    .filter(
      ({ object }) =>
        object.type === "text" &&
        !object.locked &&
        !object.hidden &&
        (object.text ?? "").trim().length > 0,
    )
    .sort((a, b) => {
      const sizeA = a.object.fontSize ?? 24;
      const sizeB = b.object.fontSize ?? 24;
      if (sizeB !== sizeA) return sizeB - sizeA;
      return b.object.w * b.object.h - a.object.w * a.object.h;
    });

  if (candidates.length === 0) return null;

  const width = content.canvas.width;
  const sizes = [
    clamp(width / 18, 30, 96),
    clamp(width / 30, 20, 48),
    clamp(width / 45, 14, 24),
  ];
  const next = clone(content);
  const changes: AssistantChange[] = [];

  candidates.slice(0, 3).forEach(({ object, index }, rank) => {
    const target = sizes[rank];
    const current = object.fontSize ?? 24;
    const isTitle = rank === 0;
    if (current === target && (!isTitle || object.bold === true)) return;
    next.canvas.objects[index] = {
      ...next.canvas.objects[index],
      fontSize: target,
      ...(isTitle ? { bold: true } : {}),
    };
    changes.push({
      label: `Tamaño · ${shortLabel(object.text ?? "")}`,
      before: `${current}`,
      after: `${target}${isTitle ? " · negrita" : ""}`,
    });
  });

  return changes.length > 0 ? { changes, next } : null;
}

function marginsPlan(content: WebsiteContent): {
  changes: AssistantChange[];
  next: WebsiteContent;
} | null {
  const margin = clamp(content.canvas.width * 0.07, 24, 160);
  const available = Math.max(120, content.canvas.width - margin * 2);
  const next = clone(content);
  const changes: AssistantChange[] = [];

  content.canvas.objects.forEach((object, index) => {
    if (object.type !== "text" || object.locked || object.hidden) return;
    const x = margin;
    const w = Math.min(object.w, available);
    if (object.x === x && object.w === w) return;
    next.canvas.objects[index] = { ...next.canvas.objects[index], x, w };
    changes.push({
      label: `Posición · ${shortLabel(object.text ?? "")}`,
      before: `x ${Math.round(object.x)} · ancho ${Math.round(object.w)}`,
      after: `x ${x} · ancho ${Math.round(w)}`,
    });
  });

  return changes.length > 0 ? { changes, next } : null;
}

function backdropColor(
  content: WebsiteContent,
  objectIndex: number,
  object: CanvasObject,
): string | null {
  const cx = object.x + object.w / 2;
  const cy = object.y + object.h / 2;
  for (let i = objectIndex - 1; i >= 0; i--) {
    const behind = content.canvas.objects[i];
    if (behind.hidden || behind.type !== "shape" || behind.shape === "line") continue;
    if (!behind.fill || behind.fill.trim().toLowerCase() === "none") continue;
    if (cx < behind.x || cx > behind.x + behind.w || cy < behind.y || cy > behind.y + behind.h) {
      continue;
    }
    if (parseHexColor(behind.fill)) return behind.fill;
  }
  return parseHexColor(content.canvas.background) ? content.canvas.background : null;
}

function contrastPlan(content: WebsiteContent): {
  changes: AssistantChange[];
  next: WebsiteContent;
} | null {
  const next = clone(content);
  const changes: AssistantChange[] = [];
  const candidates = [content.theme.text, "#111111", "#ffffff"];

  content.canvas.objects.forEach((object, index) => {
    if (object.type !== "text" || object.locked || object.hidden) return;
    if ((object.text ?? "").trim().length === 0) return;
    const backdrop = backdropColor(content, index, object);
    if (!backdrop) return;
    const current = object.color ?? content.theme.text;
    const currentRatio = contrastRatio(current, backdrop);
    if (currentRatio === null || currentRatio >= MIN_CONTRAST) return;

    let best: { color: string; ratio: number } | null = null;
    for (const candidate of candidates) {
      const ratio = contrastRatio(candidate, backdrop);
      if (ratio === null) continue;
      if (!best || ratio > best.ratio) best = { color: candidate, ratio };
    }
    if (!best || best.ratio <= currentRatio + 0.5) return;

    next.canvas.objects[index] = { ...next.canvas.objects[index], color: best.color };
    changes.push({
      label: `Color · ${shortLabel(object.text ?? "")}`,
      before: `${current} (${currentRatio.toFixed(1)}:1)`,
      after: `${best.color} (${best.ratio.toFixed(1)}:1)`,
    });
  });

  return changes.length > 0 ? { changes, next } : null;
}

function designPlan(
  content: WebsiteContent,
  action: DesignAssistAction,
): { changes: AssistantChange[]; next: WebsiteContent } | null {
  switch (action) {
    case "palette":
      return palettePlan(content);
    case "hierarchy":
      return hierarchyPlan(content);
    case "margins":
      return marginsPlan(content);
    case "contrast":
      return contrastPlan(content);
  }
}

/**
 * Arma una propuesta de texto a partir de un resultado ya calculado (motor
 * local o proveedor real), validando el objeto y el contenido recibido.
 * Función pura: no modifica el borrador original.
 */
export function buildTextProposal(
  content: WebsiteContent,
  objectId: string,
  action: TextAssistAction,
  after: string,
  meta?: { title?: string; summary?: string },
): AssistantResult {
  const index = content.canvas.objects.findIndex((object) => object.id === objectId);
  if (index === -1) {
    return { ok: false, error: "El objeto seleccionado ya no existe en el borrador." };
  }
  const object = content.canvas.objects[index];
  if (object.type !== "text") {
    return { ok: false, error: "Esta acción necesita un objeto de texto seleccionado." };
  }
  if (object.locked) {
    return { ok: false, error: "El texto está bloqueado. Desbloquealo para editarlo." };
  }
  if (object.hidden) {
    return { ok: false, error: "El texto está oculto: mostralo desde Capas para usar el asistente." };
  }
  const current = object.text ?? "";
  if (current.trim().length === 0) {
    return { ok: false, error: "El texto está vacío: escribí algo antes de usar el asistente." };
  }
  if (after.trim().length === 0) {
    return { ok: false, error: "La propuesta quedó vacía. Probá de nuevo." };
  }
  if (after === current) {
    return { ok: false, error: TEXT_COPY[action].noChange };
  }

  const next = clone(content);
  next.canvas.objects[index] = { ...next.canvas.objects[index], text: after };

  return {
    ok: true,
    proposal: {
      action,
      title: meta?.title ?? TEXT_COPY[action].title,
      summary: meta?.summary ?? TEXT_COPY[action].summary,
      changes: [
        {
          label: `Texto (${current.length} → ${after.length} caracteres)`,
          before: current,
          after,
        },
      ],
      next,
    },
  };
}

/**
 * Arma una propuesta a partir del borrador actual. Función pura: no toca el
 * contenido recibido, no lee variables de entorno y no hace ninguna llamada.
 */
export function proposeAssist(
  content: WebsiteContent,
  request: AssistantRequest,
): AssistantResult {
  if (request.kind === "text") {
    const index = content.canvas.objects.findIndex((object) => object.id === request.objectId);
    if (index === -1) {
      return { ok: false, error: "El objeto seleccionado ya no existe en el borrador." };
    }
    const object = content.canvas.objects[index];
    if (object.type !== "text") {
      return { ok: false, error: "Esta acción necesita un objeto de texto seleccionado." };
    }
    if (object.locked) {
      return { ok: false, error: "El texto está bloqueado. Desbloquealo para editarlo." };
    }
    if (object.hidden) {
      return { ok: false, error: "El texto está oculto: mostralo desde Capas para usar el asistente." };
    }
    const current = object.text ?? "";
    if (current.trim().length === 0) {
      return { ok: false, error: "El texto está vacío: escribí algo antes de usar el asistente." };
    }
    const after = transformText(current, request.action);
    if (after === null) {
      return {
        ok: false,
        error: TEXT_COPY[request.action].noChange,
      };
    }
    return buildTextProposal(content, request.objectId, request.action, after);
  }

  const plan = designPlan(content, request.action);
  if (!plan) {
    const empty =
      content.canvas.objects.filter((object) => object.type === "text" && !object.hidden).length === 0;
    if (empty && request.action !== "palette") {
      return { ok: false, error: "Todavía no hay textos en el lienzo para esta acción." };
    }
    return {
      ok: false,
      error:
        request.action === "palette"
          ? "Ya se está usando la última paleta disponible."
          : "No se encontraron cambios que mejoren el diseño actual.",
    };
  }

  return {
    ok: true,
    proposal: {
      action: request.action,
      title: DESIGN_COPY[request.action].title,
      summary: DESIGN_COPY[request.action].summary,
      changes: plan.changes,
      next: plan.next,
    },
  };
}

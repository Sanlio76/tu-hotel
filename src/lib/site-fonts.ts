/**
 * Tipografías a elección para los objetos de texto del sitio.
 * Las self-hosted usan las variables CSS de site-font-google.ts (next/font);
 * las "Sistema" conservan EXACTAMENTE los valores viejos para no romper el
 * contenido ya guardado.
 */
export const SITE_FONTS: Array<{ label: string; value: string }> = [
  // Serif para títulos (self-hosted)
  { label: "Fraunces (serif)", value: "var(--font-fraunces), Georgia, 'Times New Roman', serif" },
  { label: "Cormorant Garamond (serif)", value: "var(--font-cormorant), Georgia, 'Times New Roman', serif" },
  { label: "Playfair Display (serif)", value: "var(--font-playfair), Georgia, 'Times New Roman', serif" },
  { label: "Lora (serif)", value: "var(--font-lora), Georgia, 'Times New Roman', serif" },
  // Sans para texto (self-hosted)
  { label: "Inter (sans)", value: "var(--font-inter), system-ui, sans-serif" },
  { label: "DM Sans (sans)", value: "var(--font-dm-sans), system-ui, sans-serif" },
  { label: "Montserrat (sans)", value: "var(--font-montserrat), system-ui, sans-serif" },
  { label: "Nunito Sans (sans)", value: "var(--font-nunito-sans), system-ui, sans-serif" },
  // Sistema (valores históricos, compatibilidad hacia atrás)
  { label: "Sistema (moderna)", value: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { label: "Sistema · Georgia (serif)", value: "Georgia, 'Times New Roman', serif" },
  { label: "Sistema · Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Sistema · Helvetica", value: "Helvetica, Arial, sans-serif" },
  { label: "Sistema · Times New Roman", value: "'Times New Roman', Times, serif" },
  { label: "Sistema · Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Sistema · Trebuchet MS", value: "'Trebuchet MS', Tahoma, sans-serif" },
  { label: "Sistema · Palatino (serif)", value: "Palatino, 'Palatino Linotype', 'Book Antiqua', serif" },
  { label: "Sistema · Courier (mono)", value: "'Courier New', Courier, monospace" },
];

/** Valores self-hosted listos para aplicar comos (título = serif, texto = sans). */
export const SITE_FONT_SERIF = {
  fraunces: "var(--font-fraunces), Georgia, 'Times New Roman', serif",
  cormorant: "var(--font-cormorant), Georgia, 'Times New Roman', serif",
  playfair: "var(--font-playfair), Georgia, 'Times New Roman', serif",
  lora: "var(--font-lora), Georgia, 'Times New Roman', serif",
} as const;

export const SITE_FONT_SANS = {
  inter: "var(--font-inter), system-ui, sans-serif",
  dmSans: "var(--font-dm-sans), system-ui, sans-serif",
  montserrat: "var(--font-montserrat), system-ui, sans-serif",
  nunitoSans: "var(--font-nunito-sans), system-ui, sans-serif",
} as const;

/** Combinaciones sugeridas del editor: aplica título + texto de una vez. */
export const SITE_FONT_COMBOS: Array<{
  label: string;
  title: string;
  body: string;
}> = [
  { label: "Fraunces + Inter", title: SITE_FONT_SERIF.fraunces, body: SITE_FONT_SANS.inter },
  { label: "Cormorant Garamond + Montserrat", title: SITE_FONT_SERIF.cormorant, body: SITE_FONT_SANS.montserrat },
  { label: "Playfair Display + DM Sans", title: SITE_FONT_SERIF.playfair, body: SITE_FONT_SANS.dmSans },
  { label: "Lora + Nunito Sans", title: SITE_FONT_SERIF.lora, body: SITE_FONT_SANS.nunitoSans },
];

/** Tamaño desde el cual un texto cuenta como título para las combinaciones. */
export const TITLE_FONT_MIN_SIZE = 40;

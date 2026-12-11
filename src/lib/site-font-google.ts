import {
  Cormorant_Garamond,
  DM_Sans,
  Fraunces,
  Inter,
  Lora,
  Montserrat,
  Nunito_Sans,
  Playfair_Display,
} from "next/font/google";

/**
 * Tipografías self-hosted del sitio público (next/font descarga y aloja los
 * archivos; el navegador no pide nada a Google en runtime). Cada una expone
 * su variable CSS, que usan los valores de `SITE_FONTS` en site-fonts.ts.
 * `preload: false`: solo se descarga la que realmente se aplica en la página.
 */

export const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const cormorantGaramond = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  display: "swap",
  preload: false,
  weight: ["400", "500", "600", "700"],
});

export const playfairDisplay = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const lora = Lora({
  variable: "--font-lora",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export const nunitoSans = Nunito_Sans({
  variable: "--font-nunito-sans",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

/** Clases de variables CSS de todas las fuentes del sitio (para el contenedor raíz). */
export const SITE_FONT_VARIABLES = [
  fraunces.variable,
  cormorantGaramond.variable,
  playfairDisplay.variable,
  lora.variable,
  inter.variable,
  dmSans.variable,
  montserrat.variable,
  nunitoSans.variable,
].join(" ");

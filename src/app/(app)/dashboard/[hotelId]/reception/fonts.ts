import { Bricolage_Grotesque, Inter } from "next/font/google";

/**
 * Tipografías de Recepción (etapa 1+): Bricolage Grotesque 800 para
 * títulos y números grandes, Inter para el texto. Se cargan una sola
 * vez por pantalla que las usa (variables CSS para los tokens --rec-*).
 */
export const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["800"],
  variable: "--font-bricolage",
});

export const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
});

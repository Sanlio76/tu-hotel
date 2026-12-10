import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";

export const metadata: Metadata = {
  title: "La Giraldilla · Plataforma hotelera",
  description:
    "Plataforma de gestión hotelera multi-hotel. Entorno de demostración con datos ficticios.",
  // Staging no debe aparecer en Google, salvo opt-in explícito por entorno.
  robots: allowIndexing
    ? { index: true, follow: true }
    : { index: false, follow: false },
  // TODO(favicon): logo propio en diseño aparte. Cuando exista, usar:
  // icons: { icon: "/favicon.ico" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-cream text-stone-900">{children}</body>
    </html>
  );
}

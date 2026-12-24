import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Quicksand } from "next/font/google";
import { headers } from "next/headers";

import { Suspense } from "react";
import { preload } from "react-dom";

import { BarraDeNavegacion } from "@/components/brand/barra-de-navegacion";
import { CARGA } from "@/components/brand/carga.config";
import { PrecargaDeCarga } from "@/components/brand/pantalla-de-carga";
import { ServiceWorkerRegister } from "@/components/service-worker-register";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Logotipo tuhotel (D-172). Variable propia para no chocar con el token
// `--font-brand` de Tailwind, que la toma en globals.css.
const quicksand = Quicksand({
  variable: "--font-quicksand",
  subsets: ["latin"],
  weight: ["700"],
  display: "swap",
});

const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";

export const metadata: Metadata = {
  title: "tuhotel · Plataforma hotelera",
  description:
    "Plataforma de gestión hotelera multi-hotel. Entorno de demostración con datos ficticios.",
  // Staging no debe aparecer en Google, salvo opt-in explícito por entorno.
  robots: allowIndexing
    ? { index: true, follow: true }
    : { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  // Favicon: `app/favicon.ico` (16/32/48) lo agrega Next por convención;
  // `app/icon.svg` (navegadores modernos) se declara acá porque, con `icons`
  // definido, Next no agrega su link por sí solo.
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "tuhotel",
  },
};

export const viewport: Viewport = {
  themeColor: "#134e48",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // En las páginas públicas del hotel (`/h/…` o dominio propio, señalados por
  // el proxy) no va la marca tuhotel al cargar: ni precarga del logo.
  const hdrs = await headers();
  const isHotelSite =
    hdrs.get("x-hotel-site") === "1" || (hdrs.get("x-pathname") ?? "").startsWith("/h/");
  // Pantalla de carga (Paquete 21): la entrada del logo se descarga de antemano, con baja
  // prioridad, para que aparezca al instante si una página tarda.
  if (!isHotelSite) {
    preload(CARGA.entrada, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });
    // Con «reducir movimiento» se muestra el logo quieto: se precarga solo en ese caso.
    preload(CARGA.quieto, { as: "image", fetchPriority: "low", media: "(prefers-reduced-motion: reduce)" });
  }
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} ${quicksand.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-cream text-stone-900">
        <ServiceWorkerRegister />
        {!isHotelSite && <PrecargaDeCarga />}
        {/* useSearchParams necesita su propio Suspense para no frenar el render de la página. */}
        <Suspense fallback={null}>
          <BarraDeNavegacion />
        </Suspense>
        {children}
      </body>
    </html>
  );
}

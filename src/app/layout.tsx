import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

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

const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";

export const metadata: Metadata = {
  title: "tuhotel · Plataforma hotelera",
  description:
    "Plataforma de gestión hotelera multi-hotel. Entorno de demostración con datos ficticios.",
  // Staging no debe aparecer en Google, salvo opt-in explícito por entorno.
  robots: allowIndexing
    ? { index: true, follow: true }
    : { index: false, follow: false },
  // TODO(favicon): logo propio en diseño aparte. Cuando exista, usar:
  // icons: { icon: "/favicon.ico" },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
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
      <body className="min-h-full bg-cream text-stone-900">
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}

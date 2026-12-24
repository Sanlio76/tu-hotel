import type { NextConfig } from "next";

/**
 * Cabeceras de seguridad para todas las rutas (8.6, hallazgo bajo).
 * La CSP permite los scripts en línea y estilos que Next.js necesita para la
 * hidratación y el lienzo, pero bloquea fuentes externas, objetos y framing.
 */
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // Web Analytics de Cloudflare (D-184). El envío de datos ya lo permite
      // connect-src (https:), así que solo hace falta habilitar su script.
      "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' https: data: blob:",
      "font-src 'self' data:",
      "connect-src 'self' https: wss:",
      "worker-src 'self'",
      // Mapa dentro del sistema (agenda): embed de OpenStreetMap, sin API key.
      // Videos de eventos: YouTube/Vimeo embebidos y archivos del propio bucket.
      "frame-src 'self' https://www.openstreetmap.org https://www.youtube-nocookie.com https://player.vimeo.com",
      "media-src 'self' https://*.supabase.co",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // camera=(self): solo el propio origen puede usar la cámara (escaneo QR de recepción/POS).
    value:
      // geolocation=(self): el mapa de la agenda puede marcar tu ubicación actual.
      "camera=(self), microphone=(), geolocation=(self), payment=(), usb=()",
  },
];

const nextConfig: NextConfig = {
  // El proxy bufferiza el body (máx. 10 MB por defecto): las subidas de PDF
  // (10 MB) y de video de agenda (20 MB) necesitan más margen para no truncarse.
  experimental: {
    proxyClientMaxBodySize: "25mb",
  },
  headers() {
    // La vista previa de pantallas del huésped (Etapa 2) se embebe en un iframe
    // desde el editor (mismo origen, con permiso de edición): solo esa ruta
    // admite ser enmarcada por el propio origen; el resto sigue con 'none'.
    const guestPreviewHeaders = securityHeaders.map((h) =>
      h.key === "Content-Security-Policy"
        ? { ...h, value: h.value.replace("frame-ancestors 'none'", "frame-ancestors 'self'") }
        : h.key === "X-Frame-Options"
          ? { ...h, value: "SAMEORIGIN" }
          : h,
    );
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/preview/:hotelId/pantallas", headers: guestPreviewHeaders },
    ];
  },
  // Cache Components y Partial Prefetching no corren aún en Cloudflare Workers
  // (OpenNext PR #1318): provocan que las páginas SSR se cuelguen. Se desactivan
  // para que la app funcione en el borde; son optimizaciones de rendimiento, no
  // funcionales. Rehabilitarlas al volver a un host Node (Netlify/Vercel).
  cacheComponents: false,
  partialPrefetching: false,
  images: {
    // picsum.photos es contenido ficticio de demo: nunca en producción.
    remotePatterns: [
      ...(process.env.APP_ENV === "production"
        ? []
        : [{ protocol: "https" as const, hostname: "picsum.photos" }]),
      { protocol: "https", hostname: "*.supabase.co" },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

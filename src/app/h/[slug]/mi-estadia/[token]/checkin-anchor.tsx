"use client";

import { useEffect } from "react";

/**
 * Ancla `#checkin` con páginas múltiples (Paquete 26, M4): la ruta vieja
 * `/checkin/{token}` redirige a `mi-estadia#checkin`; si el bloque check-in
 * vive en otra página, se recarga en `?p={esa-pagina}#checkin` para que el
 * navegador despliegue exactamente esa sección. Sin esa página visible, no
 * hace nada (el ancla simplemente no encuentra destino).
 */
export function CheckinAnchorRedirect({
  activePageId,
  checkinPageId,
}: {
  activePageId: string;
  checkinPageId: string | null;
}) {
  useEffect(() => {
    if (!checkinPageId || checkinPageId === activePageId) return;
    if (!window.location.hash.startsWith("#checkin")) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("p") === checkinPageId) return;
    params.set("p", checkinPageId);
    window.location.replace(`${window.location.pathname}?${params.toString()}#checkin`);
  }, [activePageId, checkinPageId]);

  return null;
}

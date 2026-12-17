"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Flecha de un <details>: gira 180° cuando el desplegable está abierto.
 * Escucha el evento nativo `toggle` del <details> y aplica el giro con estilo
 * en línea (no depende de CSS nuevo en caché).
 */
export function DetailsChevron() {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const details = ref.current?.closest("details");
    if (!details) return;
    const sync = () => setOpen(details.open);
    sync();
    details.addEventListener("toggle", sync);
    return () => details.removeEventListener("toggle", sync);
  }, []);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="inline-block transition-transform"
      style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)" }}
    >
      ▾
    </span>
  );
}

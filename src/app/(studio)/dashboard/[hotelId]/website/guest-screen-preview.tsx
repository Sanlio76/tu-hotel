"use client";

import { useEffect, useRef, useState } from "react";

import type { WebsiteContent } from "@/lib/website-model";

import type { GuestPreviewScreen } from "@/app/preview/[hotelId]/pantallas/frame-client";

/**
 * Vista previa de las pantallas del huésped dentro del editor: un iframe a la
 * ruta interna `/preview/{hotelId}/pantallas` (mismo permiso de edición que
 * la vista previa del sitio), que recibe el borrador vivo por postMessage
 * validando el origen. En computadora el marco mide 1280 px y se achica con
 * escala para entrar; en celular mide 390 px: así responden bien los tamaños
 * de pantalla (la página real se renderiza adentro, con su encabezado, pie y
 * media queries verdaderas). Tocar una parte en el marco avisa de vuelta por
 * el mismo canal para abrir sus opciones.
 */

const MESSAGE_TYPE = "tuhotel-guest-preview";
const SELECT_TYPE = "tuhotel-guest-select";
const DESKTOP_W = 1280;
const DESKTOP_H = 900;
const MOBILE_W = 390;
const MOBILE_H = 844;

export function GuestScreenPreview({
  screen,
  content,
  hotelId,
  viewMode,
  selectedPart,
  onSelectPart,
}: {
  screen: GuestPreviewScreen;
  content: WebsiteContent;
  hotelId: string;
  viewMode: "desktop" | "mobile";
  selectedPart: string | null;
  onSelectPart: (partId: string | null) => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });

  const postCurrent = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      { type: MESSAGE_TYPE, screen, content, selectedPart },
      window.location.origin,
    );
  };

  const postFnRef = useRef(postCurrent);
  useEffect(() => {
    postFnRef.current = postCurrent;
  });

  useEffect(() => {
    postCurrent();
    // Solo al cambiar la pantalla, el borrador o la parte elegida.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, content, selectedPart]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; key?: string };
      if (data?.type === "tuhotel-guest-preview-ready") {
        postFnRef.current();
        return;
      }
      if (data?.type !== SELECT_TYPE || typeof data.key !== "string") return;
      onSelectPart(data.key);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onSelectPart]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || viewMode !== "desktop") return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setScale(w > 0 ? Math.min(1, w / DESKTOP_W) : 1);
      setContainerSize({ w, h });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewMode]);

  const src = `/preview/${hotelId}/pantallas`;

  if (viewMode === "mobile") {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto py-2">
        <p className="mb-2 text-[11px] text-stone-500">Vista celular (ejemplo, sin enviar nada)</p>
        <div
          className="overflow-hidden rounded-[2rem] border-[10px] border-stone-900 bg-white shadow-2xl"
          style={{ width: MOBILE_W + 20, height: MOBILE_H + 20 }}
        >
          <iframe
            ref={iframeRef}
            src={src}
            title="Vista previa de la pantalla del huésped"
            width={MOBILE_W}
            height={MOBILE_H}
            onLoad={postCurrent}
            className="block border-0 bg-white"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <p className="py-2 text-center text-[11px] text-stone-500">
        Vista de computadora (ejemplo, sin enviar nada)
      </p>
      <div ref={containerRef} className="min-h-0 flex-1 overflow-hidden">
        <div
          style={{
            width: DESKTOP_W * scale,
            height: (containerSize.h > 0 ? Math.round(containerSize.h / scale) : DESKTOP_H) * scale,
          }}
          className="mx-auto overflow-hidden bg-white shadow-sm"
        >
          <iframe
            ref={iframeRef}
            src={src}
            title="Vista previa de la pantalla del huésped"
            width={DESKTOP_W}
            height={containerSize.h > 0 ? Math.round(containerSize.h / scale) : DESKTOP_H}
            onLoad={postCurrent}
            style={{ transform: `scale(${scale})`, transformOrigin: "top left" }}
            className="block border-0 bg-white"
          />
        </div>
      </div>
    </div>
  );
}

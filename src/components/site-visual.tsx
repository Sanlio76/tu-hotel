"use client";

import { buttonPaint, buttonRadius, imageFit } from "@/lib/site-object-style";
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  buttonLabel,
  linkOpensNewTab,
  objectHref,
  objectLinkLabel,
} from "@/lib/site-button";
import { buildMobileStack, mobileRotation } from "@/lib/site-mobile";
import { videoEmbedUrl, videoRefOf, videoThumbnailUrl } from "@/lib/video-embed";
import {
  desktopCanvasWidth,
  desktopEdgeBleed,
  rotationOf,
  type CanvasObject,
} from "@/lib/website-model";

import { SiteCarousel } from "./site-carousel";
import { SiteReserveButton, scrollToVisibleBooking } from "./site-reserve-button";

/**
 * Render visual del lienzo. Lo comparten el sitio público y la vista previa
 * del editor; el widget de reserva se inyecta como `booking` para no duplicar
 * su lógica ni permitir envíos desde el preview.
 *
 * En pantallas chicas (menos de 640 px) el lienzo deja de escalar proporcional
 * y se reacomoda en una sola columna legible (`buildMobileStack`). Ambas
 * versiones se renderizan y se alternan con CSS (`sm:`), sin depender del
 * estado post-hidratación: el celular recibe la pila correcta de entrada.
 * `forceMobile` muestra solo la pila (vista celular del editor).
 */

/**
 * Fachada del video (Paquete 24 sigue con el editor): primero una portada con
 * botón de reproducir; el reproductor (iframe a youtube-nocookie/vimeo) se
 * carga recién al tocar. Proporción 16:9 siempre.
 */
function VideoFacade({ obj }: { obj: CanvasObject }) {
  const ref = videoRefOf(obj);
  const [loaded, setLoaded] = useState(false);

  const frame = (child: ReactNode) => (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "16 / 9",
          maxHeight: "100%",
          background: "#111827",
          borderRadius: 12,
          overflow: "hidden",
        }}
      >
        {child}
      </div>
    </div>
  );

  if (!ref) {
    return frame(
      <div
        data-testid="video-cover"
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#d1d5db",
          fontSize: 13,
        }}
      >
        Sin video
      </div>,
    );
  }

  if (loaded) {
    return frame(
      <iframe
        src={videoEmbedUrl(ref)}
        title={obj.alt ?? "Video"}
        allowFullScreen
        allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
      />,
    );
  }

  const thumb = videoThumbnailUrl(ref);
  return frame(
    <button
      type="button"
      data-testid="video-cover"
      data-provider={ref.provider}
      onClick={() => setLoaded(true)}
      aria-label={obj.alt ? `Reproducir video: ${obj.alt}` : "Reproducir video"}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        border: 0,
        padding: 0,
        background: "#111827",
        cursor: "pointer",
      }}
    >
      {thumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumb}
          alt={obj.alt ?? ""}
          loading="lazy"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.85 }}
        />
      )}
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          width: 56,
          height: 56,
          borderRadius: 9999,
          background: "rgba(17, 24, 39, 0.82)",
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 20,
        }}
      >
        ▶
      </span>
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          left: 10,
          bottom: 8,
          color: "#fff",
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: 0.4,
          textShadow: "0 1px 4px rgba(0,0,0,0.7)",
        }}
      >
        {ref.provider === "youtube" ? "YouTube" : "Vimeo"}
      </span>
    </button>,
  );
}

export function SiteVisual({
  width: w,
  height: h,
  background,
  objects,
  booking,
  sitePath,
  homeSlug,
  forceMobile = false,
}: {
  width: number;
  height: number;
  background: string;
  objects: CanvasObject[];
  booking?: ReactNode;
  /** Base de la URL del sitio (ej. `/h/demo-giraldilla`), para botones "ir a otra página". */
  sitePath?: string;
  /** Slug de la página de inicio (los botones a esa página apuntan a `sitePath`). */
  homeSlug?: string;
  /** Muestra solo la pila celular (lo usa la vista celular del editor). */
  forceMobile?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [boxWidth, setBoxWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      setBoxWidth(el.clientWidth);
    };
    update();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }
    return undefined;
    // Al cambiar a/de forceMobile el contenedor medido es otro: re-medir.
  }, [forceMobile]);

  // Entrada directa con /h/{slug}#site-booking: mismo scroll al widget visible
  // (los ids reales son por rama; el hash histórico se mantiene como respaldo).
  useEffect(() => {
    if (window.location.hash !== "#site-booking") return;
    const raf = window.requestAnimationFrame(() => {
      scrollToVisibleBooking();
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const scale = boxWidth > 0 ? boxWidth / w : 0;

  function compactFontPx(obj: CanvasObject): number {
    const raw = (obj.fontSize ?? 24) * scale;
    return Math.max(13, Math.min(48, raw));
  }

  /**
   * Capa de enlace sobre un objeto no interactivo. El ancla queda por encima
   * del contenido (mano y foco de teclado) pero por debajo de los controles
   * propios del carrusel, que usan z-10.
   */
  function linkOverlay(obj: CanvasObject): ReactNode {
    const href = objectHref(obj, { sitePath, homeSlug });
    if (!href || obj.type === "button" || obj.type === "booking" || obj.type === "video") return null;
    return (
      <a
        href={href}
        aria-label={objectLinkLabel(obj)}
        data-object-link={obj.id}
        className="absolute inset-0 z-[1] cursor-pointer rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--site-primary)]"
        target={linkOpensNewTab(obj.link) ? "_blank" : undefined}
        rel={linkOpensNewTab(obj.link) ? "noopener noreferrer" : undefined}
      />
    );
  }

  /** Envuelve el contenido de la pila celular para que el objeto sea clicable. */
  function withMobileLink(obj: CanvasObject, body: ReactNode): ReactNode {
    const href = objectHref(obj, { sitePath, homeSlug });
    if (!href || obj.type === "button" || obj.type === "booking" || obj.type === "video") return body;
    return (
      <div key={obj.id} className="relative" style={{ width: "100%" }}>
        {body}
        {linkOverlay(obj)}
      </div>
    );
  }

  function renderObjectBody(obj: CanvasObject) {
    switch (obj.type) {
      case "text":
        return (
          <div
            key={obj.id}
            style={{
              fontFamily: obj.fontFamily,
              color: obj.color,
              fontSize: compactFontPx(obj),
              fontWeight: obj.bold ? 700 : 400,
              textAlign: obj.align ?? "left",
              lineHeight: 1.25,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
            }}
          >
            {obj.text}
          </div>
        );
      case "image":
        return obj.placeholder ? (
          <div
            key={obj.id}
            style={{
              width: "100%",
              aspectRatio: `${obj.w} / ${obj.h}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#e8e2d4",
              border: "2px dashed #b98a2e",
              borderRadius: obj.radius ?? 12,
              color: "#8a6520",
              fontSize: 13,
              fontWeight: 600,
              textAlign: "center",
              padding: 12,
              boxSizing: "border-box",
            }}
          >
            {obj.alt?.trim() || "Foto por cargar"}
          </div>
        ) : obj.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={obj.id}
            src={obj.url}
            alt={obj.alt ?? ""}
            style={{
              width: "100%",
              aspectRatio: `${obj.w} / ${obj.h}`,
              objectFit: imageFit(obj),
              // Sin esquinas elegidas, la pila celular mantiene su redondeo suave.
              borderRadius: obj.radius ?? 12,
            }}
          />
        ) : null;
      case "carousel":
        return (
          <div key={obj.id} style={{ width: "100%" }}>
            <SiteCarousel images={obj.images ?? []} variant={obj.carouselStyle} />
          </div>
        );
      case "video":
        return <VideoFacade key={obj.id} obj={obj} />;
      case "shape":
        if (obj.shape === "line") {
          return (
            <div
              key={obj.id}
              style={{
                height: Math.max(1, obj.strokeWidth ?? 1),
                background:
                  obj.stroke && obj.stroke !== "none" ? obj.stroke : "#134e48",
              }}
            />
          );
        }
        return (
          <div
            key={obj.id}
            style={{
              width: "100%",
              aspectRatio: `${obj.w} / ${obj.h}`,
              background: obj.fill && obj.fill !== "none" ? obj.fill : "transparent",
              border:
                obj.stroke && obj.stroke !== "none"
                  ? `${obj.strokeWidth ?? 1}px solid ${obj.stroke}`
                  : "none",
              borderRadius:
                obj.shape === "ellipse" ? "50%" : Math.max(0, (obj.radius ?? 0) * scale),
              boxSizing: "border-box",
            }}
          />
        );
      case "path":
        return (
          <svg
            key={obj.id}
            width="100%"
            viewBox={`0 0 ${obj.baseW ?? obj.w} ${obj.baseH ?? obj.h}`}
            preserveAspectRatio="none"
            style={{
              display: "block",
              aspectRatio: `${obj.baseW ?? obj.w} / ${obj.baseH ?? obj.h}`,
            }}
          >
            <path
              d={obj.d ?? ""}
              fill={obj.fill && obj.fill !== "none" ? obj.fill : "none"}
              stroke={obj.stroke && obj.stroke !== "none" ? obj.stroke : "none"}
              strokeWidth={obj.strokeWidth ?? 2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        );
      case "button": {
        const href = objectHref(obj, { sitePath, homeSlug });
        const style: React.CSSProperties = {
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          padding: "12px 20px",
          ...buttonPaint(obj, "var(--site-primary)"),
          fontWeight: obj.bold ? 700 : 500,
          fontSize: Math.max(13, Math.min(20, compactFontPx(obj))),
          borderRadius: buttonRadius(obj) * scale,
          textAlign: "center",
          whiteSpace: "nowrap",
          boxSizing: "border-box",
        };
        if ((obj.link?.action ?? obj.action ?? "reserve") === "reserve") {
          return (
            <SiteReserveButton key={obj.id} style={style}>
              {buttonLabel(obj)}
            </SiteReserveButton>
          );
        }
        return href ? (
          <a
            key={obj.id}
            href={href}
            style={style}
            target={linkOpensNewTab({ action: obj.link?.action ?? obj.action ?? "reserve" }) ? "_blank" : undefined}
            rel={linkOpensNewTab({ action: obj.link?.action ?? obj.action ?? "reserve" }) ? "noopener noreferrer" : undefined}
          >
            {buttonLabel(obj)}
          </a>
        ) : (
          <span key={obj.id} style={style}>
            {buttonLabel(obj)}
          </span>
        );
      }
      default:
        return (
          <div key={obj.id} id={obj.type === "booking" ? "site-booking-mobile" : undefined} style={{ width: "100%" }}>
            {booking ?? null}
          </div>
        );
    }
  }

  function renderObject(obj: CanvasObject) {
    return withMobileLink(obj, renderObjectBody(obj));
  }

  // Ocultos en Capas: no se dibujan en ninguna versión (los cuenta el panel de Capas).
  const visibleObjects = objects.filter((obj) => !obj.hidden);
  const mobileStack = buildMobileStack(visibleObjects);

  const mobileContent = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 14,
        padding: 16,
      }}
    >
      {mobileStack.map((group) =>
        group.kind === "single" ? (
          <div
            key={group.object.id}
            style={{
              width: "100%",
              transform: mobileRotation(group.object, w)
                ? `rotate(${mobileRotation(group.object, w)}deg)`
                : undefined,
              transformOrigin: "center",
            }}
          >
            {renderObject(group.object)}
          </div>
        ) : (
          <div
            key={group.background.id}
            style={{
              position: "relative",
              width: "100%",
              transform: mobileRotation(group.background, w)
                ? `rotate(${mobileRotation(group.background, w)}deg)`
                : undefined,
              transformOrigin: "center",
            }}
          >
            {renderObject(group.background)}
            {group.texts.map((text) => (
              <div
                key={text.id}
                style={{
                  position: "absolute",
                  left: `${((text.x - group.background.x) / group.background.w) * 100}%`,
                  top: `${((text.y - group.background.y) / group.background.h) * 100}%`,
                  width: `${(text.w / group.background.w) * 100}%`,
                }}
              >
                {renderObject(text)}
              </div>
            ))}
          </div>
        ),
      )}
    </div>
  );

  if (forceMobile) {
    // Con ref: el ancho de la vista previa celular mide igual que en un
    // celular real (sin ref, `boxWidth` quedaba en 0 y todo salía a 13 px).
    return (
      <div ref={containerRef} style={{ width: "100%", backgroundColor: background }}>
        {mobileContent}
      </div>
    );
  }

  const desktopContent = (
    <div style={{ width: "100%", backgroundColor: background, overflow: "hidden" }}>
      <div
        style={{
          containerType: "inline-size",
          position: "relative",
          width: "100%",
          maxWidth: desktopCanvasWidth(w),
          marginInline: "auto",
          aspectRatio: `${w} / ${h}`,
          backgroundColor: background,
        }}
      >
      {visibleObjects.map((obj) => {
        // Se extienden solo imágenes y formas rectangulares sin giro que tocan
        // un borde del lienzo (el resto queda dentro del ancho acotado).
        const bleed =
          obj.type === "image" || (obj.type === "shape" && obj.shape === "rect")
            ? desktopEdgeBleed({
                canvasWidth: w,
                x: obj.x,
                objectWidth: obj.w,
                rotationDegrees: rotationOf(obj),
                containerWidth: boxWidth,
              })
            : { leftPx: 0, rightPx: 0 };
        const bleedExtra = bleed.leftPx + bleed.rightPx;
        return (
        <div
          key={obj.id}
          id={obj.type === "booking" ? "site-booking-desktop" : undefined}
          style={{
            position: "absolute",
            left:
              bleed.leftPx > 0
                ? `calc(${(obj.x / w) * 100}% - ${bleed.leftPx}px)`
                : `${(obj.x / w) * 100}%`,
            top: `${(obj.y / h) * 100}%`,
            width:
              bleedExtra > 0
                ? `calc(${(obj.w / w) * 100}% + ${bleedExtra}px)`
                : `${(obj.w / w) * 100}%`,
            height: `${(obj.h / h) * 100}%`,
            transform: rotationOf(obj) ? `rotate(${rotationOf(obj)}deg)` : undefined,
            transformOrigin: "center",
          }}
        >
          {obj.type === "text" ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent:
                  obj.align === "center" ? "center" : obj.align === "right" ? "flex-end" : "flex-start",
                height: "100%",
                color: obj.color,
                fontFamily: obj.fontFamily,
                fontSize: `${((obj.fontSize ?? 24) / w) * 100}cqw`,
                fontWeight: obj.bold ? 700 : 400,
                textAlign: obj.align,
                lineHeight: 1.2,
                whiteSpace: "pre-wrap",
                overflow: "hidden",
              }}
            >
              {obj.text}
            </div>
          ) : obj.type === "image" ? (
            obj.placeholder ? (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "#e8e2d4",
                  border: "2px dashed #b98a2e",
                  borderRadius: obj.radius ? `${(obj.radius / w) * 100}cqw` : undefined,
                  color: "#8a6520",
                  fontSize: `${(16 / w) * 100}cqw`,
                  fontWeight: 600,
                  textAlign: "center",
                  padding: "2%",
                  boxSizing: "border-box",
                }}
              >
                {obj.alt?.trim() || "Foto por cargar"}
              </div>
            ) : obj.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={obj.url}
                alt={obj.alt ?? ""}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: imageFit(obj),
                  borderRadius: obj.radius ? `${(obj.radius / w) * 100}cqw` : undefined,
                }}
              />
            ) : null
          ) : obj.type === "carousel" ? (
            <SiteCarousel images={obj.images ?? []} variant={obj.carouselStyle} />
          ) : obj.type === "shape" ? (
            obj.shape === "line" ? (
              <svg
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                style={{ display: "block", overflow: "visible" }}
              >
                <line
                  x1="0"
                  y1="50%"
                  x2="100%"
                  y2="50%"
                  stroke={obj.stroke && obj.stroke !== "none" ? obj.stroke : "#134e48"}
                  strokeWidth={obj.strokeWidth ?? 3}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  background: obj.fill && obj.fill !== "none" ? obj.fill : "transparent",
                  border:
                    obj.stroke && obj.stroke !== "none"
                      ? `${obj.strokeWidth ?? 1}px solid ${obj.stroke}`
                      : "none",
                  borderRadius: obj.shape === "ellipse" ? "50%" : (obj.radius ?? 0),
                  boxSizing: "border-box",
                }}
              />
            )
          ) : obj.type === "path" ? (
            <svg
              width="100%"
              height="100%"
              viewBox={`0 0 ${obj.baseW ?? obj.w} ${obj.baseH ?? obj.h}`}
              preserveAspectRatio="none"
              style={{ display: "block", overflow: "visible" }}
            >
              <path
                d={obj.d ?? ""}
                fill={obj.fill && obj.fill !== "none" ? obj.fill : "none"}
                stroke={obj.stroke && obj.stroke !== "none" ? obj.stroke : "none"}
                strokeWidth={obj.strokeWidth ?? 2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ) : obj.type === "video" ? (
            <VideoFacade obj={obj} />
          ) : obj.type === "button" ? (
            (() => {
              const href = objectHref(obj, { sitePath, homeSlug });
              const action = obj.link?.action ?? obj.action ?? "reserve";
              const style: React.CSSProperties = {
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                height: "100%",
                ...buttonPaint(obj, "var(--site-primary)"),
                fontWeight: obj.bold ? 700 : 500,
                fontSize: `${((obj.fontSize ?? 18) / w) * 100}cqw`,
                borderRadius: buttonRadius(obj),
                textAlign: "center",
                whiteSpace: "nowrap",
                boxSizing: "border-box",
                padding: "0 6%",
                overflow: "hidden",
              };
              if (action === "reserve") {
                return (
                  <SiteReserveButton style={style}>
                    {buttonLabel(obj)}
                  </SiteReserveButton>
                );
              }
              return href ? (
                <a
                  href={href}
                  style={style}
                  target={linkOpensNewTab({ action }) ? "_blank" : undefined}
                  rel={linkOpensNewTab({ action }) ? "noopener noreferrer" : undefined}
                >
                  {buttonLabel(obj)}
                </a>
              ) : (
                <span style={style}>{buttonLabel(obj)}</span>
              );
            })()
          ) : (
            booking ?? null
          )}
          {linkOverlay(obj)}
        </div>
        );
      })}
      </div>
    </div>
  );

  return (
    <div ref={containerRef} style={{ width: "100%", backgroundColor: background }}>
      {/* Ambas ramas conviven en el DOM; los ids del widget son únicos por rama. */}
      <div className="hidden sm:block">{desktopContent}</div>
      <div className="sm:hidden">{mobileContent}</div>
    </div>
  );
}

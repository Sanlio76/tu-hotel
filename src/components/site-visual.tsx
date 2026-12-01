"use client";

import type { ReactNode } from "react";

import type { CanvasObject } from "@/lib/website";

import { SiteCarousel } from "./site-carousel";

/**
 * Render visual del lienzo. Lo comparten el sitio público y la vista previa
 * del editor; el widget de reserva se inyecta como `booking` para no duplicar
 * su lógica ni permitir envíos desde el preview.
 */
export function SiteVisual({
  width: w,
  height: h,
  background,
  objects,
  booking,
}: {
  width: number;
  height: number;
  background: string;
  objects: CanvasObject[];
  booking?: ReactNode;
}) {
  return (
    <div
      style={{
        containerType: "inline-size",
        position: "relative",
        width: "100%",
        aspectRatio: `${w} / ${h}`,
        backgroundColor: background,
        overflow: "hidden",
      }}
    >
      {objects.map((obj) => (
        <div
          key={obj.id}
          style={{
            position: "absolute",
            left: `${(obj.x / w) * 100}%`,
            top: `${(obj.y / h) * 100}%`,
            width: `${(obj.w / w) * 100}%`,
            height: `${(obj.h / h) * 100}%`,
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
            obj.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={obj.url}
                alt={obj.alt ?? ""}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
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
          ) : (
            booking ?? null
          )}
        </div>
      ))}
    </div>
  );
}

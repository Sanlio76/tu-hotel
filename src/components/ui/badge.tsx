import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

// Tonos A refinados: fondo claro + anillo inset del mismo color (más definición
// sobre tarjetas blancas, sin subir la saturación).
const TONES: Record<BadgeTone, string> = {
  neutral: "bg-stone-100 text-stone-700 ring-1 ring-inset ring-stone-600/15",
  success: "bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-600/20",
  warning: "bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-600/25",
  danger: "bg-red-50 text-red-800 ring-1 ring-inset ring-red-600/20",
  info: "bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-600/20",
};

// Variante sólida (N2 operativa con paleta A, 17/12/2026): fondo del tono con
// texto blanco, para badges de estado que deben leerse de un vistazo.
const SOLID_TONES: Record<BadgeTone, string> = {
  neutral: "bg-stone-600 text-white",
  success: "bg-emerald-700 text-white",
  warning: "bg-amber-700 text-white",
  danger: "bg-red-700 text-white",
  info: "bg-brand-800 text-white",
};

export function Badge({
  tone = "neutral",
  title,
  solid = false,
  children,
}: {
  tone?: BadgeTone;
  title?: string;
  solid?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] leading-none font-semibold ${solid ? SOLID_TONES[tone] : TONES[tone]}`}
    >
      {children}
    </span>
  );
}

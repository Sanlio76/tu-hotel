import Link from "next/link";
import type { ReactNode } from "react";

type Variant = "primary" | "secondary" | "soft" | "ghost" | "danger" | "accentOutline";
type Size = "sm" | "md" | "lg" | "touch";

// Lenguaje A «Actual refinado» (17/12/2026): verde marca brand-800, radios
// 10px, jerarquía relleno suave/duro y foco visible con anillo brand.
const VARIANTS: Record<Variant, string> = {
  // Único color de botón principal: brand-800. Deshabilitado = marca apagada.
  primary:
    "bg-brand-800 text-white shadow-sm hover:bg-brand-700 disabled:bg-brand-800/40 disabled:text-white/80 disabled:shadow-none disabled:cursor-not-allowed",
  secondary:
    "border border-stone-300 bg-white text-stone-800 hover:border-stone-400 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed",
  // Énfasis suave sobre fondo claro (p. ej. «total pendiente» junto al primario).
  soft:
    "bg-brand-50 text-brand-800 hover:bg-brand-100 disabled:opacity-40 disabled:cursor-not-allowed",
  ghost:
    "text-brand-800 hover:bg-brand-50 disabled:opacity-40 disabled:cursor-not-allowed",
  danger:
    "border border-red-300 bg-white text-red-700 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed",
  // Contorno de acento (Recepción etapa 1): transparente con borde/texto de
  // acento por tokens --rec-* (con fallback a la marca actual fuera de
  // Recepción; solo cambia donde se usa la variante).
  accentOutline:
    "border-[1.5px] border-[var(--rec-accent,#134E48)] bg-transparent text-[var(--rec-accent,#134E48)] rounded-[var(--rec-radius-btn,12px)] hover:bg-[var(--rec-accent-soft,#E7EFED)] disabled:opacity-40 disabled:cursor-not-allowed",
};

const SIZES: Record<Size, string> = {
  sm: "px-3.5 py-1.5 text-xs",
  md: "px-4 py-2 text-sm",
  // Acción principal de una pantalla: objetivo táctil de 44 px (Paquete 20).
  lg: "min-h-11 px-5 text-sm font-semibold",
  // Objetivo táctil de Recepción (44 px por token; 44 px si no hay scope).
  touch: "min-h-[var(--rec-control-h,44px)] px-4 text-sm",
};

/**
 * Clases de botón para enlaces o botones armados a mano (p. ej. un `<Link>` o
 * un `<button form=…>`): la misma fuente que `Button`, sin copiar estilos.
 */
export function buttonClass(variant: Variant = "primary", size: Size = "md"): string {
  return `inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-1 ${SIZES[size]} ${VARIANTS[variant]}`;
}

export function Button({
  variant = "primary",
  size = "md",
  href,
  type = "button",
  formAction,
  disabled = false,
  loading = false,
  loadingLabel = "Guardando…",
  onClick,
  className = "",
  title,
  ariaLabel,
  ariaExpanded,
  children,
}: {
  variant?: Variant;
  size?: Size;
  href?: string;
  type?: "button" | "submit";
  formAction?: (formData: FormData) => void | Promise<void>;
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  onClick?: () => void;
  className?: string;
  title?: string;
  ariaLabel?: string;
  ariaExpanded?: boolean;
  children: ReactNode;
}) {
  const cls = `${buttonClass(variant, size)} ${className}`;
  const content = loading ? loadingLabel : children;

  if (href && !formAction) {
    // Las rutas API (descargas) van con <a> plano: Link haría navegación cliente.
    return href.startsWith("/api/") ? (
      <a href={href} className={cls} title={title} aria-label={ariaLabel}>
        {content}
      </a>
    ) : (
      <Link href={href} className={cls} title={title} aria-label={ariaLabel}>
        {content}
      </Link>
    );
  }

  return (
    <button
      type={type}
      formAction={formAction}
      disabled={disabled || loading}
      onClick={onClick}
      className={cls}
      title={title}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
    >
      {content}
    </button>
  );
}

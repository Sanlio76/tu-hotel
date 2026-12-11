import Link from "next/link";
import type { ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand-800 text-white hover:bg-brand-700",
  secondary: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-100",
  ghost: "text-stone-700 hover:bg-stone-100",
  danger:
    "border border-red-300 bg-white text-red-700 hover:bg-red-50",
};

const SIZES: Record<Size, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2 text-sm",
};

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
  children: ReactNode;
}) {
  const cls = `inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${SIZES[size]} ${VARIANTS[variant]} ${className}`;
  const content = loading ? loadingLabel : children;

  if (href && !formAction) {
    const cls = `inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${SIZES[size]} ${VARIANTS[variant]} ${className}`;
    // Las rutas API (descargas) van con <a> plano: Link haría navegación cliente.
    return href.startsWith("/api/") ? (
      <a href={href} className={cls} title={title}>
        {content}
      </a>
    ) : (
      <Link href={href} className={cls} title={title}>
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
    >
      {content}
    </button>
  );
}

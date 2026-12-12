/**
 * Logo de tuhotel (Paquete 18, D-172): ícono «techo con sonrisa» + logotipo en
 * Quicksand 700. Solo para el panel; los sitios de hotel usan su propia marca.
 */

export type BrandLogoVariant = "light" | "dark";
export type BrandLogoSize = "sm" | "md" | "lg";

const SIZES: Record<BrandLogoSize, { icon: number; text: string }> = {
  sm: { icon: 24, text: "text-[18px]" },
  md: { icon: 32, text: "text-[22px]" },
  lg: { icon: 56, text: "text-[40px]" },
};

/** Archivo del ícono según el fondo: el inverso es el claro, para fondos oscuros. */
export function brandIconSrc(variant: BrandLogoVariant): string {
  return variant === "dark" ? "/brand/tuhotel-icon-inverse.svg" : "/brand/tuhotel-icon.svg";
}

export function BrandLogo({
  variant = "light",
  size = "md",
  showText = true,
  className = "",
}: {
  /** `dark` = sobre fondo verde u oscuro (ícono claro y texto blanco). */
  variant?: BrandLogoVariant;
  size?: BrandLogoSize;
  showText?: boolean;
  className?: string;
}) {
  const { icon, text } = SIZES[size];
  return (
    <span
      role="img"
      aria-label="tuhotel"
      className={`inline-flex items-center gap-2 ${className}`.trim()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático chico, sin optimizar */}
      <img
        src={brandIconSrc(variant)}
        alt=""
        width={icon}
        height={icon}
        className="shrink-0"
      />
      {showText && (
        <span
          aria-hidden="true"
          className={`font-brand font-bold leading-none tracking-[-0.01em] ${text} ${
            variant === "dark" ? "text-white" : "text-tinta"
          }`}
        >
          tuhotel
        </span>
      )}
    </span>
  );
}

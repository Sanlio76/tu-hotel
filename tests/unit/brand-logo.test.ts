import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BrandLogo, brandIconSrc } from "@/components/brand-logo";

function render(props: Parameters<typeof BrandLogo>[0] = {}): string {
  return renderToStaticMarkup(createElement(BrandLogo, props));
}

describe("BrandLogo", () => {
  it("usa el ícono principal sobre fondo claro y el inverso sobre fondo oscuro", () => {
    expect(brandIconSrc("light")).toBe("/brand/tuhotel-icon.svg");
    expect(brandIconSrc("dark")).toBe("/brand/tuhotel-icon-inverse.svg");
    expect(render()).toContain('src="/brand/tuhotel-icon.svg"');
    expect(render({ variant: "dark" })).toContain('src="/brand/tuhotel-icon-inverse.svg"');
  });

  it("muestra el logotipo por defecto, con nombre accesible único", () => {
    const html = render();
    expect(html).toContain('aria-label="tuhotel"');
    expect(html).toContain('alt=""');
    expect(html).toMatch(/font-brand[^"]*">tuhotel<\/span>/);
    expect(html).toContain("text-tinta");
  });

  it("en variante oscura el texto es blanco", () => {
    expect(render({ variant: "dark" })).toContain("text-white");
  });

  it("respeta showText=false (solo el ícono)", () => {
    const html = render({ showText: false });
    expect(html).not.toContain(">tuhotel<");
    expect(html).toContain('aria-label="tuhotel"');
  });

  it("aplica los tamaños del ícono y del texto", () => {
    expect(render({ size: "sm" })).toContain('width="24"');
    expect(render({ size: "md" })).toContain('width="32"');
    const lg = render({ size: "lg" });
    expect(lg).toContain('width="56"');
    expect(lg).toContain("text-[40px]");
  });
});

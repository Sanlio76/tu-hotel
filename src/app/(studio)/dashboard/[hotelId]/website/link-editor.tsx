"use client";

import { SearchSelect } from "@/components/ui/search-select";
import type {
  ButtonAction,
  SiteLink,
  WebsitePage,
} from "@/lib/website-model";

const ACTIONS: Array<{ value: ButtonAction; label: string; hint?: string }> = [
  { value: "reserve", label: "Bajar al formulario de reserva" },
  { value: "whatsapp", label: "WhatsApp", hint: "Con código de país, sin espacios ni signos." },
  { value: "phone", label: "Llamar (teléfono)" },
  { value: "url", label: "Enlace (URL)" },
  { value: "page", label: "Ir a una página del sitio" },
];

/** Texto de ayuda del destino según la acción. */
function targetHelp(action: ButtonAction): string | null {
  if (action === "whatsapp") return "Con código de país, sin espacios ni signos.";
  if (action === "phone") return "Número con código de área.";
  if (action === "url") return "Dirección https://… o una ruta interna /…";
  return null;
}

/**
 * Editor de enlace compartido por todos los objetos. Para botones se usa la
 * acción propia del botón (compatibilidad); en el resto escribe `obj.link`.
 */
export function LinkEditor({
  link,
  isButton = false,
  pages,
  onChange,
}: {
  link?: SiteLink;
  /** Un botón siempre tiene acción: no se ofrece «sin enlace». */
  isButton?: boolean;
  pages: WebsitePage[];
  onChange: (link: SiteLink | undefined) => void;
}) {
  const action = link?.action;
  const target = link?.target ?? "";

  function changeAction(value: string) {
    if (value === "") {
      onChange(undefined);
      return;
    }
    const next = value as ButtonAction;
    onChange({
      action: next,
      target:
        next === "page"
          ? target || pages[0]?.slug || ""
          : next === "reserve"
            ? undefined
            : target,
    });
  }

  return (
    <div className="space-y-2">
      <label className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
        Acción
        <select
          value={action ?? ""}
          onChange={(e) => changeAction(e.target.value)}
          className="w-full rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-800 outline-none focus:border-brand-800"
        >
          {!isButton && <option value="">Sin enlace</option>}
          {ACTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {action === "page" ? (
        pages.length > 10 ? (
          <SearchSelect
            label="Página destino"
            placeholder="Buscar página…"
            options={pages.map((page) => ({ value: page.slug, label: page.title }))}
            value={target}
            onValueChange={(value) => onChange({ action: "page", target: value })}
            inputClassName="w-full rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-800 outline-none focus:border-brand-800"
          />
        ) : (
          <label className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
            Página destino
            <select
              value={target || pages[0]?.slug || ""}
              onChange={(e) => onChange({ action: "page", target: e.target.value })}
              className="w-full rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-800 outline-none focus:border-brand-800"
            >
              {pages.map((page) => (
                <option key={page.slug} value={page.slug}>
                  {page.title}
                </option>
              ))}
            </select>
          </label>
        )
      ) : action && action !== "reserve" ? (
        <label className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
          {action === "whatsapp"
            ? "Número de WhatsApp"
            : action === "phone"
              ? "Número de teléfono"
              : "Dirección (URL)"}
          <input
            value={target}
            onChange={(e) => onChange({ action, target: e.target.value })}
            className="w-full rounded border border-stone-300 px-2 py-1 text-xs text-stone-800 outline-none focus:border-brand-800"
            placeholder={
              action === "whatsapp" || action === "phone" ? "5491134567890" : "https://…"
            }
          />
          {targetHelp(action) && (
            <span className="text-[10px] font-normal text-stone-400">{targetHelp(action)}</span>
          )}
        </label>
      ) : null}

      {action && (
        <p className="text-[10px] leading-snug text-stone-400">
          {action === "url"
            ? "Por seguridad solo se aceptan direcciones http(s) o rutas internas."
            : action === "page"
              ? "La página de inicio se abre en la raíz del sitio."
              : action === "reserve"
                ? "Lleva al buscador de disponibilidad y al formulario de reserva."
                : null}
        </p>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { buttonClass } from "@/components/ui/button";

/**
 * Panel de edición único del panel (Paquete 20, tamaños del Paquete 22).
 *
 * - `size="medium"` (por defecto): panel lateral a la derecha, `min(480px, 100vw)`, una columna.
 *   Para formularios cortos (habitación, tipo, tarifa, usuario).
 * - `size="wide"`: ventana centrada, `min(760px, 94vw)` y alto máximo `90vh`, con scroll solo del
 *   cuerpo. Para formularios largos (promo).
 * - En celular (< 640 px), los dos ocupan la pantalla completa.
 *
 * Encabezado fijo (título y cerrar) y pie fijo: «Guardar» (`submit`, principal) y «Cancelar»
 * (secundario) siempre visibles; lo destructivo (`danger`) va aparte, en rojo. Lo abre y cierra
 * la URL (`closeHref`), así sobrevive a recargar y funciona sin JavaScript. Con JavaScript: el foco
 * queda adentro, `Esc` cierra y, si hay cambios sin guardar, pregunta antes de cerrar (en la misma
 * pantalla, sin `window.confirm`, como la confirmación única de D-215).
 */
export function SidePanel({
  title,
  subtitle,
  closeHref,
  children,
  size = "medium",
  submit,
  danger,
  footer,
}: {
  title: string;
  subtitle?: string;
  closeHref: string;
  children: ReactNode;
  size?: "medium" | "wide";
  /** Botón principal del pie: envía el formulario con ese `id`. */
  submit?: { form: string; label: string };
  /** Acciones destructivas (dar de baja, archivar…), separadas y en rojo. */
  danger?: ReactNode;
  /** Otras acciones del pie, debajo de Guardar y Cancelar. */
  footer?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const dialogRef = useRef<HTMLElement>(null);
  const [dirty, setDirty] = useState(false);
  const [askClose, setAskClose] = useState(false);
  // M2 (doble clic): el botón del pie va FUERA del <form> (asociado por `form=`),
  // así que `useFormStatus` —que solo ve formularios ancestros— no lo deshabilita.
  // El panel sigue el envío de cualquiera de sus formularios (onSubmitCapture) y
  // deshabilita el botón principal mientras procesa; se rehabilita al cambiar la
  // ruta (la acción redirige) o a los 15 s como red de seguridad.
  const [submitting, setSubmitting] = useState(false);
  const [submittedPath, setSubmittedPath] = useState<string | null>(null);
  const isSubmitting = submitting && submittedPath === pathname;
  useEffect(() => {
    if (!submitting) return;
    const timer = setTimeout(() => setSubmitting(false), 15_000);
    return () => clearTimeout(timer);
  }, [submitting]);

  const leave = useCallback(() => {
    router.push(closeHref, { scroll: false });
  }, [router, closeHref]);

  const requestClose = useCallback(() => {
    if (dirty) setAskClose(true);
    else leave();
  }, [dirty, leave]);

  // Foco adentro al abrir; la página de fondo no se desplaza mientras está abierto.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const first = dialog.querySelector<HTMLElement>(
      "[data-panel-body] input:not([type=hidden]):not([disabled]), [data-panel-body] select, [data-panel-body] textarea",
    );
    (first ?? dialog).focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // `Esc` cierra; `Tab` no sale del panel.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const dialog = dialogRef.current;
      if (!dialog) return;
      // Una lista desplegable abierta adentro (que ya atendió el Esc) no cierra el panel.
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [requestClose]);

  const onCloseClick = (event: React.MouseEvent) => {
    event.preventDefault();
    requestClose();
  };

  const wide = size === "wide";

  return (
    <div className={`fixed inset-0 z-40 flex ${wide ? "items-center justify-center sm:p-4" : "justify-end"}`}>
      <Link
        href={closeHref}
        scroll={false}
        aria-label="Cerrar el panel"
        tabIndex={-1}
        onClick={onCloseClick}
        className="absolute inset-0 bg-[#1C2624]/30"
      />
      <aside
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-panel-size={size}
        onInput={() => setDirty(true)}
        onChange={() => setDirty(true)}
        onSubmitCapture={() => {
          setDirty(false);
          setSubmittedPath(pathname);
          setSubmitting(true);
        }}
        className={`relative flex h-full w-full min-w-0 flex-col overflow-x-hidden bg-white shadow-xl outline-none ${
          wide ? "sm:h-auto sm:max-h-[90vh] sm:w-[min(760px,94vw)] sm:rounded-2xl" : "sm:w-[min(480px,100vw)]"
        }`}
      >
        <header className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-brand text-lg font-bold text-[#1C2624]">{title}</h2>
            {subtitle ? <p className="text-xs text-stone-500">{subtitle}</p> : null}
          </div>
          <Link
            href={closeHref}
            scroll={false}
            aria-label="Cerrar"
            onClick={onCloseClick}
            className="-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-xl text-stone-500 hover:bg-stone-100"
          >
            ×
          </Link>
        </header>
        <div data-panel-body className="min-h-0 min-w-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {children}
        </div>
        <footer className="space-y-3 border-t border-stone-200 bg-[#F6F3EC] px-5 py-4">
          {askClose ? (
            <div role="group" aria-label="Cambios sin guardar" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
              <p className="text-sm text-amber-900">Tenés cambios sin guardar. ¿Cerrar igual?</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={leave} className={buttonClass("secondary", "md")}>
                  Cerrar sin guardar
                </button>
                <button type="button" onClick={() => setAskClose(false)} className={buttonClass("primary", "md")}>
                  Seguir editando
                </button>
              </div>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            {submit ? (
              <button
                type="submit"
                form={submit.form}
                disabled={isSubmitting}
                className={`${buttonClass("primary", "lg")} flex-1`}
              >
                {submit.label}
              </button>
            ) : null}
            <Link
              href={closeHref}
              scroll={false}
              onClick={onCloseClick}
              className={`${buttonClass("secondary", "lg")} ${submit ? "" : "flex-1"}`}
            >
              Cancelar
            </Link>
          </div>
          {footer}
          {danger ? <div className="border-t border-stone-200 pt-3 empty:hidden">{danger}</div> : null}
        </footer>
      </aside>
    </div>
  );
}

/** Grupo de campos dentro del panel, con su título. */
export function PanelGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">{title}</h3>
      {children}
    </section>
  );
}

"use client";

import { useState } from "react";

import {
  DESIGN_ASSIST_ACTIONS,
  TEXT_ASSIST_ACTIONS,
  buildTextProposal,
  proposeAssist,
  type AssistantProposal,
  type AssistantRequest,
} from "@/lib/site-assistant";
import type { AiMode } from "@/lib/env";
import type { CanvasObject, WebsiteContent } from "@/lib/website";

/**
 * Panel del asistente del sitio.
 *
 * Las acciones de texto usan el proveedor real cuando está configurado
 * (`AI_PROVIDER=openai` + `AI_API_KEY`) y caen al motor local si falla. Las de
 * diseño se calculan siempre en el navegador. No guarda ni publica por su
 * cuenta: entrega una propuesta al editor, que la aplica como un único paso de
 * historial (deshacer con Ctrl+Z).
 */
export function AssistantPanel({
  hotelId,
  content,
  selected,
  aiMode,
  onApply,
}: {
  hotelId: string;
  content: WebsiteContent;
  selected: CanvasObject | null;
  aiMode: AiMode;
  onApply: (next: WebsiteContent) => void;
}) {
  const [proposal, setProposal] = useState<AssistantProposal | null>(null);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const textObject = selected?.type === "text" ? selected : null;
  const stale = proposal !== null && snapshot !== null && snapshot !== JSON.stringify(content);

  function proposeLocal(
    base: WebsiteContent,
    request: AssistantRequest,
    note = "",
  ) {
    const result = proposeAssist(base, request);
    if (!result.ok) {
      setProposal(null);
      setSnapshot(null);
      setNotice(note ? `${result.error} ${note}` : result.error);
      return;
    }
    setProposal(result.proposal);
    setSnapshot(JSON.stringify(base));
    setNotice(note);
  }

  async function propose(request: AssistantRequest) {
    if (busy) return;
    const base = content;

    if (request.kind === "text" && aiMode === "openai") {
      const target = base.canvas.objects.find((object) => object.id === request.objectId);
      const canSend =
        target?.type === "text" && !target.locked && (target.text ?? "").trim().length > 0;

      if (!canSend) {
        proposeLocal(base, request);
        return;
      }

      setBusy(true);
      setProposal(null);
      setSnapshot(null);
      setNotice("");

      try {
        const response = await fetch("/api/assist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            hotelId,
            action: request.action,
            text: target.text ?? "",
          }),
        });
        const data = (await response.json().catch(() => null)) as {
          ok?: boolean;
          text?: string;
          error?: string;
        } | null;

        if (response.ok && data?.ok && typeof data.text === "string") {
          const result = buildTextProposal(base, request.objectId, request.action, data.text, {
            summary: "Redactado con IA. Revisalo antes de aplicar.",
          });
          if (result.ok) {
            setProposal(result.proposal);
            setSnapshot(JSON.stringify(base));
            setNotice("");
          } else {
            setNotice(result.error);
          }
          return;
        }

        proposeLocal(
          base,
          request,
          "La IA real no respondió. Se usó el motor local.",
        );
      } catch {
        proposeLocal(
          base,
          request,
          "No se pudo conectar con la IA real. Se usó el motor local.",
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    proposeLocal(base, request);
  }

  function apply() {
    if (!proposal) return;
    if (stale) {
      setProposal(null);
      setSnapshot(null);
      setNotice("El borrador cambió desde esta propuesta. Generala de nuevo.");
      return;
    }
    onApply(proposal.next);
    setProposal(null);
    setSnapshot(null);
    setNotice("Propuesta aplicada. Podés deshacerla con Ctrl+Z.");
  }

  return (
    <div className="space-y-4 p-3">
      <div className="rounded-lg border border-stone-200 bg-stone-50 p-2.5">
        <p className="text-[11px] font-semibold text-stone-700">
          {aiMode === "openai" ? "IA real · OpenAI" : "Asistente local · sin conexión"}
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-stone-500">
          {aiMode === "openai"
            ? "Los textos se redactan con IA y el diseño se calcula en el navegador. Revisá la propuesta antes de aplicarla; si la IA falla, se usa el motor local."
            : "Reglas deterministas sobre el borrador: no usa API, claves ni costos. Siempre podés revisar la propuesta antes de aplicarla y deshacerla después."}
        </p>
      </div>

      <section>
        <h3 className="mb-1 text-[11px] font-semibold uppercase text-stone-500">Texto</h3>
        {textObject ? (
          <p className="mb-2 truncate text-[11px] text-stone-600" title={textObject.text ?? ""}>
            «{textObject.text?.replace(/\s+/g, " ").trim() || "(vacío)"}»
          </p>
        ) : (
          <p className="mb-2 rounded border border-dashed border-stone-300 bg-stone-50 px-2 py-1.5 text-[11px] leading-snug text-stone-500">
            Seleccioná un objeto de texto en el lienzo o en Capas para las acciones de
            redacción.
          </p>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          {TEXT_ASSIST_ACTIONS.map((action) => (
            <button
              key={action.value}
              type="button"
              disabled={!textObject || busy}
              title={action.hint}
              onClick={() => {
                if (textObject) void propose({ kind: "text", action: action.value, objectId: textObject.id });
              }}
              className="rounded border border-stone-300 px-2 py-1 text-left text-[11px] leading-snug hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {action.label}
            </button>
          ))}
        </div>
      </section>

      <section className="border-t border-stone-200 pt-3">
        <h3 className="mb-1 text-[11px] font-semibold uppercase text-stone-500">Diseño</h3>
        <div className="grid grid-cols-2 gap-1.5">
          {DESIGN_ASSIST_ACTIONS.map((action) => (
            <button
              key={action.value}
              type="button"
              disabled={busy}
              title={action.hint}
              onClick={() => {
                void propose({ kind: "design", action: action.value });
              }}
              className="rounded border border-stone-300 px-2 py-1 text-left text-[11px] leading-snug hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {action.label}
            </button>
          ))}
        </div>
      </section>

      {busy && (
        <p role="status" className="rounded border border-stone-200 bg-white px-2 py-1.5 text-[11px] text-stone-600">
          Redactando con IA…
        </p>
      )}

      {proposal && (
        <section
          aria-label="Propuesta del asistente"
          className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5"
        >
          <p className="text-xs font-semibold text-emerald-900">{proposal.title}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-900/80">
            {proposal.summary}
          </p>
          <ul className="mt-2 space-y-1.5">
            {proposal.changes.map((change, index) => (
              <li key={`${change.label}-${index}`} className="text-[11px] text-stone-700">
                <p className="font-medium">{change.label}</p>
                <p className="truncate text-stone-500" title={change.before}>
                  Antes: {change.before}
                </p>
                <p className="truncate text-emerald-800" title={change.after}>
                  Después: {change.after}
                </p>
              </li>
            ))}
          </ul>
          {stale && (
            <p className="mt-2 rounded bg-amber-100 px-2 py-1 text-[11px] text-amber-900">
              El borrador cambió: esta propuesta quedó vieja.
            </p>
          )}
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={apply}
              className="flex-1 rounded bg-brand-800 px-2 py-1 text-[11px] font-medium text-white hover:bg-brand-700"
            >
              Aplicar propuesta
            </button>
            <button
              type="button"
              onClick={() => {
                setProposal(null);
                setSnapshot(null);
                setNotice("Propuesta descartada.");
              }}
              className="rounded border border-stone-300 bg-white px-2 py-1 text-[11px] hover:bg-stone-100"
            >
              Descartar
            </button>
          </div>
        </section>
      )}

      {notice && (
        <p className="rounded border border-stone-200 bg-white px-2 py-1.5 text-[11px] leading-snug text-stone-600">
          {notice}
        </p>
      )}
    </div>
  );
}

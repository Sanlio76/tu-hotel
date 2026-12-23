"use client";

import { useEffect, useState } from "react";

import { findGuestSuggestion, type GuestSuggestion } from "../actions";

const inputClass =
  "mt-1 block min-h-[var(--res-control-h,44px)] w-full rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--res-ink,#1C2624)] outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";
const labelClass = "block text-sm font-medium text-stone-700";

/**
 * Datos del huésped en la reserva nueva: al escribir el email o el documento,
 * sugiere la ficha existente (con sus visitas) para completarla con un clic.
 */
export function GuestFields({
  hotelId,
  initial,
}: {
  hotelId: string;
  initial: { name: string; email: string; phone: string; document: string };
}) {
  const [name, setName] = useState(initial.name);
  const [email, setEmail] = useState(initial.email);
  const [phone, setPhone] = useState(initial.phone);
  const [document, setDocument] = useState(initial.document);
  const [selectedGuestId, setSelectedGuestId] = useState("");
  const [suggestion, setSuggestion] = useState<GuestSuggestion | null>(null);
  const [dismissedKey, setDismissedKey] = useState("");

  useEffect(() => {
    const key = `${email.trim().toLowerCase()}|${document.trim()}`;
    if (dismissedKey === key || selectedGuestId) return;
    const emailReady = /.+@.+\..+/.test(email.trim());
    const docReady = document.trim().length >= 4;
    if (!emailReady && !docReady) {
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const found = await findGuestSuggestion(hotelId, email, document);
        setSuggestion(found && found.id !== selectedGuestId ? found : null);
      } catch {
        setSuggestion(null);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [email, document, dismissedKey, selectedGuestId, hotelId]);

  function useSuggestion() {
    if (!suggestion) return;
    setName(suggestion.fullName);
    if (suggestion.email) setEmail(suggestion.email);
    if (suggestion.phone) setPhone(suggestion.phone);
    if (suggestion.document) setDocument(suggestion.document);
    setSelectedGuestId(suggestion.id);
    setSuggestion(null);
  }

  return (
    <div className="space-y-3">
      <input type="hidden" name="guestId" value={selectedGuestId} />
      <label className={labelClass}>
        Nombre completo
        <input
          name="guestName"
          placeholder="Nombre completo"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={labelClass}>
          Email
          <input
            name="guestEmail"
            type="email"
            placeholder="Email (opcional)"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setSelectedGuestId("");
            }}
            className={inputClass}
          />
        </label>
        <label className={labelClass}>
          Teléfono
          <input
            name="guestPhone"
            placeholder="Teléfono (opcional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className={labelClass}>
          Documento
          <input
            name="guestDocument"
            placeholder="Documento DNI/pasaporte (opcional)"
            value={document}
            onChange={(e) => {
              setDocument(e.target.value);
              setSelectedGuestId("");
            }}
            className={inputClass}
          />
        </label>
      </div>

      {suggestion &&
        (/.+@.+\..+/.test(email.trim()) || document.trim().length >= 4) && (
        <div className="rounded-[var(--res-radius-btn,12px)] border border-amber-200 bg-amber-50 p-3 text-sm">
          <p className="font-bold text-amber-900">
            Ya existe un huésped con esos datos.
          </p>
          <p className="mt-0.5 text-amber-900/80">
            {suggestion.fullName}
            {suggestion.email ? ` · ${suggestion.email}` : ""}
            {suggestion.phone ? ` · ${suggestion.phone}` : ""}
            {suggestion.document ? ` · Doc. ${suggestion.document}` : ""}
            {suggestion.visits > 0
              ? ` · ${suggestion.visits} visita${suggestion.visits === 1 ? "" : "s"} anterior${suggestion.visits === 1 ? "" : "es"}`
              : " · sin visitas todavía"}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={useSuggestion}
              className="rounded-[var(--res-radius-btn,12px)] bg-[var(--res-accent,#134E48)] px-3 py-2 text-xs font-bold text-white shadow-sm outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand-600/40"
            >
              Usar este huésped
            </button>
            <button
              type="button"
              onClick={() =>
                setDismissedKey(
                  `${email.trim().toLowerCase()}|${document.trim()}`,
                )
              }
              className="rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 py-2 text-xs font-semibold text-[var(--res-accent,#134E48)] outline-none hover:bg-[var(--res-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40"
            >
              Crear uno nuevo
            </button>
          </div>
        </div>
      )}
      {selectedGuestId && (
        <p className="text-xs font-medium text-brand-800">
          La reserva se cargará en la ficha de huésped recurrente elegida.
        </p>
      )}
    </div>
  );
}

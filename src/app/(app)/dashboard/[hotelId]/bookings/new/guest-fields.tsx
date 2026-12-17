"use client";

import { useEffect, useState } from "react";

import { findGuestSuggestion, type GuestSuggestion } from "../actions";

const inputClass =
  "w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900";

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
      <input
        name="guestName"
        placeholder="Nombre completo"
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
        className={inputClass}
      />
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
      <input
        name="guestPhone"
        placeholder="Teléfono (opcional)"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        className={inputClass}
      />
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

      {suggestion &&
        (/.+@.+\..+/.test(email.trim()) || document.trim().length >= 4) && (
        <div className="rounded-2xl border border-brand-200 bg-brand-50 p-3 text-sm">
          <p className="font-medium text-brand-900">
            Ya existe un huésped con esos datos
          </p>
          <p className="mt-0.5 text-stone-600">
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
              className="rounded-lg bg-brand-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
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
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-stone-100"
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

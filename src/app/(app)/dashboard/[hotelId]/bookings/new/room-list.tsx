"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { normalizeSearchText, SearchSelect } from "@/components/ui/search-select";
import { isValidStayRange } from "@/lib/room-availability";

import { getRoomAvailability, type RoomAvailabilityEntry } from "../actions";

type RoomOption = {
  id: string;
  code: string;
  categoryName: string;
  priceText?: string;
};

/** Lee las fechas de la reserva del formulario que contiene la lista. */
function readStay(form: HTMLFormElement): { checkIn: string; checkOut: string } {
  const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "";
  return { checkIn: value("checkIn"), checkOut: value("checkOut") };
}

/**
 * Lista de habitaciones de la reserva nueva con buscador: filtra por código o
 * categoría sin salir del formulario. Con un rango de fechas válido, las
 * habitaciones ocupadas o bloqueadas quedan deshabilitadas con el motivo, y
 * las que estaban tildadas se destildan (H16). La base vuelve a validar al
 * guardar, por si algo cambia mientras tanto.
 */
export function RoomCheckboxList({
  hotelId,
  rooms,
  selectedIds,
  categories = [],
  initialMode = "manual",
  initialCategoryId = "",
}: {
  hotelId: string;
  rooms: RoomOption[];
  selectedIds: string[];
  categories?: Array<{ id: string; name: string }>;
  initialMode?: "auto" | "manual";
  initialCategoryId?: string;
}) {
  const [mode, setMode] = useState<"auto" | "manual">(initialMode);
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const rootRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);
  const [query, setQuery] = useState("");
  const [checked, setCheckedState] = useState<Set<string>>(() => new Set(selectedIds));
  /** Copia de lo tildado para leerla desde la consulta de disponibilidad. */
  const checkedRef = useRef<Set<string>>(checked);
  const setChecked = (next: Set<string>) => {
    checkedRef.current = next;
    setCheckedState(next);
  };
  const [unavailable, setUnavailable] = useState<Map<string, RoomAvailabilityEntry>>(() => new Map());
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const matches = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return new Set(rooms.map((r) => r.id));
    return new Set(
      rooms.filter((r) => normalizeSearchText(`${r.code} ${r.categoryName}`).includes(q)).map((r) => r.id),
    );
  }, [rooms, query]);

  useEffect(() => {
    const form = rootRef.current?.closest("form");
    if (!form) return;

    async function refresh() {
      if (!form) return;
      const { checkIn, checkOut } = readStay(form);
      const requestId = ++requestRef.current;
      if (!isValidStayRange(checkIn, checkOut)) {
        setUnavailable(new Map());
        setChecking(false);
        return;
      }
      setChecking(true);
      try {
        const entries = await getRoomAvailability(hotelId, checkIn, checkOut);
        if (requestId !== requestRef.current) return;
        const map = new Map(entries.map((entry) => [entry.roomId, entry]));
        setUnavailable(map);
        const current = checkedRef.current;
        const removed = rooms.filter((room) => current.has(room.id) && map.has(room.id));
        if (removed.length > 0) {
          setNotice(
            `Se destild${removed.length === 1 ? "ó la habitación" : "aron las habitaciones"} ${removed
              .map((room) => room.code)
              .join(", ")}: no ${removed.length === 1 ? "está libre" : "están libres"} en esas fechas.`,
          );
          checkedRef.current = new Set([...current].filter((id) => !map.has(id)));
          setCheckedState(checkedRef.current);
        }
      } catch {
        // Sin respuesta: no se deshabilita nada; la base valida al guardar.
        if (requestId === requestRef.current) setUnavailable(new Map());
      } finally {
        if (requestId === requestRef.current) setChecking(false);
      }
    }

    const onDates = (event: Event) => {
      const name = (event.target as HTMLInputElement | null)?.name;
      if (name === "checkIn" || name === "checkOut") void refresh();
    };
    form.addEventListener("change", onDates);
    form.addEventListener("input", onDates);
    // Fechas precargadas (desde el calendario o tras un error): revisar al abrir.
    void Promise.resolve().then(refresh);
    return () => {
      form.removeEventListener("change", onDates);
      form.removeEventListener("input", onDates);
    };
  }, [hotelId, rooms]);

  const visibleCount = matches.size;
  const blockedCount = unavailable.size;

  return (
    <div ref={rootRef} className="space-y-2">
      <div role="radiogroup" aria-label="Cómo elegir la habitación" className="flex flex-wrap gap-x-5">
        <label className="inline-flex min-h-11 items-center gap-2 text-sm">
          <input
            type="radio"
            name="roomMode"
            value="auto"
            checked={mode === "auto"}
            onChange={() => setMode("auto")}
            className="h-4 w-4"
          />
          Asignar automáticamente
        </label>
        <label className="inline-flex min-h-11 items-center gap-2 text-sm">
          <input
            type="radio"
            name="roomMode"
            value="manual"
            checked={mode === "manual"}
            onChange={() => setMode("manual")}
            className="h-4 w-4"
          />
          Elegir habitaciones
        </label>
      </div>
      {mode === "auto" && (
        <div className="space-y-2">
          <SearchSelect
            name="categoryId"
            value={categoryId}
            onValueChange={setCategoryId}
            placeholder="Elegí un tipo"
            aria-label="Tipo de habitación"
            options={categories.map((c) => ({ value: c.id, label: c.name, keywords: c.name }))}
          />
          <p className="text-xs text-stone-500">
            Se asigna la habitación libre más barata del tipo; a igual precio, la primera en el orden. La reserva se
            puede mover después.
          </p>
        </div>
      )}
      <div hidden={mode === "auto"} className="space-y-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar habitación (ej. 47)…"
        aria-label="Buscar habitación"
        autoComplete="off"
        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-base outline-none focus:border-stone-900 sm:text-sm"
      />
      <p role="status" aria-live="polite" className="text-xs text-stone-500">
        {checking
          ? "Revisando qué habitaciones están libres…"
          : blockedCount > 0
            ? `${blockedCount} de ${rooms.length} habitaciones no están libres en esas fechas.`
            : ""}
      </p>
      {notice && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{notice}</p>
      )}
      {visibleCount === 0 && (
        <p className="text-sm text-stone-500">Sin habitaciones que coincidan con «{query}».</p>
      )}
      <ul className="space-y-2">
        {rooms.map((room) => {
          const reason = unavailable.get(room.id);
          return (
            // Las que no coinciden con la búsqueda quedan ocultas pero en el formulario (siguen enviándose).
            <li
              key={room.id}
              hidden={!matches.has(room.id)}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
                reason ? "border-stone-200 bg-stone-50" : "border-stone-200"
              }`}
            >
              <input
                type="checkbox"
                name="roomId"
                id={`room-${room.id}`}
                value={room.id}
                checked={checked.has(room.id)}
                disabled={Boolean(reason)}
                aria-describedby={reason ? `room-${room.id}-reason` : undefined}
                onChange={(e) => {
                  const next = new Set(checkedRef.current);
                  if (e.target.checked) next.add(room.id);
                  else next.delete(room.id);
                  setChecked(next);
                }}
                className="h-4 w-4 disabled:opacity-40"
              />
              <label
                htmlFor={`room-${room.id}`}
                className={`flex-1 text-sm ${reason ? "text-stone-400" : ""}`}
              >
                <span className="font-medium">Habitación {room.code}</span>
                <span className={reason ? "" : "text-stone-500"}> · {room.categoryName}</span>
                {room.priceText && <span className={reason ? "" : "text-stone-500"}> · {room.priceText}</span>}
              </label>
              {reason && (
                <span
                  id={`room-${room.id}-reason`}
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    reason.kind === "blocked" ? "bg-stone-200 text-stone-700" : "bg-amber-100 text-amber-900"
                  }`}
                >
                  No disponible: {reason.label}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {query && visibleCount < rooms.length && (
        <p className="text-xs text-stone-500">
          Mostrando {visibleCount} de {rooms.length} habitaciones.
        </p>
      )}
      </div>
    </div>
  );
}

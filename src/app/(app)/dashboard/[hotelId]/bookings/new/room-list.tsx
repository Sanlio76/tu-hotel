"use client";

import { useMemo, useState } from "react";

import { normalizeSearchText } from "@/components/ui/search-select";

type RoomOption = {
  id: string;
  code: string;
  categoryName: string;
  priceText?: string;
};

/**
 * Lista de habitaciones de la reserva nueva con buscador: filtra por código o
 * categoría sin salir del formulario (las casillas conservan su valor).
 */
export function RoomCheckboxList({
  rooms,
  selectedIds,
}: {
  rooms: RoomOption[];
  selectedIds: string[];
}) {
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return rooms;
    return rooms.filter((r) =>
      normalizeSearchText(`${r.code} ${r.categoryName}`).includes(q),
    );
  }, [rooms, query]);

  return (
    <div className="space-y-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar habitación (ej. 47)…"
        aria-label="Buscar habitación"
        autoComplete="off"
        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-base outline-none focus:border-stone-900 sm:text-sm"
      />
      {visible.length === 0 ? (
        <p className="text-sm text-stone-500">
          Sin habitaciones que coincidan con «{query}».
        </p>
      ) : (
        <ul className="space-y-2">
          {visible.map((room) => (
            <li
              key={room.id}
              className="flex items-center gap-3 rounded-lg border border-stone-200 px-3 py-2"
            >
              <input
                type="checkbox"
                name="roomId"
                id={`room-${room.id}`}
                value={room.id}
                defaultChecked={selectedIds.includes(room.id)}
                className="h-4 w-4"
              />
              <label htmlFor={`room-${room.id}`} className="flex-1 text-sm">
                <span className="font-medium">Habitación {room.code}</span>
                <span className="text-stone-500"> · {room.categoryName}</span>
                {room.priceText && (
                  <span className="text-stone-500"> · {room.priceText}</span>
                )}
              </label>
            </li>
          ))}
        </ul>
      )}
      {query && visible.length < rooms.length && (
        <p className="text-xs text-stone-500">
          Mostrando {visible.length} de {rooms.length} habitaciones.
        </p>
      )}
    </div>
  );
}

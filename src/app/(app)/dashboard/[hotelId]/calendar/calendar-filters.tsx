"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Filtros de la grilla general que se aplican solos: texto con debounce de
 * 300 ms; categoría y «solo disponibles» al instante. Estado en la URL.
 */
export function CalendarFilters({
  basePath,
  start,
  days,
  categories,
  initialCategory,
  initialRoomq,
  initialAvailable,
}: {
  /** Ruta del calendario (panel o pantalla completa). */
  basePath: string;
  start: string;
  days: number | "month";
  categories: Array<{ id: string; name: string }>;
  initialCategory: string;
  initialRoomq: string;
  initialAvailable: boolean;
}) {
  const router = useRouter();
  const [category, setCategory] = useState(initialCategory);
  const [roomq, setRoomq] = useState(initialRoomq);
  const [available, setAvailable] = useState(initialAvailable);
  const firstRender = useRef(true);

  function buildUrl(next: { category?: string; roomq?: string; available?: boolean }) {
    const params = new URLSearchParams({
      view: "general",
      start,
      days: String(days),
    });
    const cat = next.category ?? category;
    const q = (next.roomq ?? roomq).trim();
    const av = next.available ?? available;
    if (cat) params.set("category", cat);
    if (q) params.set("roomq", q);
    if (av) params.set("available", "1");
    return `${basePath}?${params.toString()}`;
  }

  // Texto: debounce 300 ms (se saltea el montaje).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      router.replace(buildUrl({ roomq }), { scroll: false });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomq]);

  function applyCategory(value: string) {
    setCategory(value);
    router.replace(buildUrl({ category: value }), { scroll: false });
  }

  function applyAvailable(value: boolean) {
    setAvailable(value);
    router.replace(buildUrl({ available: value }), { scroll: false });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="text-xs text-stone-600">
        Tipo de habitación
        <select
          value={category}
          onChange={(e) => applyCategory(e.target.value)}
          className="ml-2 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          aria-label="Tipo de habitación"
        >
          <option value="">Todas</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-stone-600">
        Habitación
        <input
          value={roomq}
          onChange={(e) => setRoomq(e.target.value)}
          placeholder="Código, tipo o huésped…"
          className="ml-2 w-48 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          aria-label="Buscar habitación"
        />
      </label>
      <label className="flex items-center gap-2 text-xs text-stone-600">
        <input
          type="checkbox"
          checked={available}
          onChange={(e) => applyAvailable(e.target.checked)}
          className="h-4 w-4 accent-brand-800"
        />
        Solo disponibles en este rango
      </label>
    </div>
  );
}

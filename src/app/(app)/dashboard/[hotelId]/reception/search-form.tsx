"use client";

import { useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";

/**
 * Buscador de Recepción con búsqueda automática al tipear (desde la segunda
 * letra, con debounce y navegación suave: el input conserva foco y texto).
 * El botón Buscar queda como respaldo/Enter.
 */
export function ReceptionSearchForm({
  hotelId,
  defaultValue,
}: {
  hotelId: string;
  defaultValue: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [value, setValue] = useState(defaultValue);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function submit(term: string) {
    const trimmed = term.trim();
    const params = new URLSearchParams();
    const tab = searchParams.get("tab");
    if (tab) params.set("tab", tab);
    if (trimmed) params.set("code", trimmed);
    const qs = params.toString();
    router.replace(`/dashboard/${hotelId}/reception${qs ? `?${qs}` : ""}`, {
      scroll: false,
    });
  }

  function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const next = event.target.value;
    setValue(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (next.trim().length === 1) return;
      submit(next);
    }, 400);
  }

  return (
    <form
      method="get"
      action={`/dashboard/${hotelId}/reception`}
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit(value);
      }}
    >
      <label className="sr-only" htmlFor="reception-code">
        Buscar por código, huésped o habitación
      </label>
      <input
        id="reception-code"
        name="code"
        value={value}
        onChange={onChange}
        placeholder="Código, nombre o habitación…"
        autoComplete="off"
        className="h-11 w-36 rounded-lg border border-stone-300 bg-white px-3 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
      />
      <Button type="submit" size="sm" className="h-11">
        Buscar
      </Button>
    </form>
  );
}

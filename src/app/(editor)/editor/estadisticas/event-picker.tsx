"use client";

import { useRouter } from "next/navigation";

import { SearchSelect } from "@/components/ui/search-select";

/** Selector de evento de Estadísticas (navega por URL al elegir). */
export function EventPicker({
  events,
  selectedId,
}: {
  events: Array<{ id: string; title: string }>;
  selectedId: string | null;
}) {
  const router = useRouter();

  return (
    <SearchSelect
      label="Evento"
      placeholder="Elegí un evento…"
      aria-label="Evento"
      value={selectedId ?? ""}
      onValueChange={(value) => {
        if (value) router.push(`/editor/estadisticas?event=${value}`);
      }}
      options={events.map((e) => ({
        value: e.id,
        label: e.title,
        keywords: e.title,
      }))}
    />
  );
}

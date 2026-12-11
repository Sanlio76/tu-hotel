"use client";

import { useRouter, useSearchParams } from "next/navigation";

import { Field, inputClass } from "@/components/ui/field";
import { SearchSelect } from "@/components/ui/search-select";

/**
 * Filtros secundarios de Auditoría. Es un Client Component hijo de
 * ListToolbar (los hijos como función no cruzan servidor→cliente):
 * el selector de hotel navega por URL; actor/acción/desde los intercepta
 * el onChange de ListToolbar por su `name`.
 */
export function AuditFilters({
  hotels,
  hotelId,
  actor,
  action,
  from,
}: {
  hotels: Array<{ id: string; name: string; slug: string }>;
  hotelId: string;
  actor: string;
  action: string;
  from: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function setHotel(value: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (value) next.set("hotel", value);
    else next.delete("hotel");
    next.delete("page");
    const qs = next.toString();
    router.replace(qs ? `?${qs}` : "?", { scroll: false });
  }

  return (
    <>
      <div className="min-w-56">
        <SearchSelect
          allowEmpty
          emptyLabel="Todos"
          placeholder="Todos"
          label="Hotel"
          value={hotelId}
          onValueChange={setHotel}
          options={hotels.map((h) => ({
            value: h.id,
            label: h.name,
            description: h.slug,
            keywords: `${h.name} ${h.slug}`,
          }))}
        />
      </div>
      <Field label="Actor (email)">
        <input
          name="actor"
          defaultValue={actor}
          placeholder="usuario@hotel.com"
          className={inputClass}
        />
      </Field>
      <Field label="Acción">
        <input
          name="action"
          defaultValue={action}
          placeholder="update, create…"
          className={inputClass}
        />
      </Field>
      <Field label="Desde">
        <input type="date" name="from" defaultValue={from} className={inputClass} />
      </Field>
    </>
  );
}

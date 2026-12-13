import { CHARGE_CHANNELS, CHARGE_REQUESTERS } from "@/lib/charge-request";

const SELECT =
  "mt-1 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-stone-900";

/** Quién pidió y por qué canal, obligatorios al cargar a la habitación (D-189). */
export function ChargeRequestFields() {
  return (
    <>
      <label className="text-xs text-stone-600">
        Quién lo pidió
        <select name="requestedBy" required defaultValue="" className={`block ${SELECT}`}>
          <option value="" disabled>
            Elegí…
          </option>
          {CHARGE_REQUESTERS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-stone-600">
        Por qué canal
        <select name="requestChannel" required defaultValue="" className={`block ${SELECT}`}>
          <option value="" disabled>
            Elegí…
          </option>
          {CHARGE_CHANNELS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="min-w-40 text-xs text-stone-600">
        Nota (opcional)
        <input
          name="requestNote"
          maxLength={200}
          placeholder="Ej. nombre de quien llamó"
          className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
        />
      </label>
    </>
  );
}

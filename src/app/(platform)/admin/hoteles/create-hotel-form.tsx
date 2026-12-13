"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { Field, inputClass } from "@/components/ui/field";

import { createHotelWithOwner, type CreateHotelState } from "../actions";

const initial: CreateHotelState = { status: "idle" };

/** Alta de hotel con ubicación, contacto y dueño con contraseña temporal (D-191). */
export function CreateHotelForm() {
  const [state, action, pending] = useActionState(createHotelWithOwner, initial);
  const [copied, setCopied] = useState(false);

  if (state.status === "created") {
    return (
      <div className="mt-4 grid max-w-2xl gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
        <p className="font-semibold">Hotel «{state.hotelName}» creado.</p>
        <p>
          Contraseña temporal de <strong>{state.ownerEmail}</strong>. Se muestra <strong>una sola vez</strong>:
          copiala y entregala por un canal seguro. Al entrar, el dueño tiene que elegir una propia.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code
            data-testid="temp-password"
            className="rounded-lg border border-emerald-300 bg-white px-3 py-2 font-mono text-base tracking-wider"
          >
            {state.tempPassword}
          </code>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(state.tempPassword);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
            className="rounded-lg border border-emerald-400 px-3 py-2 text-xs font-medium hover:bg-emerald-100"
          >
            {copied ? "Copiada" : "Copiar"}
          </button>
        </div>
        {state.warning && (
          <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-900">
            {state.warning}
          </p>
        )}
        <Link
          href={`/admin/hoteles/${state.hotelId}?tab=general`}
          className="justify-self-start font-medium text-emerald-900 underline"
        >
          Ir al hotel
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="mt-4 grid max-w-2xl gap-4">
      {state.status === "error" && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {state.message}
        </p>
      )}

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-stone-800">Establecimiento</legend>
        <Field label="Nombre del establecimiento" required>
          <input name="name" required placeholder="Nombre del establecimiento" className={inputClass} />
        </Field>
        <Field label="Slug (dirección del sitio)" required help="Letras, números y guiones. Ej.: hotel-del-mar">
          <input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}" placeholder="slug-del-hotel" className={inputClass} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-stone-800">Ubicación</legend>
        <Field label="Ciudad" required>
          <input name="city" required placeholder="Chascomús" className={inputClass} />
        </Field>
        <Field label="Dirección" required>
          <input name="address" required placeholder="Av. Costanera 123" className={inputClass} />
        </Field>
        <Field label="Latitud (opcional)" help="Si la dejás vacía, se busca en el mapa con la dirección.">
          <input name="latitude" inputMode="decimal" placeholder="-35.5750" className={inputClass} />
        </Field>
        <Field label="Longitud (opcional)">
          <input name="longitude" inputMode="decimal" placeholder="-58.4320" className={inputClass} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-semibold text-stone-800">Contacto del hotel</legend>
        <Field label="Email" required>
          <input name="contactEmail" type="email" required placeholder="reservas@hotel.com" className={inputClass} />
        </Field>
        <Field label="Teléfono">
          <input name="contactPhone" type="tel" placeholder="+54 2241 000000" className={inputClass} />
        </Field>
        <Field label="WhatsApp">
          <input name="contactWhatsapp" type="tel" placeholder="+54 9 2241 000000" className={inputClass} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-stone-800">Dueño</legend>
        <Field label="Nombre y apellido" required>
          <input name="adminFullName" required placeholder="Nombre y apellido" className={inputClass} />
        </Field>
        <Field label="Email" required help="Recibe una contraseña temporal que cambia al entrar.">
          <input name="adminEmail" type="email" required placeholder="dueno@hotel.com" className={inputClass} />
        </Field>
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="justify-self-start rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
      >
        {pending ? "Creando…" : "Crear hotel"}
      </button>
    </form>
  );
}

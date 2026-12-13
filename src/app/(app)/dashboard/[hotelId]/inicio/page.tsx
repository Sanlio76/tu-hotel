import Link from "next/link";
import { redirect } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { requirePermission } from "@/lib/auth/session";
import { ONBOARDING_STEPS, onboardingState } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/server";

import { confirmRoomsStep, saveBasicsStep, saveChargesStep, saveWebStep } from "./actions";

const TIMEZONES = [
  "America/Argentina/Buenos_Aires",
  "America/Argentina/Cordoba",
  "America/Argentina/Mendoza",
  "America/Argentina/Salta",
  "America/Argentina/Ushuaia",
  "America/Montevideo",
  "America/Santiago",
  "America/Asuncion",
  "America/Sao_Paulo",
];

const buttonClass =
  "rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700";

type Contact = { email?: string | null; phone?: string | null; whatsapp?: string | null } | null;
type Settings = {
  deposit_percent?: number | null;
  deposit_min_cents?: number | null;
  web_booking_ttl_hours?: number | null;
  pay_at_hotel_allowed?: boolean | null;
  pos_charge_requires_pin?: boolean | null;
  pos_charge_requires_adult?: boolean | null;
};

/** Asistente de primer ingreso del dueño (D-191): 4 pasos que se pueden pausar. */
export default async function OnboardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ paso?: string; error?: string }>;
}) {
  const { hotelId } = await params;
  const { paso, error } = await searchParams;
  await requirePermission(hotelId, "settings", "manage");

  const supabase = await createClient();
  const { data: hotel } = await supabase
    .from("hotels")
    .select("name, timezone, contact, settings")
    .eq("id", hotelId)
    .single();
  const state = onboardingState(hotel?.settings);
  if (!state.required) redirect(`/dashboard/${hotelId}/settings`);

  const requested = Number(paso);
  const current =
    Number.isInteger(requested) && requested >= 1 && requested <= 4 ? requested : (state.firstPending ?? 1);
  const contact = (hotel?.contact ?? null) as Contact;
  const settings = (hotel?.settings ?? {}) as Settings;

  const { data: rooms } = await supabase
    .from("rooms")
    .select("id, code, status, base_price_cents, room_categories(base_price_cents)")
    .eq("hotel_id", hotelId)
    .eq("status", "active");
  const roomsWithPrice = (rooms ?? []).filter((r) => {
    const category = r.room_categories as { base_price_cents?: number | null } | null;
    return (r.base_price_cents ?? category?.base_price_cents ?? 0) > 0;
  }).length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Configuración inicial"
        description="Cuatro pasos para dejar el hotel listo. Podés pausar y seguir después: hasta terminar no se puede publicar el sitio ni recibir reservas web."
        actions={
          <Link href={`/dashboard/${hotelId}/calendar`} className="text-sm text-stone-600 underline hover:text-stone-800">
            Seguir después
          </Link>
        }
      />

      {!state.pending && (
        <Alert tone="ok" title="Configuración terminada">
          Ya podés publicar el sitio y recibir reservas web. Estos datos se cambian en Configuración.
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      <ol className="grid gap-2 sm:grid-cols-4" aria-label="Pasos">
        {ONBOARDING_STEPS.map((step, i) => {
          const number = i + 1;
          const done = state.done[step.key];
          const active = number === current;
          return (
            <li key={step.key}>
              <Link
                href={`/dashboard/${hotelId}/inicio?paso=${number}`}
                aria-current={active ? "step" : undefined}
                className={`block rounded-xl border p-3 text-xs ${
                  active ? "border-brand-600 bg-brand-50" : "border-stone-200 bg-white hover:border-stone-300"
                }`}
              >
                <span className="font-semibold">
                  {done ? "✓ " : `${number}. `}
                  {step.label}
                </span>
                <span className="mt-1 block text-stone-500">{done ? "Hecho" : "Falta"}</span>
              </Link>
            </li>
          );
        })}
      </ol>

      <section className="rounded-2xl border border-stone-200 bg-white p-6">
        {current === 1 && (
          <form action={saveBasicsStep} className="grid gap-4">
            <input type="hidden" name="hotelId" value={hotelId} />
            <h2 className="text-lg font-semibold">1. Datos, contacto y zona horaria</h2>
            <Field label="Nombre del establecimiento" required>
              <input name="name" required defaultValue={hotel?.name ?? ""} className={inputClass} />
            </Field>
            <Field label="Zona horaria" required help="Define el día de entrada y salida de las reservas.">
              <select name="timezone" defaultValue={hotel?.timezone ?? TIMEZONES[0]} className={inputClass}>
                {[...new Set([hotel?.timezone, ...TIMEZONES].filter(Boolean) as string[])].map((tz) => (
                  <option key={tz} value={tz}>
                    {tz.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Email de contacto" required>
                <input name="contactEmail" type="email" required defaultValue={contact?.email ?? ""} className={inputClass} />
              </Field>
              <Field label="Teléfono">
                <input name="contactPhone" type="tel" defaultValue={contact?.phone ?? ""} className={inputClass} />
              </Field>
              <Field label="WhatsApp">
                <input name="contactWhatsapp" type="tel" defaultValue={contact?.whatsapp ?? ""} className={inputClass} />
              </Field>
            </div>
            <button type="submit" className={`justify-self-start ${buttonClass}`}>
              Guardar y seguir
            </button>
          </form>
        )}

        {current === 2 && (
          <form action={confirmRoomsStep} className="grid gap-4">
            <input type="hidden" name="hotelId" value={hotelId} />
            <h2 className="text-lg font-semibold">2. Habitaciones y precios</h2>
            <p className="text-sm text-stone-600">
              Cargá las categorías, sus precios por noche y las habitaciones en{" "}
              <Link href={`/dashboard/${hotelId}/rooms`} className="font-medium text-brand-800 underline">
                Habitaciones
              </Link>
              . Hace falta al menos una habitación activa con precio.
            </p>
            <p className="text-sm" data-testid="rooms-with-price">
              Habitaciones activas con precio: <strong>{roomsWithPrice}</strong>
            </p>
            <button type="submit" className={`justify-self-start ${buttonClass}`}>
              Listo, seguir
            </button>
          </form>
        )}

        {current === 3 && (
          <form action={saveWebStep} className="grid gap-4">
            <input type="hidden" name="hotelId" value={hotelId} />
            <h2 className="text-lg font-semibold">3. Reservas web: seña y vencimiento</h2>
            <fieldset className="grid gap-2 text-sm">
              <legend className="mb-1 font-medium text-stone-700">Seña al reservar online</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="depositMode" value="total" defaultChecked={!settings.deposit_percent} />
                Pago total
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="depositMode" value="percent" defaultChecked={Boolean(settings.deposit_percent)} />
                Porcentaje del total
              </label>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Porcentaje (1 a 99)">
                <input
                  name="depositPercent"
                  type="number"
                  min={1}
                  max={99}
                  defaultValue={settings.deposit_percent ?? 30}
                  className={inputClass}
                />
              </Field>
              <Field label="Mínimo en pesos (opcional)">
                <input
                  name="depositMinPesos"
                  type="number"
                  min={0}
                  defaultValue={settings.deposit_min_cents ? settings.deposit_min_cents / 100 : ""}
                  className={inputClass}
                />
              </Field>
              <Field label="Vence sin seña a las (horas)" required help="La solicitud se cae y libera la habitación.">
                <input
                  name="ttlHours"
                  type="number"
                  min={1}
                  max={168}
                  required
                  defaultValue={settings.web_booking_ttl_hours ?? 24}
                  className={inputClass}
                />
              </Field>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="payAtHotel"
                defaultChecked={settings.pay_at_hotel_allowed === true}
              />
              <span>
                <strong>Paga en el hotel:</strong> las reservas confirmadas pueden pagar al llegar y su QR de
                check-in se habilita sin seña.
              </span>
            </label>
            <button type="submit" className={`justify-self-start ${buttonClass}`}>
              Guardar y seguir
            </button>
          </form>
        )}

        {current === 4 && (
          <form action={saveChargesStep} className="grid gap-4">
            <input type="hidden" name="hotelId" value={hotelId} />
            <h2 className="text-lg font-semibold">4. Cargos a la habitación</h2>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="requiresPin" defaultChecked={settings.pos_charge_requires_pin ?? true} />
              <span>
                Pedir el PIN del huésped para cargar consumos a la habitación <em>(sugerido)</em>.
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="requiresAdult" defaultChecked={settings.pos_charge_requires_adult ?? false} />
              <span>Pedir que confirme un adulto de la habitación.</span>
            </label>
            <button type="submit" className={`justify-self-start ${buttonClass}`}>
              Guardar y terminar
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

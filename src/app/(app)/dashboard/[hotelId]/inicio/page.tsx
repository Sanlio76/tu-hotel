import Link from "next/link";
import { redirect } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import {
  requireHotelAccess,
  requirePermission,
  requireSession,
} from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { ONBOARDING_STEPS, inicioDestination, onboardingState } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/server";
import { getRoomPrices } from "@/lib/room-prices";

import { bricolage, inter } from "../reception/fonts";
import { confirmRoomsStep, saveBasicsStep, saveChargesStep, saveWebStep } from "./actions";
import { HomeInicio } from "./home";
import "./inicio-tokens.css";

const inputClass =
  "mt-1 block min-h-[var(--ini-control-h,44px)] w-full rounded-[var(--ini-radius-btn,12px)] border border-[var(--ini-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--ini-ink,#1C2624)] outline-none focus:border-[var(--ini-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm";

const STEP_SHORT_LABELS = ["Datos y contacto", "Habitaciones y precios", "Reservas web", "Cargos a la habitación"];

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
  "fixed inset-x-3 bottom-3 z-40 flex min-h-[var(--ini-primary-h,56px)] items-center justify-center rounded-[var(--ini-radius-btn-lg,16px)] bg-[var(--ini-accent,#134E48)] px-5 text-base font-bold text-white shadow-sm transition-colors hover:bg-brand-700 lg:static lg:min-h-[var(--ini-control-h,44px)] lg:justify-self-start lg:rounded-[var(--ini-radius-btn,12px)] lg:px-5 lg:text-sm";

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
async function OnboardingWizardPage({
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
  if (!state.required) redirect(`/dashboard/${hotelId}/inicio`);

  const requested = Number(paso);
  const current =
    Number.isInteger(requested) && requested >= 1 && requested <= 4 ? requested : (state.firstPending ?? 1);
  const contact = (hotel?.contact ?? null) as Contact;
  const settings = (hotel?.settings ?? {}) as Settings;

  const { data: rooms } = await supabase
    .from("rooms")
    .select("id")
    .eq("hotel_id", hotelId)
    .eq("status", "active");
  const prices = await getRoomPrices(supabase, hotelId);
  const roomsWithPrice = (rooms ?? []).filter(
    (r) => (prices.get(r.id)?.night_cents ?? 0) > 0,
  ).length;

  const showResumen = !state.pending && !(Number.isInteger(requested) && requested >= 1 && requested <= 4);

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} inicio-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 lg:pb-10`}
    >
      <div className="mx-auto w-full max-w-3xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="ini-display text-[26px] leading-none font-extrabold text-[var(--ini-ink,#1C2624)] sm:text-3xl">
            Configuración inicial
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--ini-muted,#5C6663)]">
            <span className="sm:hidden">{STEP_SHORT_LABELS[current - 1]}</span>
            <span className="hidden sm:inline">
              Cuatro pasos para dejar el hotel listo. Podés pausar y seguir después: hasta terminar no se puede
              publicar el sitio ni recibir reservas web.
            </span>
          </p>
        </div>
        <Link
          href={`/dashboard/${hotelId}/calendar`}
          className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--ini-accent,#134E48)] underline-offset-2 hover:underline"
        >
          Seguir después
        </Link>
      </header>

      {!state.pending && (
        <Alert tone="ok" title="Configuración terminada">
          Ya podés publicar el sitio y recibir reservas web. Estos datos se cambian en Configuración.
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      <div className="sm:hidden">
        <ol className="flex gap-1.5" aria-label="Pasos">
          {ONBOARDING_STEPS.map((step, i) => {
            const number = i + 1;
            const done = state.done[step.key];
            const active = number === current;
            return (
              <li key={step.key} className="flex-1">
                <Link
                  href={`/dashboard/${hotelId}/inicio?paso=${number}`}
                  aria-current={active ? "step" : undefined}
                  aria-label={`Paso ${number}: ${STEP_SHORT_LABELS[i]}`}
                  className={`block h-2 rounded-full ${
                    done || active ? "bg-[var(--ini-accent,#134E48)]" : "bg-[var(--ini-line,#E4E4DF)]"
                  }`}
                />
              </li>
            );
          })}
        </ol>
        <p className="mt-2 text-xs font-semibold text-[var(--ini-muted,#5C6663)]">
          Paso {current} de 4 · {STEP_SHORT_LABELS[current - 1]}
        </p>
      </div>

      <ol className="hidden gap-2 sm:grid sm:grid-cols-4" aria-label="Pasos">
        {ONBOARDING_STEPS.map((step, i) => {
          const number = i + 1;
          const done = state.done[step.key];
          const active = number === current;
          return (
            <li key={step.key}>
              <Link
                href={`/dashboard/${hotelId}/inicio?paso=${number}`}
                aria-current={active ? "step" : undefined}
                className={`block rounded-[var(--ini-radius-card,18px)] border p-3 text-xs shadow-sm ${
                  active
                    ? "border-[var(--ini-accent,#134E48)] bg-[var(--ini-accent-soft,#E7EFED)]"
                    : "border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] hover:border-stone-300"
                }`}
              >
                <span className="font-bold text-[var(--ini-ink,#1C2624)]">
                  {done ? "✓ " : `${number}. `}
                  {STEP_SHORT_LABELS[i]}
                </span>
                <span className="mt-1 block text-stone-500">{done ? "Hecho" : "Falta"}</span>
              </Link>
            </li>
          );
        })}
      </ol>

      {showResumen ? (
        <section className="space-y-4 rounded-[var(--ini-radius-card,18px)] border border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] p-5 shadow-sm">
          <h2 className="ini-display text-2xl font-extrabold text-[var(--ini-ink,#1C2624)]">¡Listo!</h2>
          <p className="text-sm text-[var(--ini-muted,#5C6663)]">
            Ya podés publicar el sitio y recibir reservas web. Estos datos se cambian en Configuración.
          </p>
          <ul className="divide-y divide-[var(--ini-line,#E4E4DF)]">
            {ONBOARDING_STEPS.map((step, i) => (
              <li key={step.key}>
                <Link
                  href={`/dashboard/${hotelId}/inicio?paso=${i + 1}`}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                >
                  <span className="font-semibold text-[var(--ini-ink,#1C2624)]">
                    ✓ {STEP_SHORT_LABELS[i]}
                  </span>
                  <span className="text-[var(--ini-muted,#5C6663)]">Hecho ›</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={`/dashboard/${hotelId}/calendar`}
            className="flex min-h-[var(--ini-primary-h,56px)] w-full items-center justify-center rounded-[var(--ini-radius-btn-lg,16px)] bg-[var(--ini-accent,#134E48)] px-5 text-base font-bold text-white shadow-sm lg:w-auto"
          >
            Ir al calendario
          </Link>
        </section>
      ) : (
      <section className="rounded-[var(--ini-radius-card,18px)] border border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] shadow-sm p-6">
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
            <button type="submit" className={buttonClass}>
              Guardar y seguir
            </button>
          </form>
        )}

        {current === 2 && (
          <form action={confirmRoomsStep} className="grid gap-4">
            <input type="hidden" name="hotelId" value={hotelId} />
            <h2 className="text-lg font-semibold">2. Habitaciones y precios</h2>
            <p className="text-sm text-stone-600">
              Cargá los tipos de habitación, sus precios por noche y las habitaciones en{" "}
              <Link href={`/dashboard/${hotelId}/rooms`} className="font-medium text-brand-800 underline">
                Habitaciones
              </Link>
              . Hace falta al menos una habitación activa con precio.
            </p>
            <div
              className="rounded-[var(--ini-radius-btn-lg,16px)] bg-[var(--ini-accent-soft,#E7EFED)] p-4"
              data-testid="rooms-with-price"
            >
              <p className="text-sm text-[var(--ini-muted,#5C6663)]">Habitaciones activas con precio</p>
              <p className="ini-display mt-0.5 text-3xl font-extrabold tabular-nums text-[var(--ini-accent,#134E48)]">
                {roomsWithPrice}
              </p>
            </div>
            <button type="submit" className={buttonClass}>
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
            <button type="submit" className={buttonClass}>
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
            <button type="submit" className={buttonClass}>
              Guardar y terminar
            </button>
          </form>
        )}
      </section>
      )}
      </div>
    </div>
  );
}

/**
 * /inicio: la pantalla principal del panel. El asistente de primer ingreso se
 * conserva en esta misma dirección: abre con `?paso=1..4` o, si está pendiente
 * y la persona administra la configuración, al entrar (sigue bloqueando
 * publicar y reservar igual que hoy, lo garantiza la base). Sin ese permiso o
 * con el asistente terminado, se ve Inicio.
 */
export default async function InicioPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ paso?: string; ok?: string; error?: string }>;
}) {
  const { hotelId } = await params;
  const sp = await searchParams;
  const access = await requireHotelAccess(hotelId);
  const session = await requireSession();
  const canManageSettings = can(access.permissions, "settings", "manage");

  const pasoNum = Number(sp.paso);
  const paso =
    Number.isInteger(pasoNum) && pasoNum >= 1 && pasoNum <= 4 ? pasoNum : null;

  if (canManageSettings) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("hotels")
      .select("settings")
      .eq("id", hotelId)
      .maybeSingle();
    const st = onboardingState(data?.settings);
    if (
      inicioDestination({
        paso,
        onboardingRequired: st.required,
        onboardingPending: st.pending,
        canManageSettings,
      }) === "wizard"
    ) {
      return OnboardingWizardPage({ params, searchParams });
    }
  }

  return HomeInicio({
    hotelId,
    access,
    userName: session.user.fullName,
    ok: typeof sp.ok === "string" ? sp.ok : undefined,
    error: typeof sp.error === "string" ? sp.error : undefined,
  });
}

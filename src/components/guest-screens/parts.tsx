import type { FormEvent, ReactNode } from "react";
import Link from "next/link";

import { RoomGallery } from "@/app/h/[slug]/reservar/room-gallery";
import { CopyButton } from "@/app/h/[slug]/mi-estadia/[token]/copy-button";
import { GUEST_WHATSAPP_GREEN } from "@/lib/guest-screens";

/**
 * Partes presentacionales de las pantallas del huésped (Etapa 2): los mismos
 * componentes que ve el huésped en Reservar/Confirmación/Mi estadía y que
 * muestra el editor con datos de ejemplo. Sin acceso a datos: todo llega por
 * props ya resueltos (textos, foto y zona incluidos).
 *
 * `selected`/`onSelect` solo los usa la vista previa del editor (resaltar la
 * parte elegida y abrir sus opciones al tocarla); en la página real no se
 * pasan y el resultado es el de siempre.
 */

type PartClickProps = {
  selected?: boolean;
  onSelect?: () => void;
};

function partClickProps({ selected, onSelect }: PartClickProps): {
  onClick?: () => void;
  className?: string;
  "data-selected"?: boolean;
} {
  if (!onSelect) return {};
  return {
    onClick: onSelect,
    className: selected ? "outline-2 outline-offset-2 outline-fuchsia-500" : undefined,
    "data-selected": selected || undefined,
  };
}

export function GuestHeroPart({
  screen,
  title,
  image,
  photoPosition,
  selected,
  onSelect,
}: {
  screen: "elegir" | "confirmacion";
  title: string;
  image: string | null;
  photoPosition?: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  if (!image) return null;
  const click = partClickProps({ selected, onSelect });
  return (
    <div
      data-guest-part="hero"
      data-guest-screen={screen}
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      className={`relative w-full overflow-hidden ${screen === "elegir" ? "h-52 sm:h-64" : "h-40 sm:h-52"} ${click.className ?? ""}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        style={photoPosition ? { objectPosition: photoPosition } : undefined}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
      <div className="absolute inset-x-0 bottom-0">
        <div className="mx-auto w-full max-w-6xl px-4 pb-5 sm:px-6">
          {screen === "elegir" ? (
            <h1 className="text-4xl font-extrabold tracking-tight text-white">{title}</h1>
          ) : (
            <p className="text-3xl font-extrabold tracking-tight text-white">{title}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export function MiEstadiaHeroPart({
  title,
  subtitle,
  image,
  photoPosition,
  selected,
  onSelect,
}: {
  title: string;
  subtitle?: string;
  image: string | null;
  photoPosition?: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const click = partClickProps({ selected, onSelect });
  return (
    <section
      data-guest-part="hero"
      data-guest-screen="mi-estadia"
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      style={
        image
          ? {
              backgroundImage: `linear-gradient(to top, rgba(0,0,0,.55), rgba(0,0,0,.12)), url(${JSON.stringify(image)})`,
              backgroundSize: "cover",
              backgroundPosition: photoPosition ?? "center",
            }
          : undefined
      }
      className={`w-full bg-[var(--site-primary)] pt-6 pb-6 text-white ${click.className ?? ""}`}
    >
      <div className="mx-auto w-full max-w-2xl px-4 sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-white/85">{subtitle}</p>}
      </div>
    </section>
  );
}

export function BuscadorPart({
  slug,
  galeria,
  cardClass,
  heading,
  ingresoLabel,
  salidaLabel,
  checkinValue,
  checkoutValue,
  categoryId,
  submitLabel,
  nightsLine,
  preview = false,
  selected,
  onSelect,
}: {
  slug: string;
  galeria: boolean;
  cardClass: string;
  heading: string;
  ingresoLabel: string;
  salidaLabel: string;
  checkinValue: string;
  checkoutValue: string;
  categoryId?: string;
  submitLabel: string;
  nightsLine?: string | null;
  preview?: boolean;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const click = partClickProps({ selected, onSelect });
  const stop = (e: FormEvent) => {
    if (preview) e.preventDefault();
  };
  return (
    <div
      data-guest-part="buscador"
      data-guest-screen="elegir"
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      className={`${cardClass}mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm ${click.className ?? ""}`}
    >
      <h2 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">{heading}</h2>
      <form
        method="get"
        action={preview ? undefined : `/h/${slug}/reservar`}
        onSubmit={preview ? stop : undefined}
        className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
      >
        {categoryId && <input type="hidden" name="category" value={categoryId} />}
        <label className={`text-sm text-stone-700 ${galeria ? "guest-field" : ""}`}>
          {galeria ? <span>{ingresoLabel}</span> : ingresoLabel}
          <input
            type="date"
            name="checkin"
            defaultValue={checkinValue}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <label className={`text-sm text-stone-700 ${galeria ? "guest-field" : ""}`}>
          {galeria ? <span>{salidaLabel}</span> : salidaLabel}
          <input
            type="date"
            name="checkout"
            defaultValue={checkoutValue}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <button
          type="submit"
          className={`self-end rounded-lg px-5 py-2.5 text-sm font-medium text-white transition-colors ${
            galeria
              ? "bg-[var(--site-primary)] hover:opacity-90"
              : "bg-brand-800 hover:bg-brand-700"
          }`}
        >
          {submitLabel}
        </button>
      </form>
      {nightsLine && <p className="mt-2 text-sm text-stone-600">{nightsLine}</p>}
    </div>
  );
}

export type CategoriaCardData = {
  name: string;
  photos: string[];
  photoLabel: string;
  captionLabel: string;
  galeriaBadge?: string | null;
  freeCount: number;
  freeLabel: string;
  unavailableLabel: string;
  isFromPrice: boolean;
  desdeLabel: string;
  fromPriceLabel: string;
  perNightLabel: string;
  nightsLine?: ReactNode;
  href: string | null;
  selectLabel: string;
};

export function CategoriaCardPart({
  data,
  galeria,
  cardClass,
  selected,
  onSelect,
}: {
  data: CategoriaCardData;
  galeria: boolean;
  cardClass: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const click = partClickProps({ selected, onSelect });
  return (
    <div
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      className={`${cardClass}overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm ${click.className ?? ""}`}
    >
      <div className="relative">
        {data.photos.length <= 1 ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.photos[0] ?? ""} alt={data.name} className="h-40 w-full object-cover" />
        ) : (
          <RoomGallery
            name={data.name}
            photos={data.photos}
            photoLabel={data.photoLabel}
            caption={data.captionLabel}
          />
        )}
        {galeria && data.galeriaBadge && (
          <span className="absolute bottom-2 left-2 bg-[var(--site-accent)] px-2 py-0.5 text-[11px] font-bold tracking-wide text-[var(--site-text)] uppercase">
            {data.galeriaBadge}
          </span>
        )}
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold">{data.name}</h3>
          {!galeria && (
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                data.freeCount > 0
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-stone-200 text-stone-600"
              }`}
            >
              {data.freeCount > 0 ? data.freeLabel : data.unavailableLabel}
            </span>
          )}
        </div>
        {galeria ? (
          <p className="mt-1">
            {data.isFromPrice && (
              <span className="mr-1 text-sm text-stone-500">{data.desdeLabel}</span>
            )}
            <span className="text-2xl font-extrabold text-[var(--site-text)]">
              {data.fromPriceLabel}
            </span>{" "}
            <span className="text-sm text-stone-500">{data.perNightLabel}</span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-stone-500">
            {data.isFromPrice ? `${data.desdeLabel} ` : ""}
            {data.fromPriceLabel} {data.perNightLabel}
          </p>
        )}
        {data.nightsLine}
        {data.href ? (
          <Link
            href={data.href}
            className={`mt-3 block ${
              galeria ? "rounded" : "rounded-lg"
            } px-4 py-2 text-center text-sm font-medium text-white transition-colors ${
              galeria
                ? "bg-[var(--site-primary)] hover:opacity-90"
                : "bg-brand-800 hover:bg-brand-700"
            }`}
          >
            {data.selectLabel}
          </Link>
        ) : (
          <span className="mt-3 block rounded-lg bg-stone-100 px-4 py-2 text-center text-sm text-stone-400">
            {data.unavailableLabel}
          </span>
        )}
      </div>
    </div>
  );
}

export function ResumenPart({
  title,
  name,
  datesLine,
  totalLabel,
  totalText,
  selected,
  onSelect,
}: {
  title?: string;
  name: string;
  datesLine: string;
  totalLabel: string;
  totalText?: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const click = partClickProps({ selected, onSelect });
  return (
    <aside
      data-guest-part="resumen"
      data-guest-screen="elegir"
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      className={`guest-resumen mt-8 hidden p-5 lg:sticky lg:top-20 lg:mt-0 lg:block ${click.className ?? ""}`}
    >
      {title && (
        <p className="mb-2 text-sm font-semibold tracking-wide uppercase">{title}</p>
      )}
      <p className="text-sm font-semibold">{name}</p>
      <p className="mt-1 text-sm text-white/85">{datesLine}</p>
      {totalText && (
        <p className="mt-3 flex items-baseline justify-between">
          <span className="text-sm font-semibold tracking-wide uppercase">{totalLabel}</span>
          <span className="guest-resumen-total text-2xl font-extrabold">{totalText}</span>
        </p>
      )}
    </aside>
  );
}

export function WifiPart({
  cardClass,
  headingClass,
  title,
  ssidLabel,
  claveLabel,
  ssid,
  password,
  copyLabel,
  copiedLabel,
  emptyText,
  selected,
  onSelect,
}: {
  cardClass: string;
  headingClass: string;
  title: string;
  ssidLabel: string;
  claveLabel: string;
  ssid: string | null;
  password: string | null;
  copyLabel: string;
  copiedLabel: string;
  emptyText: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const click = partClickProps({ selected, onSelect });
  return (
    <section
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      className={`${cardClass} ${click.className ?? ""}`}
    >
      <h2 className={headingClass}>{title}</h2>
      {ssid ? (
        <div className="mt-3 flex items-start justify-between gap-3 text-sm">
          <div className="min-w-0 space-y-3">
            <p>
              <span className="block text-xs text-stone-500">{ssidLabel}</span>
              <span className="font-semibold text-stone-900">{ssid}</span>
            </p>
            {password && (
              <p>
                <span className="block text-xs text-stone-500">{claveLabel}</span>
                <span className="font-semibold break-all text-stone-900">{password}</span>
              </p>
            )}
          </div>
          {password && (
            <CopyButton text={password} label={copyLabel} copiedLabel={copiedLabel} />
          )}
        </div>
      ) : (
        <p className="mt-2 text-sm text-stone-500">{emptyText}</p>
      )}
    </section>
  );
}

export function LlegadaPart({
  cardClass,
  headingClass,
  title,
  address,
  instructions,
  mapHref,
  mapLabel,
  selected,
  onSelect,
}: {
  cardClass: string;
  headingClass: string;
  title: string;
  address: string | null;
  instructions: string | null;
  mapHref: string;
  mapLabel: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const click = partClickProps({ selected, onSelect });
  return (
    <section
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      className={`${cardClass} ${click.className ?? ""}`}
    >
      <h2 className={headingClass}>{title}</h2>
      {address && <p className="mt-2 text-sm text-stone-700">{address}</p>}
      {instructions && (
        <p className="mt-2 text-sm whitespace-pre-wrap text-stone-700">{instructions}</p>
      )}
      <a
        href={mapHref}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-block rounded-lg bg-[var(--site-primary)] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
      >
        {mapLabel}
      </a>
    </section>
  );
}

export type CuentaRow = { description: string; sub?: string; amountLabel: string };

export function CuentaPart({
  galeria,
  cardClass,
  headingClass,
  title,
  emptyText,
  rows,
  totalLabel,
  totalText,
  pagadoLabel,
  pagadoText,
  saldoLabel,
  saldoText,
  depositNote,
  selected,
  onSelect,
}: {
  galeria: boolean;
  cardClass: string;
  headingClass: string;
  title: string;
  emptyText: string;
  rows: CuentaRow[];
  totalLabel: string;
  totalText: string;
  pagadoLabel: string;
  pagadoText: string;
  saldoLabel: string;
  saldoText: string;
  depositNote?: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const click = partClickProps({ selected, onSelect });
  return (
    <section
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      className={`${galeria ? "guest-dark " : ""}${cardClass} ${click.className ?? ""}`}
    >
      <h2 className={headingClass}>{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-stone-500">{emptyText}</p>
      ) : (
        <ul className="mt-3 divide-y divide-stone-100 text-sm">
          {rows.map((c, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2">
              <span>
                {c.description}
                {c.sub && <span className="block text-xs text-stone-500">{c.sub}</span>}
              </span>
              <span className="font-medium">{c.amountLabel}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="mt-4 space-y-1 border-t border-stone-200 pt-3 text-sm">
        <p className="flex justify-between">
          <span className="text-stone-500">{totalLabel}</span>
          <span>{totalText}</span>
        </p>
        <p className="flex justify-between">
          <span className="text-stone-500">{pagadoLabel}</span>
          <span>{pagadoText}</span>
        </p>
        <p className="flex justify-between text-base font-semibold">
          <span>{saldoLabel}</span>
          <span className={galeria ? "guest-accent-text" : undefined}>{saldoText}</span>
        </p>
        {depositNote && <p className="text-xs text-stone-500">{depositNote}</p>}
      </dl>
    </section>
  );
}

export function WhatsappPart({
  galeria,
  href,
  label,
  selected,
  onSelect,
}: {
  galeria: boolean;
  href: string;
  label: string;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const click = partClickProps({ selected, onSelect });
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      style={galeria ? { backgroundColor: GUEST_WHATSAPP_GREEN } : undefined}
      className={`${
        galeria
          ? "block rounded px-4 py-3 text-center text-sm font-semibold tracking-wide text-white uppercase transition-transform hover:-translate-y-0.5"
          : "block rounded-xl bg-[var(--site-accent)] px-4 py-3 text-center text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
      } ${click.className ?? ""}`}
    >
      {label}
    </a>
  );
}

export function ResultadoPart({
  galeria,
  title,
  codeLabel,
  code,
  pendingText,
  totalLabel,
  totalText,
  pagasAhoraLabel,
  pagasAhoraText,
  restoLabel,
  restoText,
  payAction,
  slug,
  payCode,
  payToken,
  payLabel,
  preview = false,
  children,
  selected,
  onSelect,
}: {
  galeria: boolean;
  title?: string;
  codeLabel: string;
  code: string;
  pendingText?: string;
  totalLabel: string;
  totalText: string;
  pagasAhoraLabel?: string;
  pagasAhoraText?: string;
  restoLabel?: string;
  restoText?: string;
  payAction?: (formData: FormData) => void | Promise<void>;
  slug: string;
  payCode: string;
  payToken?: string;
  payLabel: string;
  /** Vista previa del editor: el botón se ve con su color real pero no envía nada. */
  preview?: boolean;
  children?: ReactNode;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const click = partClickProps({ selected, onSelect });
  return (
    <div
      data-guest-part="resultado"
      data-guest-screen="confirmacion"
      onClick={click.onClick}
      data-selected={click["data-selected"]}
      className={
        galeria
          ? `guest-card mt-4 rounded border border-transparent bg-white p-5 ${click.className ?? ""}`
          : `mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 ${click.className ?? ""}`
      }
    >
      {galeria && title && (
        <h2 className="text-2xl font-extrabold tracking-tight text-[var(--site-text)]">{title}</h2>
      )}
      <p className={`text-sm font-semibold ${galeria ? "mt-3" : ""}`}>
        {codeLabel}: <span className="font-mono">{code}</span>
      </p>
      {pendingText && <p className="mt-1 text-sm text-stone-700">{pendingText}</p>}
      <div className={galeria ? "guest-dark mt-3 space-y-1 rounded p-4 text-sm" : "mt-2 space-y-1 text-sm"}>
        <p className="flex justify-between">
          <span className="text-stone-600">{totalLabel}</span>
          <span className={`font-semibold ${galeria ? "guest-accent-text" : ""}`}>{totalText}</span>
        </p>
        {pagasAhoraLabel && pagasAhoraText && (
          <p className="flex justify-between">
            <span className="text-stone-600">{pagasAhoraLabel}</span>
            <span className="font-semibold">{pagasAhoraText}</span>
          </p>
        )}
        {restoLabel && restoText && (
          <p className="flex justify-between">
            <span className="text-stone-600">{restoLabel}</span>
            <span>{restoText}</span>
          </p>
        )}
      </div>
      <form
        action={payAction}
        onSubmit={preview ? (e) => e.preventDefault() : undefined}
        className="mt-3"
      >
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="code" value={payCode} />
        {payToken && <input type="hidden" name="token" value={payToken} />}
        <button
          type="submit"
          disabled={!payAction && !preview}
          className={`rounded-lg bg-[var(--site-accent)] px-4 py-2 text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 ${
            galeria ? "w-full" : ""
          }`}
        >
          {payLabel}
        </button>
      </form>
      {children}
    </div>
  );
}

/** «Consultar al hotel» de la tarjeta de confirmación: mismo bloque en la web y en la previa. */
export function ResultadoContactDetails({
  galeria,
  code,
  contact,
  consultarLabel,
  whatsappLabel,
  telefonoLabel,
  emailLabel,
  consultaText,
}: {
  galeria: boolean;
  code: string;
  contact: { whatsapp?: string | null; phone?: string | null; email?: string | null } | null;
  consultarLabel: string;
  whatsappLabel: string;
  telefonoLabel: string;
  emailLabel: string;
  consultaText: string;
}) {
  if (!contact || (!contact.whatsapp && !contact.phone && !contact.email)) return null;
  return (
    <details className="mt-3">
      <summary
        className={
          galeria
            ? "block w-full cursor-pointer rounded border border-stone-300 bg-white px-4 py-2 text-center text-sm font-semibold text-stone-800 hover:bg-stone-50"
            : "inline-block cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50"
        }
      >
        {consultarLabel}
      </summary>
      <div className="mt-2 flex flex-wrap gap-2 text-sm">
        {contact.whatsapp ? (
          <a
            href={`https://wa.me/${contact.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(consultaText.replace("{code}", code))}`}
            target="_blank"
            rel="noopener noreferrer"
            className={
              galeria
                ? "rounded-lg bg-[var(--guest-wa)] px-3 py-1.5 font-medium text-white hover:brightness-110"
                : "rounded-lg border border-emerald-400 bg-white px-3 py-1.5 font-medium text-emerald-800 hover:bg-emerald-50"
            }
          >
            {whatsappLabel}: {contact.whatsapp}
          </a>
        ) : null}
        {contact.phone ? (
          <a
            href={`tel:${(contact.phone.trim().startsWith("+") ? "+" : "") + contact.phone.replace(/\D/g, "")}`}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50"
          >
            {telefonoLabel}: {contact.phone}
          </a>
        ) : null}
        {contact.email ? (
          <a
            href={`mailto:${contact.email}?subject=${encodeURIComponent(consultaText.replace("{code}", code))}`}
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50"
          >
            {emailLabel}: {contact.email}
          </a>
        ) : null}
      </div>
    </details>
  );
}

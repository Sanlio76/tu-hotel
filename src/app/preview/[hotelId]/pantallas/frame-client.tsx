"use client";

import { useEffect, useState, type ReactNode } from "react";

import {
  BuscadorPart,
  CategoriaCardPart,
  CuentaPart,
  GuestHeroPart,
  LlegadaPart,
  MiEstadiaHeroPart,
  ResultadoPart,
  ResultadoContactDetails,
  ResumenPart,
  WhatsappPart,
  WifiPart,
} from "@/components/guest-screens/parts";
import {
  PortalBlockView,
  formatPortalDate,
  type PortalBlockContext,
} from "@/components/guest-portal/portal-block-view";
import { formatMoney } from "@/lib/format";
import { GuestGaleriaHeader } from "@/app/h/[slug]/guest-galeria-header";
import { ReservationForm } from "@/app/h/[slug]/reservar/reservation-form";
import {
  guestPartPhoto,
  guestPartText,
  guestScreensOf,
  resolveGuestParts,
  type GuestScreenId,
} from "@/lib/guest-screens";
import { hotelFooterLine } from "@/lib/website-model";
import type { GuestPortalBlock } from "@/lib/guest-portal-layout";
import { legalDataComplete } from "@/lib/legal-privacy-template";
import { legalTermsComplete } from "@/lib/legal-terms-template";
import { asMixedStayRule } from "@/lib/stay-price";
import { T } from "@/lib/translations";
import type { WebsiteContent } from "@/lib/website-model";
import { homeCoverPhoto } from "@/lib/website-model";

import "@/app/h/[slug]/guest-galeria.css";

/**
 * Marco de la vista previa de pantallas del huésped: se carga en un iframe
 * desde el editor y recibe el borrador vivo por postMessage (solo mismo
 * origen). Renderiza con los mismos componentes de la web (encabezado
 * Galería con barra de pasos, partes compartidas, formulario en modo
 * preview y pie), con datos de ejemplo. Nada navega fuera: los enlaces se
 * neutralizan y los formularios no envían. Tocar una parte avisa al editor
 * (mismo canal, origen validado) para abrir sus opciones.
 */

export type GuestPreviewScreen = "reservar" | "confirmacion" | "mi-estadia";

type PreviewPayload = {
  screen: GuestPreviewScreen;
  content: WebsiteContent;
  selectedPart?: string | null;
};

const MESSAGE_TYPE = "tuhotel-guest-preview";
const SELECT_TYPE = "tuhotel-guest-select";

function isoPlus(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const EXAMPLE_BLOCKS = [
  { id: "ej-horarios", type: "horarios", visible: true, for_companions: true, title_es: "" },
  {
    id: "ej-texto",
    type: "texto",
    visible: true,
    for_companions: true,
    title_es: "Bienvenido",
    body_es: "Ejemplo de bloque de texto del portal. Acá va lo que el hotel escribe para sus huéspedes.",
  },
] as unknown as GuestPortalBlock[];

export function GuestScreenFrame({
  hotelName,
  slug,
  contact,
  settings,
  hasRooms,
}: {
  hotelName: string;
  slug: string;
  contact: { email?: string | null; phone?: string | null; whatsapp?: string | null } | null;
  settings: Record<string, unknown>;
  /** null = no se pudo consultar (no se muestra el aviso). */
  hasRooms: boolean | null;
}) {
  const [payload, setPayload] = useState<PreviewPayload | null>(null);
  const [lang, setLang] = useState<"es" | "en">("es");

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as PreviewPayload & { type?: string };
      if (data?.type !== MESSAGE_TYPE || !data.content) return;
      setPayload({
        screen: data.screen,
        content: data.content,
        selectedPart: data.selectedPart ?? null,
      });
    };
    window.addEventListener("message", onMessage);
    // Handshake: el primer envío del editor puede llegar antes de que este
    // listener exista; al montar avisamos que ya escuchamos.
    if (window.parent !== window) {
      window.parent.postMessage({ type: "tuhotel-guest-preview-ready" }, window.location.origin);
    }
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Parte elegida: contorno en la previa y desplazamiento hasta ella si no se ve.
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-guest-part]");
    els.forEach((el) => {
      el.style.outline = "";
      el.style.outlineOffset = "";
    });
    const selectedPart = payload?.selectedPart;
    if (!selectedPart) return;
    const sep = selectedPart.indexOf(":");
    const targetScreen = sep > 0 ? selectedPart.slice(0, sep) : payload.screen;
    const targetPart = sep > 0 ? selectedPart.slice(sep + 1) : selectedPart;
    const el = document.querySelector<HTMLElement>(
      `[data-guest-part="${targetPart}"][data-guest-screen="${targetScreen}"]`,
    );
    if (!el) return;
    el.style.outline = "2px solid #d946ef";
    el.style.outlineOffset = "2px";
    const rect = el.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [payload]);

  if (!payload) {
    return (
      <div className="grid min-h-[50dvh] place-items-center p-6 text-center text-sm text-stone-500">
        <p>Vista previa de pantallas del huésped…</p>
      </div>
    );
  }

  const { screen, content } = payload;
  const t = T[lang] as unknown as Record<string, string>;
  const tt = T[lang];
  const gs = guestScreensOf(content);
  const screens = gs?.screens;
  const text = (targetScreen: GuestScreenId, partId: string) =>
    guestPartText(screens, targetScreen, partId, lang);

  const siteCover = homeCoverPhoto(content);
  const checkin = isoPlus(30);
  const checkout = isoPlus(32);
  const nights = 2;

  const selectPart = (key: string) => {
    if (window.parent === window) return;
    window.parent.postMessage({ type: SELECT_TYPE, key }, window.location.origin);
  };

  const onClickCapture = (e: React.MouseEvent) => {
    const partEl = (e.target as HTMLElement).closest?.("[data-guest-part]");
    if (partEl) {
      const partScreen = partEl.getAttribute("data-guest-screen") ?? screen;
      selectPart(`${partScreen}:${partEl.getAttribute("data-guest-part")}`);
    }
    if ((e.target as HTMLElement).closest?.("a")) {
      e.preventDefault();
    }
  };

  const exampleCategory = {
    id: "ejemplo",
    name: lang === "en" ? "Example room" : "Habitación ejemplo",
    base_price_cents: 10000000,
    extra_guest_cents: 2000000,
    weekend_price_cents: 10000000,
    weekend_extra_guest_cents: 2000000,
    weekend: { weekendNights: [5, 6], rule: asMixedStayRule(undefined) },
    max_occupancy: 4,
    occupancy: [],
  };

  const themeStyle = {
    "--site-primary": content.theme.primary,
    "--site-accent": content.theme.accent,
    "--site-background": content.theme.background,
    "--site-text": content.theme.text,
    fontFamily:
      gs?.options?.font === "serif"
        ? "Georgia, 'Times New Roman', serif"
        : gs?.options?.font === "sans"
          ? "var(--font-inter), system-ui, sans-serif"
          : undefined,
  } as React.CSSProperties;

  const galeriaClass = `guest-galeria${gs?.options?.borders === "rectos" ? " guest-borders-rectos" : gs?.options?.borders === "redondeados" ? " guest-borders-redondeados" : ""}`;

  const legal = {
    name: typeof settings.legal_name === "string" ? settings.legal_name : "",
    cuit: typeof settings.legal_cuit === "string" ? settings.legal_cuit : "",
    address: typeof settings.legal_address === "string" ? settings.legal_address : "",
    email: typeof settings.legal_email === "string" ? settings.legal_email : "",
  };
  const legalComplete = legalDataComplete(legal);
  const termsComplete = legalTermsComplete(settings, legal);
  const footerEmail = legal.email.trim() || contact?.email || null;
  const footerPhone = contact?.phone?.trim() || null;
  const footerWhatsapp = contact?.whatsapp?.trim() || null;

  const footer = (
    <footer className="guest-galeria-footer px-6 py-5 text-center">
      {contact?.whatsapp && (
        <a
          href="#"
          className="text-sm font-semibold text-white hover:underline"
        >
          WhatsApp {contact.whatsapp}
        </a>
      )}
      <div className="mt-2 text-xs text-white/70">
        <p>{hotelFooterLine(hotelName, new Date().getFullYear(), slug)}</p>
        {legal.address.trim() && <p className="mt-1">{legal.address}</p>}
        {(footerEmail || footerPhone || footerWhatsapp) && (
          <p className="mt-1">
            Consultas y reclamos · Administración:{" "}
            {footerEmail ? (
              <a href="#" className="underline">
                {footerEmail}
              </a>
            ) : footerPhone ? (
              <a href="#" className="underline">
                {footerPhone}
              </a>
            ) : (
              <a href="#" className="underline">
                {footerWhatsapp}
              </a>
            )}
          </p>
        )}
        <p className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1">
          <a href="#" className="underline hover:opacity-80">
            Botón de arrepentimiento
          </a>
          {legalComplete && (
            <a href="#" className="underline hover:opacity-80">
              Política de privacidad
            </a>
          )}
          {termsComplete && (
            <a href="#" className="underline hover:opacity-80">
              Términos y condiciones
            </a>
          )}
        </p>
      </div>
    </footer>
  );

  let body: ReactNode = null;

  if (screen === "reservar") {
    const elegirParts = resolveGuestParts("elegir", screens?.elegir);
    const visiblePart = (id: string) =>
      elegirParts.find((p) => p.id === id)?.visible ?? true;
    const heroFoto = guestPartPhoto(screens, "elegir", "hero", siteCover);
    const exampleCards = [
      {
        name: lang === "en" ? "Example room" : "Habitación ejemplo",
        nightCents: 10000000,
        badge: lang === "en" ? "Sleeps 4" : "Hasta 4",
      },
      {
        name: lang === "en" ? "Example suite" : "Suite ejemplo",
        nightCents: 18000000,
        badge: lang === "en" ? "Sleeps 3" : "Hasta 3",
      },
    ];
    body = (
      <>
        {visiblePart("hero") && heroFoto.src && (
          <GuestHeroPart
            screen="elegir"
            title={text("elegir", "hero").title ?? tt.heroElegir}
            image={heroFoto.src}
            photoPosition={heroFoto.objectPosition}
          />
        )}
        <div className="mx-auto w-full max-w-6xl px-4 pb-6 sm:px-6 sm:pb-10">
          {hasRooms === false && (
            <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Este hotel todavía no tiene habitaciones publicadas: la vista previa muestra ejemplos.
            </p>
          )}
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8">
            <div className="min-w-0">
              {elegirParts
                .filter((p) => p.visible && (p.id === "buscador" || p.id === "categorias"))
                .map((p) =>
                  p.id === "buscador" ? (
                    <BuscadorPart
                      key="buscador"
                      slug={slug}
                      galeria
                      cardClass="guest-card "
                      heading={text("elegir", "buscador").title ?? `1 · ${tt.elegirFechas}`}
                      ingresoLabel={tt.ingreso}
                      salidaLabel={tt.salida}
                      checkinValue={checkin}
                      checkoutValue={checkout}
                      submitLabel={text("elegir", "buscador").buttonLabel ?? tt.consultar}
                      nightsLine={`${nights} ${tt.noches}`}
                      preview
                    />
                  ) : (
                    <div key="categorias" data-guest-part="categorias" data-guest-screen="elegir" className="mt-6">
                      <h2 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
                        {text("elegir", "categorias").title ?? `2 · ${tt.habitaciones}`}
                      </h2>
                      <div className="mt-3 grid gap-4 sm:grid-cols-2">
                        {exampleCards.map((c) => (
                          <CategoriaCardPart
                            key={c.name}
                            galeria
                            cardClass="guest-card "
                            data={{
                              name: c.name,
                              photos: siteCover ? [siteCover] : [],
                              photoLabel: tt.fotoDe,
                              captionLabel: tt.fotosDelTipo,
                              galeriaBadge: c.badge,
                              freeCount: 2,
                              freeLabel: `2 ${tt.libres}`,
                              unavailableLabel: tt.sinDisponibilidad,
                              isFromPrice: false,
                              desdeLabel: tt.desde,
                              fromPriceLabel: formatMoney(c.nightCents),
                              perNightLabel: tt.porNoche,
                              nightsLine: (
                                <p className="mt-2 border-t border-stone-100 pt-2 text-sm">
                                  {nights} {tt.noches} ·{" "}
                                  <span className="font-semibold">
                                    {tt.desde} {formatMoney(c.nightCents * nights)}
                                  </span>
                                </p>
                              ),
                              href: "#",
                              selectLabel:
                                text("elegir", "categorias").buttonLabel ?? tt.elegirAhora,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  ),
                )}
              <div
                data-guest-part="formulario"
                data-guest-screen="datos"
                className="guest-card mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
              >
                <h2 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
                  {text("datos", "formulario").title ?? `3 · ${tt.tusDatos}`}
                </h2>
                <p className="mt-2 text-sm font-medium">{exampleCategory.name}</p>
                <ReservationForm
                  slug={slug}
                  hotelId="preview"
                  checkin={checkin}
                  checkout={checkout}
                  nights={nights}
                  category={exampleCategory}
                  t={t}
                  depositPercent={30}
                  depositMinCents={null}
                  quotes={[]}
                  pagoParts={resolveGuestParts("pago", screens?.pago)}
                  galeria
                  preview
                  partTexts={{
                    submitLabel: text("datos", "formulario").buttonLabel,
                    pagoResumenTitle: text("pago", "resumen").title,
                    pagoOpcionesTitle: text("pago", "opciones").title,
                    pagoAccionesTitle: text("pago", "acciones").title,
                  }}
                />
              </div>
            </div>
            {visiblePart("resumen") && (
              <ResumenPart
                title={text("elegir", "resumen").title}
                name={exampleCategory.name}
                datesLine={`${formatPortalDate(checkin, lang)} → ${formatPortalDate(checkout, lang)} · ${nights} ${tt.noches}`}
                totalLabel={tt.total}
                totalText={`${tt.desde} ${formatMoney(exampleCategory.base_price_cents * nights)}`}
              />
            )}
          </div>
        </div>
      </>
    );
  } else if (screen === "confirmacion") {
    const heroFoto = guestPartPhoto(screens, "confirmacion", "hero", siteCover);
    const confirmacionPart = resolveGuestParts("confirmacion", screens?.confirmacion);
    const visiblePart = (id: string) =>
      confirmacionPart.find((p) => p.id === id)?.visible ?? true;
    body = (
      <>
        {visiblePart("hero") && heroFoto.src && (
          <GuestHeroPart
            screen="confirmacion"
            title={text("confirmacion", "hero").title ?? tt.heroConfirmacion}
            image={heroFoto.src}
            photoPosition={heroFoto.objectPosition}
          />
        )}
        <div className="mx-auto w-full max-w-6xl px-4 pb-6 sm:px-6 sm:pb-10">
          {visiblePart("resultado") && (
            <ResultadoPart
              galeria
              title={text("confirmacion", "resultado").title ?? tt.solicitudEnviada}
              codeLabel={tt.numeroSolicitud}
              code="RG-000000"
              pendingText={tt.pendienteConfirmacion}
              totalLabel={tt.total}
              totalText="$ 200.000"
              pagasAhoraLabel={tt.pagasAhora}
              pagasAhoraText="$ 60.000"
              restoLabel={tt.restoEnHotel}
              restoText="$ 140.000"
              slug={slug}
              payCode="RG-000000"
              payLabel={tt.pagarOnline}
              preview
            >
              <ResultadoContactDetails
                galeria
                code="RG-000000"
                contact={contact}
                consultarLabel={tt.consultarHotel}
                whatsappLabel={tt.porWhatsApp}
                telefonoLabel={tt.telefono}
                emailLabel={tt.porEmail}
                consultaText={tt.consultaPorSolicitud}
              />
            </ResultadoPart>
          )}
          <p className="mt-6 text-center">
            <a
              href="#"
              className="inline-block rounded bg-[var(--site-primary)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              {tt.otraReserva}
            </a>
          </p>
        </div>
      </>
    );
  } else {
    const heroFoto = guestPartPhoto(screens, "mi-estadia", "hero", siteCover);
    const miParts = resolveGuestParts("mi-estadia", screens?.["mi-estadia"]);
    const visiblePart = (id: string) =>
      miParts.find((p) => p.id === id)?.visible ?? true;
    const blockCtx: PortalBlockContext = {
      lang,
      slug,
      timezone: "America/Argentina/Buenos_Aires",
      checkIn: checkin,
      checkOut: checkout,
      checkinTime: "15:00",
      checkoutTime: "11:00",
      guestInfo: "Ejemplo de información útil para la estadía.",
      guestRules: null,
      rulesPdf: null,
      inStay: true,
      agendaEvents: [],
    };
    const cardClass = "guest-card rounded border border-transparent bg-white p-5 shadow-none";
    const headingClass = "text-lg font-extrabold text-[var(--site-primary)]";
    const sectionByPart: Record<string, ReactNode> = {
      bloques: (
        <div className="space-y-4">
          {EXAMPLE_BLOCKS.map((block) => (
            <PortalBlockView key={block.id} block={block} ctx={blockCtx} galeria />
          ))}
        </div>
      ),
      compartir: (
        <section className={cardClass}>
          <h2 className={headingClass}>{text("mi-estadia", "compartir").title ?? "Compartir estadía"}</h2>
          <p className="mt-2 text-sm text-stone-600">
            Ejemplo: desde acá el titular comparte el acceso con sus acompañantes.
          </p>
        </section>
      ),
      llegada: (
        <LlegadaPart
          cardClass={cardClass}
          headingClass={headingClass}
          title={text("mi-estadia", "llegada").title ?? tt.comoLlegar}
          address="Av. Ejemplo 123, Chascomús"
          instructions="Ingresá por la recepción principal."
          mapHref="#"
          mapLabel={tt.verMapa}
        />
      ),
      wifi: (
        <WifiPart
          cardClass={cardClass}
          headingClass={headingClass}
          title={text("mi-estadia", "wifi").title ?? tt.wifi}
          ssidLabel={tt.redWifi}
          claveLabel={tt.claveWifi}
          ssid="HotelEjemplo"
          password="ejemplo123"
          copyLabel="Copiar clave"
          copiedLabel="¡Copiada!"
          emptyText={tt.wifiSoloEstadia}
        />
      ),
      cuenta: (
        <CuentaPart
          galeria
          cardClass={cardClass}
          headingClass={headingClass}
          title={text("mi-estadia", "cuenta").title ?? tt.consumos}
          emptyText={tt.sinConsumos}
          rows={[{ description: "Consumo de ejemplo", amountLabel: "$ 5.000" }]}
          totalLabel={tt.total}
          totalText="$ 200.000"
          pagadoLabel={tt.pagado}
          pagadoText="$ 60.000"
          saldoLabel={tt.saldo}
          saldoText="$ 140.000"
        />
      ),
      whatsapp: contact?.whatsapp ? (
        <WhatsappPart
          galeria
          href="#"
          label={text("mi-estadia", "whatsapp").buttonLabel ?? tt.escribirHotel}
        />
      ) : null,
    };
    body = (
      <>
        {visiblePart("hero") && (
          <MiEstadiaHeroPart
            title={
              text("mi-estadia", "hero").title ??
              (lang === "en" ? "Hello, Guest" : "Hola, Huésped")
            }
            subtitle="Habitación 101"
            image={heroFoto.src}
            photoPosition={heroFoto.objectPosition}
          />
        )}
        <div className="mx-auto w-full max-w-2xl space-y-4 px-4 pt-4 pb-6">
          {miParts
            .filter((p) => p.visible && p.id !== "hero")
            .map((p) => (
              <div
                key={p.id}
                data-guest-part={p.id}
                data-guest-screen="mi-estadia"
              >
                {sectionByPart[p.id]}
              </div>
            ))}
        </div>
      </>
    );
  }

  return (
    <div className={galeriaClass} style={themeStyle} onClickCapture={onClickCapture}>
      <div className="bg-[var(--site-text)] px-4 py-1 text-center text-xs">
        <a href="#" className="text-white underline hover:opacity-85">
          {lang === "en" ? "Withdrawal button" : "Botón de arrepentimiento"}
        </a>
      </div>
      <div className="flex items-center justify-end gap-1 border-b border-stone-200 bg-white px-4 py-1 text-[11px]">
        <span className="mr-1 text-stone-500">
          {lang === "en" ? "Preview language:" : "Idioma de la vista previa:"}
        </span>
        {(["es", "en"] as const).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={lang === l}
            onClick={() => setLang(l)}
            className={`min-h-8 rounded px-2 font-bold uppercase outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
              lang === l ? "bg-[var(--site-primary)] text-white" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
      <GuestGaleriaHeader
        key={`${screen}-${lang}`}
        hotelName={hotelName}
        lang={lang}
        homeHref="#"
        guestArea={screen === "mi-estadia"}
        hideLanguageSwitcher
      />
      {body}
      {footer}
    </div>
  );
}

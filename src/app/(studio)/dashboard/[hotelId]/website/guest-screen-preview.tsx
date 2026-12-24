"use client";

import {
  guestPartPhoto,
  guestPartText,
  guestScreensOf,
  resolveGuestParts,
  type GuestScreenId,
} from "@/lib/guest-screens";
import type { GuestPortalBlock } from "@/lib/guest-portal-layout";
import { PortalBlockView, type PortalBlockContext } from "@/components/guest-portal/portal-block-view";
import {
  BuscadorPart,
  CategoriaCardPart,
  CuentaPart,
  GuestHeroPart,
  LlegadaPart,
  MiEstadiaHeroPart,
  ResultadoPart,
  ResumenPart,
  WifiPart,
  WhatsappPart,
} from "@/components/guest-screens/parts";
import { ReservationForm } from "@/app/h/[slug]/reservar/reservation-form";
import { T } from "@/lib/translations";
import { asMixedStayRule } from "@/lib/stay-price";
import type { WebsiteContent } from "@/lib/website-model";
import { homeCoverPhoto } from "@/lib/website-model";

import "@/app/h/[slug]/guest-galeria.css";

/**
 * Vista previa de las pantallas del huésped en el editor (Etapa 2), con datos
 * de ejemplo y los MISMOS componentes que ve el huésped (partes compartidas,
 * ReservationForm y PortalBlockView). Nada envía, reserva ni paga: el
 * formulario está en modo preview y los botones de pago van deshabilitados.
 * Se actualiza al editar porque recibe el borrador vivo del editor.
 */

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

export function GuestScreenPreview({
  screen,
  content,
  hotelId,
  siteSlug,
  viewMode,
  selectedPart,
  onSelectPart,
}: {
  screen: GuestScreenId;
  content: WebsiteContent;
  hotelId: string;
  siteSlug: string;
  viewMode: "desktop" | "mobile";
  selectedPart: string | null;
  onSelectPart: (partId: string | null) => void;
}) {
  const t = T.es as unknown as Record<string, string>;
  const gs = guestScreensOf(content);
  const screens = gs?.screens;
  const text = (partId: string, targetScreen: GuestScreenId = screen) =>
    guestPartText(screens, targetScreen, partId, "es");
  const parts = resolveGuestParts(screen, screens?.[screen]);
  const visible = (id: string) => parts.find((p) => p.id === id)?.visible ?? true;
  const sel = (id: string) => ({
    selected: selectedPart === id,
    onSelect: () => onSelectPart(id),
  });

  const siteCover = homeCoverPhoto(content);
  const checkin = isoPlus(30);
  const checkout = isoPlus(32);
  const nights = 2;

  const exampleCategory = {
    id: "ejemplo",
    name: "Habitación ejemplo",
    base_price_cents: 10000000,
    extra_guest_cents: 2000000,
    weekend_price_cents: 12000000,
    weekend_extra_guest_cents: 2500000,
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

  const galeriaClass = `guest-galeria${gs?.options?.borders === "rectos" ? " guest-borders-rectos" : ""}`;

  let body: React.ReactNode = null;

  if (screen === "elegir") {
    const heroFoto = guestPartPhoto(screens, "elegir", "hero", siteCover);
    const exampleCards = [
      { name: "Habitación ejemplo", price: "$ 100.000", badge: "Hasta 4" },
      { name: "Suite ejemplo", price: "$ 180.000", badge: "Hasta 3" },
    ];
    body = (
      <>
        {visible("hero") && heroFoto.src && (
          <GuestHeroPart
            screen="elegir"
            title={text("hero", "elegir").title ?? T.es.heroElegir}
            image={heroFoto.src}
            photoPosition={heroFoto.objectPosition}
            {...sel("hero")}
          />
        )}
        <div className="mx-auto w-full max-w-6xl px-4 pb-6 sm:px-6 sm:pb-10">
          <div
            className={
              viewMode === "desktop"
                ? "lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8"
                : undefined
            }
          >
            <div className="min-w-0">
              {parts
                .filter((p) => p.visible && (p.id === "buscador" || p.id === "categorias"))
                .map((p) =>
                  p.id === "buscador" ? (
                    <BuscadorPart
                      key="buscador"
                      slug={siteSlug}
                      galeria
                      cardClass="guest-card "
                      heading={text("buscador", "elegir").title ?? `1 · ${T.es.elegirFechas}`}
                      ingresoLabel={T.es.ingreso}
                      salidaLabel={T.es.salida}
                      checkinValue={checkin}
                      checkoutValue={checkout}
                      submitLabel={text("buscador", "elegir").buttonLabel ?? T.es.consultar}
                      nightsLine={`${nights} ${T.es.noches}`}
                      preview
                      forceMobile={viewMode === "mobile"}
                      {...sel("buscador")}
                    />
                  ) : (
                    <div key="categorias" className="mt-6">
                      <h2 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
                        {text("categorias", "elegir").title ?? `2 · ${T.es.habitaciones}`}
                      </h2>
                      <div
                        className={
                          viewMode === "desktop"
                            ? "mt-3 grid gap-4 sm:grid-cols-2"
                            : "mt-3 grid gap-4"
                        }
                      >
                        {exampleCards.map((c) => (
                          <CategoriaCardPart
                            key={c.name}
                            galeria
                            cardClass="guest-card "
                            selected={selectedPart === "categorias"}
                            onSelect={() => onSelectPart("categorias")}
                            data={{
                              name: c.name,
                              photos: siteCover ? [siteCover] : [],
                              photoLabel: T.es.fotoDe,
                              captionLabel: T.es.fotosDelTipo,
                              galeriaBadge: c.badge,
                              freeCount: 2,
                              freeLabel: `2 ${T.es.libres}`,
                              unavailableLabel: T.es.sinDisponibilidad,
                              isFromPrice: false,
                              desdeLabel: T.es.desde,
                              fromPriceLabel: c.price,
                              perNightLabel: T.es.porNoche,
                              nightsLine: (
                                <p className="mt-2 border-t border-stone-100 pt-2 text-sm">
                                  {nights} {T.es.noches} ·{" "}
                                  <span className="font-semibold">
                                    {T.es.desde} {c.price}
                                  </span>
                                </p>
                              ),
                              href: "#",
                              selectLabel:
                                text("categorias", "elegir").buttonLabel ?? T.es.elegirAhora,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  ),
                )}
            </div>
            {/* El resumen solo existe en escritorio (en el celular real va oculto);
                las media queries responden al navegador, no al marco, así que
                en la vista celular no se dibuja aunque sea «lg». */}
            {visible("resumen") && viewMode === "desktop" && (
              <ResumenPart
                title={text("resumen", "elegir").title}
                name="Habitación ejemplo"
                datesLine={`${checkin} → ${checkout} · ${nights} ${T.es.noches}`}
                totalLabel={T.es.total}
                totalText={`${T.es.desde} $ 200.000`}
                {...sel("resumen")}
              />
            )}
          </div>
        </div>
      </>
    );
  } else if (screen === "datos" || screen === "pago") {
    body = (
      <div className="mx-auto w-full max-w-3xl px-6 py-10">
        <div className="guest-card mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold tracking-wide text-stone-500 uppercase">
            {screen === "datos"
              ? (text("formulario", "datos").title ?? `3 · ${T.es.tusDatos}`)
              : (text("acciones", "pago").title ?? "Pago")}
          </h2>
          <p className="mt-2 text-sm font-medium">{exampleCategory.name}</p>
          <ReservationForm
            slug={siteSlug}
            hotelId={hotelId}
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
              submitLabel:
                text("acciones", "pago").buttonLabel ?? text("formulario", "datos").buttonLabel,
              pagoResumenTitle: text("resumen", "pago").title,
              pagoOpcionesTitle: text("opciones", "pago").title,
              pagoAccionesTitle: text("acciones", "pago").title,
            }}
          />
        </div>
      </div>
    );
  } else if (screen === "confirmacion") {
    const heroFoto = guestPartPhoto(screens, "confirmacion", "hero", siteCover);
    body = (
      <>
        {visible("hero") && heroFoto.src && (
          <GuestHeroPart
            screen="confirmacion"
            title={text("hero", "confirmacion").title ?? T.es.heroConfirmacion}
            image={heroFoto.src}
            photoPosition={heroFoto.objectPosition}
            {...sel("hero")}
          />
        )}
        <div className="mx-auto w-full max-w-6xl px-4 pb-6 sm:px-6 sm:pb-10">
          {visible("resultado") && (
            <ResultadoPart
              galeria
              title={text("resultado", "confirmacion").title ?? T.es.solicitudEnviada}
              codeLabel={T.es.numeroSolicitud}
              code="RG-000000"
              pendingText={T.es.pendienteConfirmacion}
              totalLabel={T.es.total}
              totalText="$ 200.000"
              pagasAhoraLabel={T.es.pagasAhora}
              pagasAhoraText="$ 60.000"
              restoLabel={T.es.restoEnHotel}
              restoText="$ 140.000"
              slug={siteSlug}
              payCode="RG-000000"
              payLabel={T.es.pagarOnline}
              {...sel("resultado")}
            />
          )}
        </div>
      </>
    );
  } else {
    const heroFoto = guestPartPhoto(screens, "mi-estadia", "hero", siteCover);
    const blockCtx: PortalBlockContext = {
      lang: "es",
      slug: siteSlug,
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
    const sectionByPart: Record<string, React.ReactNode> = {
      bloques: (
        <div className="space-y-4">
          {EXAMPLE_BLOCKS.map((block) => (
            <PortalBlockView key={block.id} block={block} ctx={blockCtx} galeria />
          ))}
        </div>
      ),
      compartir: (
        <section className={cardClass}>
          <h2 className={headingClass}>{text("compartir").title ?? "Compartir estadía"}</h2>
          <p className="mt-2 text-sm text-stone-600">
            Ejemplo: desde acá el titular comparte el acceso con sus acompañantes.
          </p>
        </section>
      ),
      llegada: (
        <LlegadaPart
          cardClass={cardClass}
          headingClass={headingClass}
          title={text("llegada").title ?? T.es.comoLlegar}
          address="Av. Ejemplo 123, Chascomús"
          instructions="Ingresá por la recepción principal."
          mapHref="#"
          mapLabel={T.es.verMapa}
          {...sel("llegada")}
        />
      ),
      wifi: (
        <WifiPart
          cardClass={cardClass}
          headingClass={headingClass}
          title={text("wifi").title ?? T.es.wifi}
          ssidLabel={T.es.redWifi}
          claveLabel={T.es.claveWifi}
          ssid="HotelEjemplo"
          password="ejemplo123"
          copyLabel="Copiar clave"
          copiedLabel="¡Copiada!"
          emptyText={T.es.wifiSoloEstadia}
          {...sel("wifi")}
        />
      ),
      cuenta: (
        <CuentaPart
          galeria
          cardClass={cardClass}
          headingClass={headingClass}
          title={text("cuenta").title ?? T.es.consumos}
          emptyText={T.es.sinConsumos}
          rows={[{ description: "Consumo de ejemplo", amountLabel: "$ 5.000" }]}
          totalLabel={T.es.total}
          totalText="$ 200.000"
          pagadoLabel={T.es.pagado}
          pagadoText="$ 60.000"
          saldoLabel={T.es.saldo}
          saldoText="$ 140.000"
          {...sel("cuenta")}
        />
      ),
      whatsapp: (
        <WhatsappPart
          galeria
          href="#"
          label={text("whatsapp").buttonLabel ?? T.es.escribirHotel}
          {...sel("whatsapp")}
        />
      ),
    };
    body = (
      <>
        {visible("hero") && (
          <MiEstadiaHeroPart
            title={text("hero").title ?? "Hola, Huésped"}
            subtitle="Habitación 101"
            image={heroFoto.src}
            photoPosition={heroFoto.objectPosition}
            {...sel("hero")}
          />
        )}
        <div className="mx-auto w-full max-w-2xl space-y-4 px-4 pt-4 pb-6">
          {parts
            .filter((p) => p.visible && p.id !== "hero")
            .map((p) => (
              <div
                key={p.id}
                onClick={() => onSelectPart(p.id)}
                data-selected={selectedPart === p.id || undefined}
                className={selectedPart === p.id ? "outline-2 outline-offset-2 outline-fuchsia-500" : undefined}
              >
                {sectionByPart[p.id]}
              </div>
            ))}
        </div>
      </>
    );
  }

  const framed = (
    <div className={galeriaClass} style={themeStyle}>
      {body}
    </div>
  );

  if (viewMode === "mobile") {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto py-2">
        <p className="mb-2 text-[11px] text-stone-500">Vista celular (ejemplo, sin enviar nada)</p>
        <div className="w-[390px] max-w-full overflow-hidden rounded-[2rem] border-[10px] border-stone-900 bg-white shadow-2xl">
          {framed}
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-stone-200/60 py-2">
      <p className="mb-2 text-center text-[11px] text-stone-500">
        Vista de computadora (ejemplo, sin enviar nada)
      </p>
      {framed}
    </div>
  );
}

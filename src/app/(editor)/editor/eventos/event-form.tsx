"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { AgendaFileUpload } from "@/components/agenda/agenda-file-upload";
import { EventPreviewCard } from "@/components/agenda/event-preview-card";
import { LocationMapButton } from "@/components/agenda/location-map";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";

const inputClass =
  "mt-1 block min-h-[var(--ed-control-h,44px)] w-full rounded-[var(--ed-radius-btn,12px)] border border-[var(--ed-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--ed-ink,#1C2624)] outline-none focus:border-[var(--ed-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm";
import { AGENDA_CATEGORIES } from "@/lib/agenda/display";
import {
  autosaveLabel,
  createAutosave,
  type Autosave,
  type AutosaveStatus,
  type SaveOutcome,
} from "@/lib/autosave";

export type EventFormInitial = {
  title: string;
  summary: string;
  description: string;
  category: string;
  venueName: string;
  address: string;
  latitude: string;
  longitude: string;
  isFree: boolean;
  priceText: string;
  ticketUrl: string;
  social: Record<string, string>;
  videoUrl: string;
  contactName: string;
  contactWhatsapp: string;
  contactPhone: string;
  contactEmail: string;
  showWhatsapp: boolean;
  showPhone: boolean;
  showEmail: boolean;
  titleEn: string;
  summaryEn: string;
  descriptionEn: string;
};

const SOCIAL_FIELDS = [
  { name: "instagram", label: "Instagram" },
  { name: "facebook", label: "Facebook" },
  { name: "tiktok", label: "TikTok" },
  { name: "youtube", label: "YouTube" },
  { name: "spotify", label: "Spotify" },
  { name: "web", label: "Web" },
  { name: "whatsapp", label: "WhatsApp" },
] as const;

/** Todos los campos del evento van al formulario principal, aunque estén en secciones distintas. */
const MAIN_FORM = "event-main";

function Section({
  title,
  description,
  defaultOpen = false,
  children,
  mobileId,
  mobileActive,
  onBack,
  mobileFooter,
}: {
  title: string;
  description?: string;
  defaultOpen?: boolean;
  children: ReactNode;
  /** Etapa 26: en celular cada sección es pantalla propia; el resto queda montado pero oculto. */
  mobileId?: string;
  mobileActive?: string | null;
  onBack?: () => void;
  mobileFooter?: ReactNode;
}) {
  const [openState, setOpenState] = useState(defaultOpen);
  const forcedOpen = mobileActive ? mobileActive === mobileId : null;
  const isOpen = forcedOpen ?? openState;
  const hiddenOnMobile = mobileActive !== null && mobileActive !== undefined && mobileActive !== mobileId;
  return (
    <details
      open={isOpen}
      onToggle={(e) => setOpenState(e.currentTarget.open)}
      className={`group rounded-[var(--ed-radius-card,18px)] border border-[var(--ed-line,#E4E4DF)] bg-[var(--ed-surface,#FFFFFF)] shadow-sm ${hiddenOnMobile ? "hidden lg:block" : ""}`}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
        <span>
          <span className="block text-sm font-bold text-[var(--ed-ink,#1C2624)]">{title}</span>
          {description && <span className="block text-xs text-[var(--ed-muted,#5C6663)]">{description}</span>}
        </span>
        <span className="text-stone-400 transition-transform group-open:rotate-90" aria-hidden="true">
          ›
        </span>
      </summary>
      <div className="space-y-4 border-t border-[var(--ed-line,#E4E4DF)] p-4">
        {onBack && (
          <div className="-mx-4 -mt-4 mb-1 flex items-center gap-3 border-b border-[var(--ed-line,#E4E4DF)] bg-white px-4 py-3 lg:hidden">
            <button
              type="button"
              aria-label="Volver a las secciones"
              onClick={onBack}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--ed-radius-btn,12px)] border border-[var(--ed-line,#E4E4DF)] bg-white text-lg font-bold"
            >
              ‹
            </button>
            <span className="ed-display truncate text-lg font-extrabold text-[var(--ed-ink,#1C2624)]">{title}</span>
          </div>
        )}
        {children}
        {mobileFooter && (
          <div className="sticky bottom-0 -mx-4 border-t border-[var(--ed-line,#E4E4DF)] bg-white p-3 lg:hidden">
            {mobileFooter}
          </div>
        )}
      </div>
    </details>
  );
}

/**
 * Estudio de un evento del portal de Agenda (D-197, H23), con el formato del
 * editor del sitio: barra superior con volver, título y estado, guardado,
 * vista previa y acción principal; formulario por secciones plegables y, a la
 * derecha, la tarjeta del huésped en vivo con lo que falta para enviar.
 *
 * Borrador y rechazado se guardan solos (sin geocodificar). Publicado se
 * guarda con «Guardar cambios», porque en un evento privado un cambio central
 * lo vuelve a revisión. Fechas, fotos y kiosco tienen sus propios
 * formularios: antes de enviarlos se guarda lo pendiente.
 */
export function EventStudio({
  eventId,
  statusLabel,
  statusTone,
  kind,
  editable,
  autosaveOn,
  primaryLabel,
  initial,
  occurrenceCount,
  imageCount,
  firstImageUrl,
  nextDateText,
  saveAction,
  autosaveAction,
  submitAction,
  notices,
  datesSlot,
  photosSlot,
  kioskSlot,
  footerSlot,
}: {
  eventId: string;
  statusLabel: string;
  statusTone: BadgeTone;
  kind: string;
  editable: boolean;
  autosaveOn: boolean;
  /** «Enviar a revisión» / «Publicar» para borradores; null si no se envía. */
  primaryLabel: string | null;
  initial: EventFormInitial;
  occurrenceCount: number;
  imageCount: number;
  firstImageUrl: string | null;
  nextDateText: string | null;
  saveAction: (formData: FormData) => Promise<void>;
  autosaveAction: (formData: FormData) => Promise<SaveOutcome>;
  submitAction: (formData: FormData) => Promise<void>;
  notices?: ReactNode;
  datesSlot?: ReactNode;
  photosSlot?: ReactNode;
  kioskSlot?: ReactNode;
  footerSlot?: ReactNode;
}) {
  const [title, setTitle] = useState(initial.title);
  const [summary, setSummary] = useState(initial.summary);
  const [description, setDescription] = useState(initial.description);
  const [venueName, setVenueName] = useState(initial.venueName);
  const [isFree, setIsFree] = useState(initial.isFree);
  const [priceText, setPriceText] = useState(initial.priceText);
  const [address, setAddress] = useState(initial.address);
  const [videoUrl, setVideoUrl] = useState(initial.videoUrl);
  const [showPreview, setShowPreview] = useState(true);
  // Etapa 26: en celular, índice de secciones o una sección a pantalla propia
  // (todo sigue montado: el autosave captura el formulario completo).
  const [mobileSection, setMobileSection] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [changeTick, setChangeTick] = useState(0);
  const [submitError, setSubmitError] = useState("");

  const formRef = useRef<HTMLFormElement>(null);
  const submitFormRef = useRef<HTMLFormElement>(null);
  const previewRef = useRef<HTMLElement>(null);

  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>({ kind: "idle" });
  const [nowTick, setNowTick] = useState(() => Date.now());
  const autosaveRef = useRef<Autosave<FormData> | null>(null);

  useEffect(() => {
    if (!autosaveOn) return;
    const autosave = createAutosave<FormData>({
      save: (content) => autosaveAction(content),
      onStatus: (status) => {
        setSaveStatus(status);
        setNowTick(Date.now());
      },
    });
    autosaveRef.current = autosave;
    return () => {
      // Al irse a otra pantalla del portal, lo pendiente se guarda igual.
      if (autosave.hasUnsaved()) void autosave.flush().catch(() => undefined);
      autosave.dispose();
      autosaveRef.current = null;
    };
  }, [autosaveOn, autosaveAction]);

  // Después de cada cambio (y de que React aplique el estado), se avisa con el formulario completo.
  useEffect(() => {
    if (changeTick === 0 || !formRef.current) return;
    if (autosaveOn) autosaveRef.current?.notify(new FormData(formRef.current));
  }, [changeTick, autosaveOn]);

  useEffect(() => {
    if (saveStatus.kind !== "saved") return;
    const id = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [saveStatus]);

  // Aviso al cerrar o recargar, y al tocar un enlace del portal con cambios que no se guardan solos.
  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!(autosaveOn ? autosaveRef.current?.hasUnsaved() : dirty)) return;
      event.preventDefault();
      event.returnValue = "";
    }
    function onLinkClick(event: MouseEvent) {
      if (autosaveOn || !dirty) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || link.getAttribute("target") === "_blank") return;
      if (!window.confirm("Hay cambios sin guardar. ¿Salir igual?")) event.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onLinkClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onLinkClick, true);
    };
  }, [autosaveOn, dirty]);

  function onFieldChange(event: React.FormEvent<HTMLDivElement>) {
    const target = event.target as HTMLInputElement;
    if (target.form?.id !== MAIN_FORM) return;
    if (!autosaveOn) setDirty(true);
    setChangeTick((n) => n + 1);
  }

  /** Fechas, fotos y kiosco envían su propio formulario: primero se guarda lo pendiente. */
  async function onOtherFormSubmit(event: React.FormEvent<HTMLDivElement>) {
    const form = event.target as HTMLFormElement;
    if (form.id === MAIN_FORM || !autosaveOn) return;
    const autosave = autosaveRef.current;
    if (!autosave?.hasUnsaved()) return;
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    await autosave.flush().catch(() => undefined);
    form.requestSubmit(submitter ?? undefined);
  }

  const missing = [
    title.trim().length < 2 && "Título",
    summary.trim().length < 2 && "Resumen corto",
    description.trim().length < 2 && "Descripción completa",
    venueName.trim().length < 2 && "Lugar",
    occurrenceCount === 0 && "Al menos una fecha",
  ].filter(Boolean) as string[];

  async function sendForReview() {
    setSubmitError("");
    const autosave = autosaveRef.current;
    if (autosave) {
      await autosave.flush().catch(() => undefined);
      if (autosave.hasUnsaved()) {
        setSubmitError("No se pudieron guardar los últimos cambios. Revisá la conexión y probá de nuevo.");
        return;
      }
    }
    submitFormRef.current?.requestSubmit();
  }

  function togglePreview() {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setMobileSection("previa");
      return;
    }
    if (window.matchMedia("(min-width: 1280px)").matches) {
      setShowPreview((v) => !v);
    } else {
      previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const closeMobileSection = () => setMobileSection(null);
  const mobileFooter = autosaveOn ? (
    <button
      type="button"
      onClick={closeMobileSection}
      className="min-h-[var(--ed-primary-h,56px)] w-full rounded-[var(--ed-radius-btn-lg,16px)] bg-[var(--ed-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm"
    >
      Listo
    </button>
  ) : (
    <button
      type="submit"
      form={MAIN_FORM}
      className="min-h-[var(--ed-primary-h,56px)] w-full rounded-[var(--ed-radius-btn-lg,16px)] bg-[var(--ed-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm"
    >
      Guardar cambios
    </button>
  );
  const infoDone = title.trim().length >= 2 && summary.trim().length >= 2 && description.trim().length >= 2;
  const fechaDone = venueName.trim().length >= 2 && occurrenceCount > 0;
  const mobileIndexItems: Array<{
    id: string;
    title: string;
    description: string;
    pill?: string;
  }> = [
    {
      id: "informacion",
      title: "Información",
      description: "Título, resumen, descripción y categoría",
      pill: infoDone ? "Listo" : "Falta",
    },
    {
      id: "fecha",
      title: "Fecha y lugar",
      description: occurrenceCount > 0 ? `${occurrenceCount} fechas` : "Todavía no hay fechas",
      pill: fechaDone ? "Listo" : "Falta",
    },
    {
      id: "precio",
      title: "Precio y entradas",
      description: isFree ? "Gratis" : priceText.trim() ? priceText.trim() : "Sin precio",
    },
    { id: "fotos", title: "Fotos y video", description: `${imageCount} de 6 fotos` },
    { id: "contacto", title: "Contacto y redes", description: "Solo se muestra lo que tildás" },
    { id: "ingles", title: "Inglés", description: "Opcional" },
    { id: "pantalla", title: "Pantalla de los hoteles", description: "Diseño de la pantalla de los hoteles" },
    { id: "previa", title: "Vista previa", description: "Así se ve la tarjeta" },
  ];

  const saveText = autosaveOn
    ? autosaveLabel(saveStatus, nowTick)
    : dirty
      ? "Cambios sin guardar"
      : "Sin cambios";
  const saveBad = saveStatus.kind === "offline" || saveStatus.kind === "error";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Barra superior del estudio */}
      <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-3 py-2">
        <Link
          href="/editor/eventos"
          className="rounded-lg px-2 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100"
        >
          ← Mis eventos
        </Link>
        <span className="flex min-w-0 items-center gap-2 border-l border-stone-200 pl-3">
          <span className="max-w-[260px] truncate text-sm font-semibold text-stone-800">
            {title.trim() || "Evento sin título"}
          </span>
          <Badge tone={statusTone}>{statusLabel}</Badge>
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {editable && (
            <span
              role="status"
              aria-live="polite"
              data-testid="save-status"
              className={`max-w-[240px] truncate text-[11px] ${saveBad ? "text-red-700" : "text-stone-500"}`}
            >
              {saveText}
            </span>
          )}
          <button
            type="button"
            onClick={togglePreview}
            aria-pressed={showPreview}
            className="h-8 rounded-lg border border-stone-300 px-3 text-xs font-medium text-stone-700 hover:bg-stone-100"
          >
            Vista previa
          </button>
          {editable && !autosaveOn && (
            <button
              type="submit"
              form={MAIN_FORM}
              className="h-8 rounded-lg bg-[var(--ed-accent,#134E48)] px-3 text-xs font-medium text-white hover:bg-brand-700"
            >
              Guardar cambios
            </button>
          )}
          {primaryLabel && (
            <button
              type="button"
              onClick={sendForReview}
              disabled={missing.length > 0}
              title={missing.length > 0 ? `Falta: ${missing.join(", ")}` : undefined}
              className="h-8 rounded-lg bg-[var(--ed-accent,#134E48)] px-3 text-xs font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {primaryLabel}
            </button>
          )}
        </div>
      </div>

      <form ref={submitFormRef} action={submitAction} className="hidden">
        <input type="hidden" name="eventId" value={eventId} />
      </form>
      <form
        id={MAIN_FORM}
        ref={formRef}
        action={autosaveOn ? undefined : saveAction}
        onSubmit={(event) => {
          if (!autosaveOn) {
            setDirty(false);
            return;
          }
          event.preventDefault();
          void autosaveRef.current?.flush();
        }}
        className="hidden"
      >
        <input type="hidden" name="eventId" value={eventId} />
        <input type="hidden" name="initialAddress" value={initial.address} />
        <input type="hidden" name="initialLatitude" value={initial.latitude} />
        <input type="hidden" name="initialLongitude" value={initial.longitude} />
        {/* Las coordenadas guardadas viajan ocultas; la ubicación se trabaja desde el mapa. */}
        <input type="hidden" name="latitude" value={initial.latitude} />
        <input type="hidden" name="longitude" value={initial.longitude} />
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={`mx-auto grid w-full max-w-6xl gap-6 px-4 py-6 sm:px-6 ${
            showPreview ? "xl:grid-cols-[minmax(0,1fr)_320px]" : ""
          }`}
        >
          <div className="min-w-0 space-y-4" onChange={onFieldChange} onSubmitCapture={onOtherFormSubmit}>
            {notices}
            {submitError && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                {submitError}
              </p>
            )}

            {editable ? (
              <>
                {mobileSection === null && (
                  <div className="space-y-2 lg:hidden">
                    {mobileIndexItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setMobileSection(item.id)}
                        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[var(--ed-radius-card,18px)] border border-[var(--ed-line,#E4E4DF)] bg-[var(--ed-surface,#FFFFFF)] p-4 text-left shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                      >
                        <span>
                          <span className="block font-bold text-[var(--ed-ink,#1C2624)]">{item.title}</span>
                          <span className="block text-[13px] text-[var(--ed-muted,#5C6663)]">{item.description}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {item.pill && (
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                                item.pill === "Listo"
                                  ? "bg-[var(--ed-accent-soft,#E7EFED)] text-[var(--ed-accent,#134E48)]"
                                  : "bg-amber-100 text-amber-900"
                              }`}
                            >
                              {item.pill}
                            </span>
                          )}
                          <span aria-hidden="true" className="text-[var(--ed-muted,#5C6663)]">
                            ›
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className={`${mobileSection === null ? "hidden lg:block" : ""} space-y-4`}>
                <Section title="Información" description="Título, resumen y descripción." defaultOpen mobileId="informacion" mobileActive={mobileSection} onBack={closeMobileSection} mobileFooter={mobileFooter}>
                  <Field label="Título">
                    <input
                      name="title"
                      form={MAIN_FORM}
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className={inputClass}
                      placeholder="Fiesta de la patria"
                    />
                  </Field>
                  <Field label="Resumen corto" help="Una o dos líneas para la tarjeta.">
                    <input
                      name="summary"
                      form={MAIN_FORM}
                      value={summary}
                      onChange={(e) => setSummary(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Descripción completa">
                    <textarea
                      name="description"
                      form={MAIN_FORM}
                      rows={6}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Categoría">
                    <select
                      name="category"
                      form={MAIN_FORM}
                      defaultValue={initial.category}
                      className={inputClass}
                    >
                      {AGENDA_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </Section>

                <Section title="Fecha y lugar" description="Dónde y cuándo." defaultOpen mobileId="fecha" mobileActive={mobileSection} onBack={closeMobileSection} mobileFooter={mobileFooter}>
                  <Field label="Lugar">
                    <input
                      name="venueName"
                      form={MAIN_FORM}
                      value={venueName}
                      onChange={(e) => setVenueName(e.target.value)}
                      className={inputClass}
                      placeholder="Plaza principal"
                    />
                  </Field>
                  <Field
                    label="Dirección"
                    help="Se muestra tal cual; con el botón abrís el mapa para verificar el lugar. La ubicación exacta se calcula al enviar o guardar."
                  >
                    <div className="flex flex-wrap gap-2">
                      <input
                        name="address"
                        form={MAIN_FORM}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className={`${inputClass} min-w-0 flex-1`}
                        placeholder="Calle y número"
                      />
                      <LocationMapButton label="Ver en el mapa" venueName={venueName} address={address} />
                    </div>
                  </Field>
                  {datesSlot}
                </Section>

                <Section title="Precio y entradas" mobileId="precio" mobileActive={mobileSection} onBack={closeMobileSection} mobileFooter={mobileFooter}>
                  <label className="flex items-center gap-2 text-sm font-medium text-stone-900">
                    <input
                      type="checkbox"
                      name="isFree"
                      form={MAIN_FORM}
                      checked={isFree}
                      onChange={(e) => setIsFree(e.target.checked)}
                      className="h-4 w-4 accent-brand-800"
                    />
                    Es gratis
                  </label>
                  {!isFree && (
                    <Field label="Precio (texto libre)" help="Ej.: $ 2.000 · Menores gratis">
                      <input
                        name="priceText"
                        form={MAIN_FORM}
                        value={priceText}
                        onChange={(e) => setPriceText(e.target.value)}
                        className={inputClass}
                        placeholder="Precio de la entrada"
                      />
                    </Field>
                  )}
                  <Field label="Link de entradas (opcional)">
                    <input
                      name="ticketUrl"
                      form={MAIN_FORM}
                      defaultValue={initial.ticketUrl}
                      className={inputClass}
                      placeholder="https://…"
                    />
                  </Field>
                </Section>

                <Section title="Fotos y video" description="La primera foto es la de la tarjeta." mobileId="fotos" mobileActive={mobileSection} onBack={closeMobileSection} mobileFooter={mobileFooter}>
                  {photosSlot}
                  <div className="space-y-3 border-t border-stone-100 pt-4">
                    <p className="text-xs text-stone-500">
                      El video se muestra en el detalle con un botón de reproducción (sin autoplay con
                      sonido). Acepta YouTube, Vimeo o un archivo mp4/webm de hasta 20 MB.
                    </p>
                    <Field label="Link de YouTube / Vimeo">
                      <input
                        name="videoUrl"
                        form={MAIN_FORM}
                        value={videoUrl}
                        onChange={(e) => setVideoUrl(e.target.value)}
                        className={inputClass}
                        placeholder="https://www.youtube.com/watch?v=…"
                      />
                    </Field>
                    <AgendaFileUpload
                      fieldName="videoPathIgnored"
                      label="…o subir un archivo de video (mp4/webm, máx. 20 MB)"
                      accept="video/mp4,video/webm"
                      kind="video"
                      onChange={(_path, url) => {
                        setVideoUrl(url);
                        if (!autosaveOn) setDirty(true);
                        setChangeTick((n) => n + 1);
                      }}
                    />
                  </div>
                </Section>

                <Section title="Contacto y redes" description="Solo se muestra al público lo que tildás." mobileId="contacto" mobileActive={mobileSection} onBack={closeMobileSection} mobileFooter={mobileFooter}>
                  <p className="text-xs text-stone-500">Ojo: un email visible puede recibir spam.</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Nombre de contacto">
                      <input
                        name="contactName"
                        form={MAIN_FORM}
                        defaultValue={initial.contactName}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Email">
                      <input
                        name="contactEmail"
                        form={MAIN_FORM}
                        type="email"
                        defaultValue={initial.contactEmail}
                        className={inputClass}
                        placeholder="eventos@example.com"
                      />
                      <label className="mt-1 flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          name="showEmail"
                          form={MAIN_FORM}
                          defaultChecked={initial.showEmail}
                          className="h-4 w-4 accent-brand-800"
                        />
                        Mostrar al público
                      </label>
                    </Field>
                    <Field label="WhatsApp (solo números)">
                      <input
                        name="contactWhatsapp"
                        form={MAIN_FORM}
                        inputMode="tel"
                        defaultValue={initial.contactWhatsapp}
                        className={inputClass}
                        placeholder="2215551234"
                      />
                      <label className="mt-1 flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          name="showWhatsapp"
                          form={MAIN_FORM}
                          defaultChecked={initial.showWhatsapp}
                          className="h-4 w-4 accent-brand-800"
                        />
                        Mostrar al público
                      </label>
                    </Field>
                    <Field label="Teléfono">
                      <input
                        name="contactPhone"
                        form={MAIN_FORM}
                        inputMode="tel"
                        defaultValue={initial.contactPhone}
                        className={inputClass}
                      />
                      <label className="mt-1 flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          name="showPhone"
                          form={MAIN_FORM}
                          defaultChecked={initial.showPhone}
                          className="h-4 w-4 accent-brand-800"
                        />
                        Mostrar al público
                      </label>
                    </Field>
                  </div>
                  <div className="grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
                    {SOCIAL_FIELDS.map((f) => (
                      <Field key={f.name} label={f.label}>
                        <input
                          name={`social_${f.name}`}
                          form={MAIN_FORM}
                          defaultValue={initial.social[f.name] ?? ""}
                          className={inputClass}
                          placeholder="https://…"
                        />
                      </Field>
                    ))}
                  </div>
                  <div className="space-y-3 border-t border-stone-100 pt-4">
                    <p className="text-xs font-medium text-stone-700">Otros enlaces (hasta 3)</p>
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="grid gap-3 sm:grid-cols-[180px_1fr]">
                        <Field label={`Otro enlace ${n}: título`}>
                          <input
                            name={`social_other_${n}_label`}
                            form={MAIN_FORM}
                            defaultValue={initial.social[`other_${n}_label`] ?? ""}
                            className={inputClass}
                            placeholder="Ej.: Prensa"
                          />
                        </Field>
                        <Field label={`Otro enlace ${n}: URL`}>
                          <input
                            name={`social_other_${n}`}
                            form={MAIN_FORM}
                            defaultValue={initial.social[`other_${n}`] ?? ""}
                            className={inputClass}
                            placeholder="https://…"
                          />
                        </Field>
                      </div>
                    ))}
                  </div>
                </Section>

                <Section
                  title="Inglés"
                  description="Textos en inglés opcionales."
                  mobileId="ingles"
                  mobileActive={mobileSection}
                  onBack={closeMobileSection}
                  mobileFooter={mobileFooter}
                >
                  <p className="text-xs text-stone-500">Si quedan vacíos, la web muestra la versión en español.</p>
                  <Field label="Título (EN)">
                    <input name="titleEn" form={MAIN_FORM} defaultValue={initial.titleEn} className={inputClass} />
                  </Field>
                  <Field label="Resumen (EN)">
                    <input
                      name="summaryEn"
                      form={MAIN_FORM}
                      defaultValue={initial.summaryEn}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Descripción (EN)">
                    <textarea
                      name="descriptionEn"
                      form={MAIN_FORM}
                      rows={4}
                      defaultValue={initial.descriptionEn}
                      className={inputClass}
                    />
                  </Field>
                </Section>

                <Section
                  title="Pantalla de los hoteles"
                  description="Cómo se ve en las pantallas de los hoteles."
                  mobileId="pantalla"
                  mobileActive={mobileSection}
                  onBack={closeMobileSection}
                >
                  {kioskSlot}
                </Section>

                {!autosaveOn && kind === "private" && (
                  <p className="text-xs text-stone-500">
                    Ojo: en un evento publicado, guardar cambios de título, resumen, descripción,
                    categoría, lugar o dirección lo vuelve a revisión. Las fotos, las redes y el link de
                    entradas no.
                  </p>
                )}
                </div>
              </>
            ) : null}

            {footerSlot}
          </div>

          <aside
            ref={previewRef}
            aria-label="Vista previa"
            className={`space-y-3 xl:sticky xl:top-0 xl:self-start ${
              mobileSection === "previa"
                ? "fixed inset-0 z-50 overflow-y-auto bg-[var(--ed-bg,#F7F7F5)] p-4 lg:static lg:overflow-visible lg:bg-transparent lg:p-0"
                : "hidden lg:block"
            } ${showPreview ? "" : "xl:hidden"}`}
          >
            <div className="flex items-center gap-3 lg:hidden">
              <button
                type="button"
                aria-label="Volver a las secciones"
                onClick={closeMobileSection}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--ed-radius-btn,12px)] border border-[var(--ed-line,#E4E4DF)] bg-white text-lg font-bold"
              >
                ‹
              </button>
              <h2 className="ed-display text-xl font-extrabold text-[var(--ed-ink,#1C2624)]">Vista previa</h2>
            </div>
            <h2 className="hidden text-sm font-semibold text-stone-900 lg:block">Vista previa</h2>
            <p className="text-xs text-stone-500">Así se ve la tarjeta en la agenda del huésped.</p>
            <EventPreviewCard
              title={title}
              imageUrl={firstImageUrl}
              nextDateText={nextDateText}
              venueName={venueName}
              isFree={isFree}
              priceText={isFree ? null : priceText}
              footer={
                <LocationMapButton
                  label="Ver ubicación"
                  venueName={venueName}
                  address={address}
                  latitude={initial.latitude ? Number(initial.latitude) : null}
                  longitude={initial.longitude ? Number(initial.longitude) : null}
                />
              }
            />
            {primaryLabel && (
              <div className="rounded-xl border border-stone-200 bg-white p-4 text-sm" data-testid="event-checklist">
                <p className="font-medium text-stone-900">
                  {missing.length === 0 ? `Listo para ${primaryLabel.toLowerCase()}` : "Falta para enviar"}
                </p>
                <ul className="mt-2 space-y-1 text-xs">
                  {[
                    ["Título", title.trim().length >= 2],
                    ["Resumen corto", summary.trim().length >= 2],
                    ["Descripción completa", description.trim().length >= 2],
                    ["Lugar", venueName.trim().length >= 2],
                    ["Al menos una fecha", occurrenceCount > 0],
                  ].map(([label, ok]) => (
                    <li key={label as string} className={ok ? "text-emerald-700" : "text-stone-600"}>
                      {ok ? "✓" : "○"} {label}
                    </li>
                  ))}
                  <li className={imageCount > 0 ? "text-emerald-700" : "text-stone-500"}>
                    {imageCount > 0 ? "✓" : "○"} Foto (recomendada)
                  </li>
                </ul>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

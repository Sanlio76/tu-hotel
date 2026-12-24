import {
  legalDataComplete,
  type LegalData,
  type PrivacySection,
} from "./legal-privacy-template";

/**
 * Términos y condiciones del hotel (página /terminos): secciones fijas del
 * sistema (datos del hotel, reserva y pago con la configuración cargada) más
 * los textos que el hotel carga en Configuración (cancelación, menores,
 * mascotas y normas). Lo que falta no se inventa ni se muestra: cada apartado
 * del hotel solo aparece si tiene texto (en el idioma pedido o, si falta, en
 * el otro).
 */

export type LegalTermsTexts = {
  cancellationEs?: string;
  cancellationEn?: string;
  minorsEs?: string;
  minorsEn?: string;
  petsEs?: string;
  petsEn?: string;
  rulesEs?: string;
  rulesEn?: string;
};

function textOf(settings: Record<string, unknown> | null | undefined, key: string): string | undefined {
  const v = settings?.[key];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function legalTermsTexts(
  settings: Record<string, unknown> | null | undefined,
): LegalTermsTexts {
  return {
    cancellationEs: textOf(settings, "terms_cancellation_es"),
    cancellationEn: textOf(settings, "terms_cancellation_en"),
    minorsEs: textOf(settings, "terms_minors_es"),
    minorsEn: textOf(settings, "terms_minors_en"),
    petsEs: textOf(settings, "terms_pets_es"),
    petsEn: textOf(settings, "terms_pets_en"),
    rulesEs: textOf(settings, "terms_rules_es"),
    rulesEn: textOf(settings, "terms_rules_en"),
  };
}

/**
 * Mínimo para publicar/enlazar los términos: datos legales completos y la
 * política de cancelación cargada (en algún idioma).
 */
export function legalTermsComplete(
  settings: Record<string, unknown> | null | undefined,
  legal: Partial<LegalData> | null | undefined,
): boolean {
  if (!legalDataComplete(legal)) return false;
  const texts = legalTermsTexts(settings);
  return Boolean(texts.cancellationEs || texts.cancellationEn);
}

export type LegalTermsOptions = {
  /** Porcentaje de seña configurado (1-99); sin configurar no se muestra párrafo de seña. */
  depositPercent?: number | null;
  /** Mínimo de seña ya formateado (p. ej. «$ 10.000»), si aplica. */
  depositMinLabel?: string | null;
  checkinTime?: string | null;
  checkoutTime?: string | null;
  texts: LegalTermsTexts;
};

function hotelText(
  lang: "es" | "en",
  es: string | undefined,
  en: string | undefined,
): string | null {
  return lang === "en" ? (en ?? es ?? null) : (es ?? en ?? null);
}

export function termsSections(
  lang: "es" | "en",
  data: LegalData,
  opts: LegalTermsOptions,
): PrivacySection[] {
  const { texts } = opts;
  const depositPct =
    typeof opts.depositPercent === "number" && opts.depositPercent >= 1 && opts.depositPercent <= 99
      ? opts.depositPercent
      : null;
  const schedule = [
    opts.checkinTime
      ? lang === "en"
        ? `Check-in from ${opts.checkinTime}`
        : `Ingreso desde las ${opts.checkinTime}`
      : null,
    opts.checkoutTime
      ? lang === "en"
        ? `Check-out until ${opts.checkoutTime}`
        : `Salida hasta las ${opts.checkoutTime}`
      : null,
  ].filter(Boolean);

  const sections: PrivacySection[] = [
    lang === "en"
      ? {
          heading: "Hotel details",
          paragraphs: [
            `${data.name} · Tax ID (CUIT) ${data.cuit} · ${data.address}`,
            `Contact: ${data.email}`,
          ],
        }
      : {
          heading: "Datos del hotel",
          paragraphs: [
            `${data.name} · CUIT ${data.cuit} · ${data.address}`,
            `Contacto: ${data.email}`,
          ],
        },
    {
      heading: lang === "en" ? "Bookings and payment" : "Reservas y pago",
      paragraphs: [
        lang === "en"
          ? "A web booking starts as a request: it is held as pending until the hotel confirms it once the deposit or full payment is credited, or when you arrange it directly with the hotel. The hotel may not be able to confirm a request if the room is no longer available; in that case it will contact you."
          : "Al reservar por la web, tu solicitud queda pendiente hasta que el hotel la confirme al acreditarse la seña o el pago total, o al coordinarlo con vos. Es posible que el hotel no pueda confirmar una solicitud si la habitación ya no está disponible; en ese caso se va a comunicar con vos.",
        ...(depositPct
          ? [
              lang === "en"
                ? `Deposit: ${depositPct}% of the total${opts.depositMinLabel ? ` (minimum ${opts.depositMinLabel})` : ""}. The balance is paid at the hotel.`
                : `Seña: ${depositPct}% del total${opts.depositMinLabel ? ` (mínimo ${opts.depositMinLabel})` : ""}. El resto se abona en el hotel.`,
            ]
          : []),
        ...(schedule.length > 0
          ? [lang === "en" ? schedule.join(" · ") : schedule.join(" · ")]
          : []),
      ],
    },
  ];

  const hotelSections: Array<{
    headingEs: string;
    headingEn: string;
    text: string | null;
  }> = [
    {
      headingEs: "Cancelación",
      headingEn: "Cancellation",
      text: hotelText(lang, texts.cancellationEs, texts.cancellationEn),
    },
    {
      headingEs: "Menores",
      headingEn: "Children",
      text: hotelText(lang, texts.minorsEs, texts.minorsEn),
    },
    {
      headingEs: "Mascotas",
      headingEn: "Pets",
      text: hotelText(lang, texts.petsEs, texts.petsEn),
    },
    {
      headingEs: "Normas",
      headingEn: "House rules",
      text: hotelText(lang, texts.rulesEs, texts.rulesEn),
    },
  ];

  for (const s of hotelSections) {
    if (!s.text) continue;
    sections.push({
      heading: lang === "en" ? s.headingEn : s.headingEs,
      paragraphs: [s.text],
    });
  }

  return sections;
}

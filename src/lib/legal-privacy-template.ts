/**
 * Plantilla de política de privacidad que cada hotel publica en su sitio
 * (ver docs/26_MODELO_PRIVACIDAD_HOTEL.md). Texto fijo ES/EN con las
 * variables del hotel interpoladas.
 */

export type LegalData = {
  name: string;
  cuit: string;
  address: string;
  email: string;
};

export function legalDataComplete(
  data: Partial<LegalData> | null | undefined,
): data is LegalData {
  return Boolean(
    data?.name?.trim() &&
      data?.cuit?.trim() &&
      data?.address?.trim() &&
      data?.email?.trim(),
  );
}

export type PrivacySection = { heading: string; paragraphs: string[] };

export function privacyPolicySections(
  lang: "es" | "en",
  data: LegalData,
): PrivacySection[] {
  if (lang === "en") {
    return [
      {
        heading: "Data controller",
        paragraphs: [
          `${data.name} · Tax ID (CUIT) ${data.cuit} · ${data.address}`,
          `Privacy contact: ${data.email}`,
        ],
      },
      {
        heading: "What data we collect",
        paragraphs: [
          "When you book and during your stay we may ask for: the names of the guests staying, contact email and phone, arrival and departure dates, number of guests and room type, identity document only when required for guest registration (on the web check-in form this field is optional), and payment and consumption records (amounts, method and status).",
          "We only request the data necessary for your booking and stay. Fields that are not mandatory by law are optional, and the hotel may turn them off.",
        ],
      },
      {
        heading: "How we use it",
        paragraphs: [
          "To manage your booking, arrival and departure, and assist you during your stay; to charge for accommodation and consumptions and issue the corresponding invoices through the hotel's own systems; to comply with applicable legal and guest-registration obligations; and to contact you about matters related to your booking.",
        ],
      },
      {
        heading: "Who helps us provide the service (processor)",
        paragraphs: [
          "We use the tuhotel software as our management provider. For guest data, the hotel is the data controller and tuhotel acts as a processor, on the hotel's behalf and only to provide the service.",
          "Online payments are processed through Mercado Pago, into the hotel's own account, under that provider's own policies.",
        ],
      },
      {
        heading: "How long we keep it",
        paragraphs: [
          "We keep your data during your stay and for the periods required by applicable law, after which it is deleted or anonymised.",
        ],
      },
      {
        heading: "Your rights",
        paragraphs: [
          `You may request access, rectification, erasure or objection regarding your personal data by writing to ${data.email}. We will respond within the legal timeframes.`,
          "In Argentina, the supervisory authority is the Agencia de Acceso a la Información Pública (AAIP), where you may also file a complaint.",
        ],
      },
    ];
  }

  return [
    {
      heading: "Responsable de los datos",
      paragraphs: [
        `${data.name} · CUIT ${data.cuit} · ${data.address}`,
        `Contacto (privacidad): ${data.email}`,
      ],
    },
    {
      heading: "Qué datos pedimos",
      paragraphs: [
        "Al reservar y durante tu estadía podemos pedir: nombre y apellidos de las personas que se alojan, correo electrónico y teléfono de contacto, fechas de ingreso y salida, cantidad de personas y tipo de habitación, documento de identidad solo cuando sea necesario para el registro de huéspedes (en el check-in web este campo es opcional), y datos de tu pago y tus consumos (monto, medio y estado).",
        "Solo se solicitan los datos necesarios para la reserva y la estadía. Los campos no obligatorios por normativa son opcionales y el hotel puede desactivarlos.",
      ],
    },
    {
      heading: "Para qué los usamos",
      paragraphs: [
        "Para gestionar tu reserva, tu ingreso y tu salida, y atenderte durante la estadía; para cobrar el alojamiento y los consumos y emitir la facturación que corresponda por los canales propios del hotel; para cumplir obligaciones legales y de registro aplicables; y para contactarte por cuestiones vinculadas a tu reserva.",
      ],
    },
    {
      heading: "Quién nos ayuda a prestar el servicio (encargado)",
      paragraphs: [
        "Utilizamos el software tuhotel como proveedor de gestión. En ese uso, el hotel es el responsable de los datos y tuhotel actúa como encargado del tratamiento, por cuenta del hotel y solo para prestar el servicio.",
        "Los pagos online se procesan a través de Mercado Pago, en la cuenta del propio hotel, según las políticas de ese proveedor.",
      ],
    },
    {
      heading: "Conservación",
      paragraphs: [
        "Conservamos tus datos durante tu estadía y los plazos que exijan las normas aplicables; luego los eliminamos o anonimizamos.",
      ],
    },
    {
      heading: "Tus derechos",
      paragraphs: [
        `Podés solicitar el acceso, la rectificación, la supresión u oposición sobre tus datos personales escribiendo a ${data.email}. Responderemos dentro de los plazos legales.`,
        "En Argentina, la autoridad de control es la Agencia de Acceso a la Información Pública (AAIP), ante la cual también podés reclamar.",
      ],
    },
  ];
}
